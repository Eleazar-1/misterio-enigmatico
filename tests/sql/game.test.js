/** Partida completa, seguridad y solitario contra las migraciones reales. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createLocalDb, createUser, queryAs } from '../../scripts/local/db.js';
import { applyDiff, boardFromRow, rivalOf } from '../../src/logic/board.js';
import { attackableCells } from '../../src/logic/rules.js';
import { decideWinner, scoreOf } from '../../src/logic/scoring.js';
import { isValidRoomCode } from '../../src/logic/roomCode.js';
import { seeded } from '../helpers.js';
import { solutions } from '../solutions.js';

let db;
let ana;
let leo;
let eva;
let n = 0;

beforeAll(async () => { db = await createLocalDb(); });
beforeEach(async () => {
  n += 1;
  [ana, leo, eva] = await Promise.all(['ana', 'leo', 'eva'].map((name) => createUser(db, `${name}${n}`)));
});

const call = async (user, fn, args = {}) => {
  const names = Object.keys(args);
  const list = names.map((name, i) => `${name} => $${i + 1}`).join(', ');
  return (await queryAs(db, user, `select public.${fn}(${list}) as r`, Object.values(args)))[0].r;
};
const gameRow = async (id) => (await db.query('select * from public.games where id = $1', [id])).rows[0];
const profile = async (id) => (await db.query('select * from public.profiles where id = $1', [id])).rows[0];
const emitted = async (id) =>
  (await db.query('select event, payload from realtime.messages where topic = $1 order by id', [`game:${id}`])).rows;
const answer = (puzzleId) => solutions.get(puzzleId)[0];
/** Respuesta de un enigma del duelo (solo legible como administrador). */
const duelAnswer = async (id, slot) =>
  (await db.query('select answer from public.game_puzzles where game_id = $1 and slot = $2', [id, slot])).rows[0].answer;

async function startedGame() {
  const { id, code } = await call(ana, 'create_game', { p_is_public: true });
  await call(leo, 'join_game', { p_code: code });
  await call(ana, 'set_ready', { p_game_id: id });
  await call(leo, 'set_ready', { p_game_id: id });
  await call(ana, 'start_game', { p_game_id: id });
  return id;
}
const submit = (user, id, cell, text, steal = false) =>
  call(user, 'submit_answer', { p_game_id: id, p_cell: cell, p_answer: text, p_steal: steal });

/** Deja el tablero en un estado concreto (solo posible como administrador). */
const setCells = async (id, cells) => {
  for (const [cell, owner] of Object.entries(cells)) {
    await db.query('update public.games set owners[$2] = $3 where id = $1', [id, Number(cell) + 1, owner]);
  }
};

