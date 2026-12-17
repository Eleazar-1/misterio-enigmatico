import { describe, expect, it } from 'vitest';
import * as R from '../../src/logic/rules.js';
import { applyDiff } from '../../src/logic/board.js';
import { scoreOf } from '../../src/logic/scoring.js';
import { makeBoard, seeded } from '../helpers.js';

describe('checkAttack', () => {
  const board = makeBoard({ 1: [1, 2, 7], 2: [3, 8, 13, 19] });

  it.each([
    ['índice negativo', 1, -1, 'invalid'],
    ['índice fuera del tablero', 1, 25, 'invalid'],
    ['índice no entero', 1, 1.5, 'invalid'],
    ['casilla propia', 1, 2, 'own'],
    ['base del rival', 1, 24, 'base'],
    ['casilla lejana', 1, 20, 'not_adjacent'],
    ['en diagonal no vale', 1, 11, 'not_adjacent'],
  ])('rechaza: %s', (_, player, idx, reason) =>
    expect(R.checkAttack(board, player, idx)).toEqual({ ok: false, steal: false, reason }));

  it('permite conquistar una libre y robar una rival', () => {
    expect(R.checkAttack(board, 1, 12)).toEqual({ ok: true, steal: false, reason: null });
    expect(R.checkAttack(board, 1, 8)).toEqual({ ok: true, steal: true, reason: null });
  });

  it('las casillas fusionadas son inexpugnables', () => {
    const fused = makeBoard({ 1: [1], 2: [2] });
    fused.merged[2] = 3;
    expect(R.checkAttack(fused, 1, 2).reason).toBe('fused');
  });

  it('respeta el bloqueo de 15 s con el reloj inyectado', () => {
    const lockedUntil = 1000 + R.LOCK_MS;
    expect(R.checkAttack(board, 1, 12, { lockedUntil, now: 1000 }).reason).toBe('locked');
    expect(R.checkAttack(board, 1, 12, { lockedUntil, now: lockedUntil }).ok).toBe(true);
  });
});

it('attackableCells lista las casillas disponibles', () => {
  const board = makeBoard();
  expect(R.attackableCells(board, 1)).toEqual([1, 5]);
  const locks = Array(25).fill(0);
  locks[1] = 500;
  expect(R.attackableCells(board, 1, locks, 100)).toEqual([5]);
});

describe('conquer', () => {
  it('conquista sin fusión', () => {
    const { board, diff } = R.conquer(makeBoard(), 1, 1);
    expect(diff).toEqual({ v: 1, idx: 1, owner: 1, val: 20, b: null });
    expect(scoreOf(board, 1)).toEqual({ points: 20, cells: 2 });
  });

  it('fusiona un 2×2 duplicando su valor', () => {
    const { board, diff } = R.conquer(makeBoard({ 2: [18, 19, 13] }), 2, 14);
    expect(diff).toEqual({ v: 1, idx: 14, owner: 2, val: 40, b: 13 });
    expect(scoreOf(board, 2).points).toBe(2 * (30 + 30 + 20 + 20));
  });

  it('en partidas aleatorias, aplicar el diff equivale al tablero del servidor', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const random = seeded(seed);
      let server = makeBoard();
      let client = server;
      for (let turn = 0; turn < 60; turn += 1) {
        const player = 1 + (turn % 2);
        const options = R.attackableCells(server, player);
        if (options.length === 0) continue;
        const result = R.conquer(server, player, options[Math.floor(random() * options.length)]);
        server = result.board;
        client = applyDiff(client, result.diff).board;
      }
      expect(client).toEqual(server);
    }
  });
});

it('la partida termina por tiempo o con el tablero lleno', () => {
  const board = makeBoard();
  expect(R.isGameOver(board, 999, 1000)).toBe(false);
  expect(R.isGameOver(board, 1000, 1000)).toBe(true);
  board.owners.fill(1);
  expect(R.isGameOver(board, 0, 1000)).toBe(true);
});

describe('clampMinutes', () => {
  it.each([
    ['1', 1], ['20', 20], [7, 7], ['0', 1], ['-3', 1], ['99', 20], ['2.6', 3],
    ['', R.DEFAULT_MINUTES], ['abc', R.DEFAULT_MINUTES],
  ])('%j → %i', (value, minutes) => expect(R.clampMinutes(value)).toBe(minutes));
});
