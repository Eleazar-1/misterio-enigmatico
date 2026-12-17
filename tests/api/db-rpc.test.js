import { describe, expect, it, vi } from 'vitest';
import { buildQuery, createDb } from '../../src/api/db.js';
import { createRpc } from '../../src/api/rpc.js';

const fakeHttp = (result) => ({ request: vi.fn(async () => result) });
const urlOf = (http) => decodeURIComponent(http.request.mock.calls[0][0]);

it('buildQuery ignora valores vacíos y codifica', () => {
  expect(buildQuery({ a: 'eq.ñ', b: undefined, c: null, d: 2 })).toBe('?a=eq.%C3%B1&d=2');
  expect(buildQuery({})).toBe('');
});

describe('db', () => {
  it.each([
    ['ranking', [], '/rest/v1/ranking?select=*&order=position.asc,username.asc&limit=20'],
    ['usernames', [['a', 'b']], '/rest/v1/profiles?select=id,username&id=in.(a,b)'],
    ['waitingGames', [], '/rest/v1/waiting_games?select=*&order=created_at.desc&limit=30'],
    ['gamePuzzles', ['g'], '/rest/v1/game_puzzles?select=slot,title,type,kind,difficulty,statement,options,config&game_id=eq.g'],
    ['gamePuzzles', ['g', 0], '/rest/v1/game_puzzles?select=slot,title,type,kind,difficulty,statement,options,config&game_id=eq.g&slot=eq.0'],
    ['duelHints', ['g'], '/rest/v1/game_hints?select=slot,used&game_id=eq.g'],
    ['progress', ['u'], '/rest/v1/solo_progress?select=*&user_id=eq.u'],
  ])('%s devuelve la lista', async (method, args, url) => {
    const http = fakeHttp([{ id: 1 }]);
    expect(await createDb(http)[method](...args)).toEqual([{ id: 1 }]);
    expect(urlOf(http)).toBe(url);
  });

  it('los enigmas se piden sin pistas ni explicación', async () => {
    const http = fakeHttp([]);
    await createDb(http).puzzles();
    expect(urlOf(http)).not.toMatch(/hints|explanation|\*/);
  });

  it.each([
    ['rankingOf', ['u'], '/rest/v1/ranking?select=*&id=eq.u&limit=1'],
    ['profile', ['u'], '/rest/v1/profiles?select=*&id=eq.u&limit=1'],
    ['game', ['g'], '/rest/v1/games?select=*&id=eq.g&limit=1'],
    ['activeGame', ['u'], '/rest/v1/games?select=id,ends_at&status=eq.playing&or=(host_id.eq.u,guest_id.eq.u)&order=started_at.desc&limit=1'],
  ])('%s devuelve una fila o null', async (method, args, url) => {
    const http = fakeHttp([{ id: 1 }]);
    expect(await createDb(http)[method](...args)).toEqual({ id: 1 });
    expect(urlOf(http)).toBe(url);
    expect(await createDb(fakeHttp([]))[method](...args)).toBeNull();
  });

  it('pendingSteal devuelve el enigma extra o null', async () => {
    const http = fakeHttp([{ puzzle_id: 9 }]);
    expect(await createDb(http).pendingSteal('g', 1, 7)).toBe(9);
    expect(urlOf(http)).toContain('game_id=eq.g&player=eq.1&cell=eq.7&done=is.false');
    expect(await createDb(fakeHttp([])).pendingSteal('g', 1, 7)).toBeNull();
  });

  it('comprueba y cambia el nombre', async () => {
    expect(await createDb(fakeHttp([])).isUsernameFree('Bruno')).toBe(true);
    expect(await createDb(fakeHttp([{ id: 1 }])).isUsernameFree('Bruno')).toBe(false);
    const http = fakeHttp(null);
    await createDb(http).rename('u', 'Elvira');
    expect(http.request).toHaveBeenCalledWith('/rest/v1/profiles?id=eq.u', { method: 'PATCH', body: { username: 'Elvira' } });
  });
});

describe('rpc', () => {
  it.each([
    ['serverTime', [], 'server_time', {}],
    ['createGame', [true, 10], 'create_game', { p_is_public: true, p_minutes: 10 }],
    ['joinGame', ['ABC'], 'join_game', { p_code: 'ABC' }],
    ['setReady', ['g', true], 'set_ready', { p_game_id: 'g', p_ready: true }],
    ['startGame', ['g'], 'start_game', { p_game_id: 'g' }],
    ['submitAnswer', ['g', 3, 'x'], 'submit_answer', { p_game_id: 'g', p_cell: 3, p_answer: 'x', p_steal: false }],
    ['submitAnswer', ['g', 3, 'x', true], 'submit_answer', { p_game_id: 'g', p_cell: 3, p_answer: 'x', p_steal: true }],
    ['finishIfExpired', ['g'], 'finish_if_expired', { p_game_id: 'g' }],
    ['leaveGame', ['g'], 'leave_game', { p_game_id: 'g' }],
    ['ping', ['g'], 'ping_game', { p_game_id: 'g' }],
    ['claimAbandonment', ['g'], 'claim_abandonment', { p_game_id: 'g' }],
    ['sendEmote', ['g', 2], 'send_emote', { p_game_id: 'g', p_emote: 2 }],
    ['submitSoloAnswer', [1, '11'], 'submit_solo_answer', { p_puzzle_id: 1, p_answer: '11', p_hints_used: 0 }],
    ['submitSoloAnswer', [1, '11', 2], 'submit_solo_answer', { p_puzzle_id: 1, p_answer: '11', p_hints_used: 2 }],
    ['useDuelHint', ['g', 5, 1], 'use_duel_hint', { p_game_id: 'g', p_slot: 5, p_n: 1 }],
    ['useHint', [1, 2], 'use_hint', { p_puzzle_id: 1, p_n: 2 }],
  ])('%s(%j)', async (method, args, fn, body) => {
    const http = fakeHttp('resultado');
    expect(await createRpc(http)[method](...args)).toBe('resultado');
    expect(http.request).toHaveBeenCalledWith(`/rest/v1/rpc/${fn}`, { method: 'POST', body });
  });
});