describe('salas', () => {
  it('crea una sala con código válido, 25 enigmas generados distintos y las bases', async () => {
    const { id, code } = await call(ana, 'create_game', { p_is_public: true });
    const game = await gameRow(id);
    expect(isValidRoomCode(code)).toBe(true);
    expect(game.puzzle_ids).toEqual(Array.from({ length: 25 }, (_, i) => i));
    const { rows } = await db.query('select statement, config from public.game_puzzles where game_id = $1', [id]);
    expect(new Set(rows.map((r) => r.statement + JSON.stringify(r.config))).size).toBe(25);
    expect([game.owners[0], game.owners[24], game.vals[0], game.vals[24]]).toEqual([1, 2, 0, 0]);
    expect(Math.min(...game.vals.slice(1, 24))).toBeGreaterThanOrEqual(10);
    expect(Math.max(...game.vals)).toBeLessThanOrEqual(80);
  });

  it('la partida dura los minutos elegidos (6 por defecto)', async () => {
    const minutesOf = async (args) => {
      const { id, code } = await call(ana, 'create_game', args);
      await call(leo, 'join_game', { p_code: code });
      await call(ana, 'set_ready', { p_game_id: id });
      await call(leo, 'set_ready', { p_game_id: id });
      await call(ana, 'start_game', { p_game_id: id });
      const game = await gameRow(id);
      return (game.ends_at - game.started_at) / 60_000;
    };
    expect(await minutesOf({})).toBe(6);
    expect(await minutesOf({ p_is_public: false, p_minutes: 15 })).toBe(15);
    expect(await minutesOf({ p_minutes: 1 })).toBe(1);
    expect(await minutesOf({ p_minutes: 20 })).toBe(20);
    for (const bad of [0, 21, null]) {
      await expect(call(ana, 'create_game', { p_minutes: bad })).rejects.toThrow('invalid_minutes');
    }
  });

  it('un anfitrión solo tiene una sala en espera', async () => {
    const first = await call(ana, 'create_game');
    await call(ana, 'create_game');
    expect(await gameRow(first.id)).toBeUndefined();
  });

  it('admite a un único invitado y es idempotente', async () => {
    const { id, code } = await call(ana, 'create_game');
    expect(await call(leo, 'join_game', { p_code: ` ${code.toLowerCase()} ` })).toBe(id);
    expect(await call(leo, 'join_game', { p_code: code })).toBe(id);
    expect(await call(ana, 'join_game', { p_code: code })).toBe(id);
    await expect(call(eva, 'join_game', { p_code: code })).rejects.toThrow('room_full');
    await expect(call(eva, 'join_game', { p_code: 'ZZZZZZ' })).rejects.toThrow('game_not_found');
  });

  it('solo aparecen en la lista las públicas sin invitado', async () => {
    const open = await call(ana, 'create_game', { p_is_public: true });
    const secret = await call(leo, 'create_game', { p_is_public: false });
    const ids = (await queryAs(db, eva, 'select id from public.waiting_games')).map((r) => r.id);
    expect(ids).toContain(open.id);
    expect(ids).not.toContain(secret.id);
    await call(eva, 'join_game', { p_code: open.code });
    expect((await queryAs(db, leo, 'select id from public.waiting_games')).map((r) => r.id)).not.toContain(open.id);
  });

  it('la sala desaparece de la lista si su anfitrión deja de latir, y vuelve si regresa', async () => {
    const { id } = await call(ana, 'create_game');
    const listed = async () =>
      (await queryAs(db, eva, 'select id from public.waiting_games')).some((r) => r.id === id);
    await db.query(`update public.game_heartbeats set last_seen = now() - interval '1 minute' where game_id = $1`, [id]);
    expect(await listed()).toBe(false);
    await call(ana, 'ping_game', { p_game_id: id });
    expect(await listed()).toBe(true);
  });

  it('no empieza sin los dos listos ni si lo pide el invitado', async () => {
    const { id, code } = await call(ana, 'create_game');
    await expect(call(ana, 'start_game', { p_game_id: id })).rejects.toThrow('not_ready');
    await call(leo, 'join_game', { p_code: code });
    await call(leo, 'set_ready', { p_game_id: id });
    await expect(call(leo, 'start_game', { p_game_id: id })).rejects.toThrow('only_host');
    await expect(call(ana, 'start_game', { p_game_id: id })).rejects.toThrow('not_ready');
  });

  it('salir de la espera libera la plaza o cierra la sala', async () => {
    const { id, code } = await call(ana, 'create_game');
    await call(leo, 'join_game', { p_code: code });
    await call(leo, 'leave_game', { p_game_id: id });
    expect((await gameRow(id)).guest_id).toBeNull();
    await call(ana, 'leave_game', { p_game_id: id });
    expect(await gameRow(id)).toBeUndefined();
    expect((await emitted(id)).at(-1).payload).toEqual({ status: 'closed' });
  });
});

