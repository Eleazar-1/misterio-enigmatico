import { describe, expect, it } from 'vitest';
import * as S from '../../src/logic/scoring.js';
import { createBoard } from '../../src/logic/board.js';
import cases from '../fixtures/scoring.json';

const toBoard = ({ owners, vals, merged }) => ({
  ...createBoard({ size: Math.sqrt(owners.length), vals, puzzleIds: vals }),
  owners: Int8Array.from(owners),
  vals: Int16Array.from(vals),
  merged: Int8Array.from(merged ?? owners.map(() => 0)),
});

describe('casos compartidos con SQL', () => {
  it.each(cases.cellValues)('valor: dificultad $difficulty en $idx → $expected', ({ difficulty, idx, expected }) =>
    expect(S.cellValue(difficulty, idx)).toBe(expected));

  it.each(cases.soloPoints)('solitario: $base con $fails fallos → $expected', ({ base, fails, perfect, expected }) =>
    expect(S.soloPoints(base, fails, perfect)).toBe(expected));

  it.each(cases.merges)('fusión: $name', (c) => {
    const board = toBoard(c);
    board.owners[c.idx] = c.player;
    expect(S.findMerge(board, c.player, c.idx)).toBe(c.expected);
  });

  it.each(cases.winners)('ganador: $name', (c) => expect(S.decideWinner(toBoard(c))).toBe(c.expected));
});

it('una partida sin fallos también puede puntuar sin indicar perfección', () => {
  expect(S.soloPoints(20, 0)).toBe(20);
});

it('puntos de ranking del duelo', () => {
  expect([S.duelPoints(1, 1), S.duelPoints(2, 1)]).toEqual([30, 10]);
  expect([S.duelPoints(1, 0), S.duelPoints(2, 0)]).toEqual([20, 20]);
  expect([S.duelPoints(1, 1, 2), S.duelPoints(2, 1, 2)]).toEqual([30, 0]);
});