describe('jugadas', () => {
  it('conquista, emite un diff mínimo y actualiza el marcador', async () => {
    const id = await startedGame();
    const before = await gameRow(id);
    const result = await submit(ana, id, 1, await duelAnswer(id, before.puzzle_ids[1]));
    expect(result).toMatchObject({ correct: true, claimed: true, version: 1 });
    expect(result.explanation).toBeTruthy();
    const after = await gameRow(id);
    expect(after.owners[1]).toBe(1);
    expect(after.score_host).toBe(before.vals[1]);
    expect((await emitted(id)).at(-1)).toEqual({ event: 'cell', payload: result.diff });
  });

  it('si el rival se adelanta, la respuesta llega tarde', async () => {
    const id = await startedGame();
    await setCells(id, { 11: 1, 13: 2 });
    const text = await duelAnswer(id, (await gameRow(id)).puzzle_ids[12]);
    const results = await Promise.all([submit(ana, id, 12, text), submit(leo, id, 12, text)]);
    expect(results.map((r) => r.claimed).sort()).toEqual([false, true]);
    expect(results.find((r) => !r.claimed).reason).toBe('taken');
    expect((await gameRow(id)).version).toBe(1);
  });

  it('fallar bloquea la casilla 15 s solo a quien falla', async () => {
    const id = await startedGame();
    await setCells(id, { 11: 1, 13: 2 });
    const puzzle = (await gameRow(id)).puzzle_ids[12];
    const wrong = await submit(ana, id, 12, 'xyz');
    expect(wrong.correct).toBe(false);
    expect(wrong.lock_until - Date.now()).toBeGreaterThan(13_000);
    expect((await submit(ana, id, 12, await duelAnswer(id, puzzle))).reason).toBe('locked');
    expect((await submit(leo, id, 12, await duelAnswer(id, puzzle))).claimed).toBe(true);
    expect((await emitted(id)).some((m) => m.event === 'lock' && m.payload.player === 1)).toBe(true);
  });

  it('rechaza ataques ilegales', async () => {
    const id = await startedGame();
    expect((await submit(ana, id, 12, 'x')).reason).toBe('not_adjacent');
    expect((await submit(ana, id, 0, 'x')).reason).toBe('own');
    expect((await submit(ana, id, 99, 'x')).reason).toBe('invalid');
    await setCells(id, { 23: 1 });
    expect((await submit(ana, id, 24, 'x', true)).reason).toBe('base');
    await expect(submit(eva, id, 1, 'x')).rejects.toThrow('not_a_player');
  });

  it('un robo exige el enigma de la casilla y otro extra no usado', async () => {
    const id = await startedGame();
    await setCells(id, { 1: 1, 2: 2 });
    const game = await gameRow(id);
    const first = await submit(ana, id, 2, await duelAnswer(id, game.puzzle_ids[2]), true);
    expect(first).toMatchObject({ correct: true, claimed: false });
    expect(game.puzzle_ids).not.toContain(first.extra_puzzle_id);
    const pending = await queryAs(db, ana, 'select cell, puzzle_id from public.game_steals where not done');
    expect(pending).toEqual([{ cell: 2, puzzle_id: first.extra_puzzle_id }]);
    expect(await queryAs(db, leo, 'select * from public.game_steals')).toEqual([]);
    const second = await submit(ana, id, 2, await duelAnswer(id, first.extra_puzzle_id), true);
    expect(second.claimed).toBe(true);
    expect((await gameRow(id)).owners[2]).toBe(1);
  });

  it('un bloque 2×2 se fusiona, duplica y ya no se puede robar', async () => {
    const id = await startedGame();
    await setCells(id, { 1: 1, 5: 1, 7: 2 });
    const before = await gameRow(id);
    const result = await submit(ana, id, 6, await duelAnswer(id, before.puzzle_ids[6]));
    expect(result.diff).toMatchObject({ b: 0, val: before.vals[6] * 2 });
    const after = await gameRow(id);
    expect(after.score_host).toBe(2 * (before.vals[1] + before.vals[5] + before.vals[6]));
    expect((await submit(leo, id, 6, 'x', true)).reason).toBe('fused');
  });
});

describe('final de la partida', () => {
  it('una partida entera: el cliente que solo recibe diffs acaba igual que el servidor', async () => {
    const id = await startedGame();
    let client = boardFromRow(await gameRow(id));
    const random = seeded(7);
    const users = { 1: ana, 2: leo };
    for (let turn = 0, player = 1; turn < 80 && client.owners.includes(0); turn += 1, player = rivalOf(player)) {
      const free = attackableCells(client, player).filter((c) => client.owners[c] === 0);
      if (free.length === 0) continue;
      const cell = free[Math.floor(random() * free.length)];
      const { diff } = await submit(users[player], id, cell, await duelAnswer(id, client.puzzleIds[cell]));
      client = applyDiff(client, diff).board;
    }
    const row = await gameRow(id);
    expect(client).toEqual(boardFromRow(row));
    expect(row.status).toBe('finished');
    expect(row.winner).toBe(decideWinner(client));
    expect([row.score_host, row.score_guest]).toEqual([1, 2].map((p) => scoreOf(client, p).points));
    const points = [(await profile(ana)).points, (await profile(leo)).points].sort();
    expect([[10, 30], [20, 20]]).toContainEqual(points);
    expect((await submit(ana, id, 1, 'x')).reason).toBe('finished');
  });

  it('se acaba el tiempo: finish_if_expired es idempotente', async () => {
    const id = await startedGame();
    expect(await call(ana, 'finish_if_expired', { p_game_id: id })).toBe(false);
    await setCells(id, { 1: 1 });
    await db.query(`update public.games set ends_at = now() - interval '1 second' where id = $1`, [id]);
    expect((await submit(ana, id, 5, 'x')).reason).toBe('finished');
    expect(await call(leo, 'finish_if_expired', { p_game_id: id })).toBe(true);
    expect((await gameRow(id)).winner).toBe(1);
    expect([(await profile(ana)).points, (await profile(leo)).points]).toEqual([30, 10]);
  });

  it('abandonar da la victoria al que se queda', async () => {
    const id = await startedGame();
    await call(ana, 'leave_game', { p_game_id: id });
    expect(await gameRow(id)).toMatchObject({ status: 'abandoned', winner: 2 });
    expect([(await profile(ana)).points, (await profile(leo)).points]).toEqual([0, 30]);
  });

  it('solo se reclama el abandono tras 30 s sin latidos del rival', async () => {
    const id = await startedGame();
    expect(await call(ana, 'claim_abandonment', { p_game_id: id })).toBe(false);
    await db.query(`update public.game_heartbeats set last_seen = now() - interval '40 seconds' where game_id = $1`, [id]);
    await call(leo, 'ping_game', { p_game_id: id });
    expect(await call(ana, 'claim_abandonment', { p_game_id: id })).toBe(false);
    expect(await call(leo, 'claim_abandonment', { p_game_id: id })).toBe(true);
    expect((await gameRow(id)).winner).toBe(2);
  });
});

describe('enigmas del duelo', () => {
  it('dos partidas no comparten enigmas (salvo los dos minijuegos)', async () => {
    const statements = async (user) => {
      const { id } = await call(user, 'create_game');
      const { rows } = await db.query(
        `select statement || config as s from public.game_puzzles where game_id = $1 and type <> 'interactive'`, [id]);
      return rows.map((r) => r.s);
    };
    const first = await statements(ana);
    const second = await statements(leo);
    // Alguna coincidencia suelta es posible en plantillas con pocas variantes.
    expect(second.filter((s) => first.includes(s)).length).toBeLessThanOrEqual(6);
  });

  it('nadie los ve hasta que empieza la partida, y nunca la respuesta', async () => {
    const { id, code } = await call(ana, 'create_game');
    const see = (user) => queryAs(db, user, `select slot, statement from public.game_puzzles where game_id = '${id}'`);
    expect(await see(ana)).toEqual([]);
    await call(leo, 'join_game', { p_code: code });
    await call(ana, 'set_ready', { p_game_id: id });
    await call(leo, 'set_ready', { p_game_id: id });
    await call(ana, 'start_game', { p_game_id: id });
    expect(await see(leo)).toHaveLength(25);
    expect(await see(eva)).toEqual([]);
    for (const column of ['answer', 'hints', 'explanation']) {
      await expect(queryAs(db, ana, `select ${column} from public.game_puzzles`)).rejects.toThrow(/permission denied/);
    }
  });

  it('vende las pistas en orden, una sola vez y por separado a cada jugador', async () => {
    const id = await startedGame();
    const hint = (user, k) => call(user, 'use_duel_hint', { p_game_id: id, p_slot: 1, p_n: k });
    await expect(hint(ana, 2)).rejects.toThrow('hint_out_of_order');
    const first = await hint(ana, 1);
    expect(await hint(ana, 1)).toBe(first);
    await expect(hint(leo, 2)).rejects.toThrow('hint_out_of_order');
    await hint(ana, 2);
    await hint(ana, 3);
    await expect(hint(ana, 4)).rejects.toThrow('hint_not_found');
    expect([(await profile(ana)).candles, (await profile(leo)).candles]).toEqual([6, 10]);
    await expect(hint(eva, 1)).rejects.toThrow('not_a_player');
    const mine = (user) => queryAs(db, user, `select slot, used from public.game_hints where game_id = '${id}' and used > 0`);
    expect(await mine(ana)).toEqual([{ slot: 1, used: 3 }]);
    expect(await mine(leo)).toEqual([]);
    await db.query('update public.profiles set candles = 0 where id = $1', [leo]);
    await expect(hint(leo, 1)).rejects.toThrow('not_enough_candles');
  });
});

describe('seguridad', () => {
  const denied = (user, sql) => expect(queryAs(db, user, sql)).rejects.toThrow(/permission denied/);

  it('nadie lee soluciones, pistas ni explicaciones', async () => {
    await denied(ana, 'select * from public.puzzle_solutions');
    await denied(ana, 'select hints from public.puzzles');
    await denied(ana, 'select explanation from public.puzzles');
    await denied(null, 'select id from public.puzzles');
    expect(await queryAs(db, ana, 'select id, statement from public.puzzles')).toHaveLength(50);
  });

  it('nadie modifica partidas, puntos ni llama a funciones internas', async () => {
    const id = await startedGame();
    await denied(ana, `update public.games set winner = 1 where id = '${id}'`);
    await denied(ana, 'update public.profiles set points = 999');
    await denied(ana, `select private.finish_game('${id}')`);
    await denied(ana, 'select private.build_game(true)');
    await denied(null, 'select public.create_game(true)');
  });

  it('cada uno solo cambia su propio nombre', async () => {
    await queryAs(db, ana, `update public.profiles set username = 'nueva${n}'`);
    expect((await profile(ana)).username).toBe(`nueva${n}`);
    expect((await profile(leo)).username).toBe(`leo${n}`);
  });

  it('una partida en curso solo la ven sus jugadores', async () => {
    const id = await startedGame();
    const see = (user) => queryAs(db, user, `select id from public.games where id = '${id}'`);
    expect(await see(leo)).toHaveLength(1);
    expect(await see(eva)).toHaveLength(0);
  });

  it('el canal privado es solo de los jugadores y no admite broadcasts de clientes', async () => {
    const id = await startedGame();
    const topic = `game:${id}`;
    const send = (user, extension) => queryAs(db, user,
      'insert into realtime.messages (topic, extension) values ($1, $2)', [topic, extension], topic);
    await expect(send(ana, 'presence')).resolves.toBeDefined();
    await expect(send(ana, 'broadcast')).rejects.toThrow(/row-level security/);
    await expect(send(eva, 'presence')).rejects.toThrow(/row-level security/);
    const read = (user, t) => queryAs(db, user, 'select 1 from realtime.messages', [], t);
    expect((await read(leo, topic)).length).toBeGreaterThan(0);
    expect(await read(eva, topic)).toEqual([]);
    expect(await read(leo, 'game:loquesea')).toEqual([]);
  });
});

it('la hora del servidor llega en milisegundos', async () => {
  expect(Math.abs(await call(ana, 'server_time') - Date.now())).toBeLessThan(5000);
});

it('los nombres repetidos o ausentes no rompen el registro', async () => {
  const again = await createUser(db, `ana${n}`, `otra${n}@example.com`);
  expect((await profile(again)).username).toMatch(new RegExp(`^ana${n}-`));
  const short = await createUser(db, 'x', `corta${n}@example.com`);
  expect((await profile(short)).username).toMatch(/^Detective-/);
});

describe('solitario', () => {
  const solo = (user, id, text) => call(user, 'submit_solo_answer', { p_puzzle_id: id, p_answer: text });

  it('puntúa, penaliza fallos, premia con velas y no paga dos veces', async () => {
    expect(await solo(ana, 1, '11')).toMatchObject({ correct: true, points: 20, candles: 2 });
    expect(await solo(ana, 1, '11')).toMatchObject({ correct: true, points: 0, already_solved: true });
    expect(await solo(ana, 3, '9')).toMatchObject({ correct: false });
    expect(await solo(ana, 3, '7')).toMatchObject({ correct: true, points: 27, candles: 0 });
    expect(await profile(ana)).toMatchObject({ points: 47, candles: 12, solved_count: 2 });
  });

  it('da la bonificación por resolver con el mínimo de movimientos', async () => {
    expect((await solo(ana, 6, '1111#7')).points).toBe(50);
    expect((await solo(leo, 6, '1111#9')).points).toBe(40);
  });

  it('bloquea capítulos hasta resolver 7 de 10', async () => {
    await expect(solo(ana, 11, '33')).rejects.toThrow('chapter_locked');
    for (let id = 1; id <= 7; id += 1) expect((await solo(ana, id, answer(id))).correct).toBe(true);
    expect((await solo(ana, 11, '33')).correct).toBe(true);
  });

  it('vende las pistas en orden y una sola vez', async () => {
    const hint = (k) => call(ana, 'use_hint', { p_puzzle_id: 2, p_n: k });
    await expect(hint(2)).rejects.toThrow('hint_out_of_order');
    const first = await hint(1);
    expect(await hint(1)).toBe(first);
    await hint(2);
    await hint(3);
    expect((await profile(ana)).candles).toBe(6);
    await expect(hint(4)).rejects.toThrow('hint_not_found');
    await db.query('update public.profiles set candles = 0 where id = $1', [ana]);
    await expect(call(ana, 'use_hint', { p_puzzle_id: 3, p_n: 1 })).rejects.toThrow('not_enough_candles');
  });

  it('el servidor acepta todas las soluciones listadas de los 50 enigmas', async () => {
    for (const [id, accepted] of solutions) {
      for (const option of accepted) {
        const { rows } = await db.query('select private.check_answer($1, $2) as ok', [id, option]);
        expect(rows[0].ok, `enigma ${id}: ${option}`).toBe(true);
      }
      const { rows } = await db.query('select private.check_answer($1, $2) as ok', [id, '-999']);
      expect(rows[0].ok).toBe(false);
    }
  });
});
