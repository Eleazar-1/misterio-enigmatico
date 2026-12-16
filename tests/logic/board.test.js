import { describe, expect, it } from 'vitest';
import * as B from '../../src/logic/board.js';
import { makeBoard } from '../helpers.js';

describe('índices y coordenadas', () => {
  it('son inversos en todo el tablero', () => {
    for (let idx = 0; idx < 25; idx += 1) {
      const { row, col } = B.coordsOf(idx);
      expect(B.indexOf(row, col)).toBe(idx);
    }
    expect(B.indexOf(2, 1, 3)).toBe(7);
    expect(B.coordsOf(7, 3)).toEqual({ row: 2, col: 1 });
  });

  it('conoce al rival y las bases', () => {
    expect(B.rivalOf(B.HOST)).toBe(B.GUEST);
    expect(B.rivalOf(B.GUEST)).toBe(B.HOST);
    expect([0, 24, 12, 4].map((i) => B.isBase(i))).toEqual([true, true, false, false]);
  });
});

describe('vecinos', () => {
  it.each([
    ['esquina superior izquierda', 0, [1, 5]],
    ['esquina superior derecha', 4, [3, 9]],
    ['esquina inferior izquierda', 20, [15, 21]],
    ['esquina inferior derecha', 24, [19, 23]],
    ['borde superior', 2, [1, 3, 7]],
    ['borde izquierdo', 10, [5, 11, 15]],
    ['centro', 12, [7, 11, 13, 17]],
  ])('%s', (_, idx, expected) => expect(B.neighbors(idx)).toEqual(expected));
});

describe('creación', () => {
  it('asigna las bases con valor 0', () => {
    const board = makeBoard();
    expect(board.owners[0]).toBe(B.HOST);
    expect(board.owners[24]).toBe(B.GUEST);
    expect(board.vals[0] + board.vals[24]).toBe(0);
    expect(board.version).toBe(0);
  });

  it('se construye desde una fila de la base de datos', () => {
    const board = B.boardFromRow({
      size: 2, version: 4, owners: [1, 0, 0, 2], vals: [0, 10, 20, 0], merged: [0, 0, 0, 0], puzzle_ids: [1, 2, 3, 4],
    });
    expect(board).toMatchObject({ size: 2, version: 4 });
    expect([...board.puzzleIds]).toEqual([1, 2, 3, 4]);
    expect(board.owners).toBeInstanceOf(Int8Array);
  });
});

describe('applyDiff', () => {
  it('aplica la versión siguiente sin mutar el original', () => {
    const board = makeBoard();
    const { status, board: next } = B.applyDiff(board, { v: 1, idx: 1, owner: 1, val: 20, b: null });
    expect(status).toBe('applied');
    expect(next.owners[1]).toBe(1);
    expect(next.version).toBe(1);
    expect(board.owners[1]).toBe(0);
  });

  it('aplica fusiones duplicando las otras tres casillas', () => {
    const board = makeBoard({ 1: [0, 1, 5] });
    const { board: next } = B.applyDiff(board, { v: 1, idx: 6, owner: 1, val: 60, b: 0 });
    expect([0, 1, 5, 6].map((i) => next.vals[i])).toEqual([0, 40, 40, 60]);
    expect([0, 1, 5, 6].map((i) => next.merged[i])).toEqual([1, 1, 1, 1]);
    expect(next.merged[2]).toBe(0);
  });

  it('ignora repetidos y antiguos, y detecta saltos', () => {
    const board = { ...makeBoard(), version: 3 };
    for (const [v, status] of [[3, 'stale'], [1, 'stale'], [5, 'gap']]) {
      const result = B.applyDiff(board, { v, idx: 1, owner: 1, val: 20, b: null });
      expect(result).toEqual({ status, board });
    }
  });
});

it('diffBoards enumera cambios de dueño, valor o fusión', () => {
  const prev = makeBoard();
  const next = B.cloneBoard(prev);
  next.owners[1] = 1;
  next.vals[2] = 99;
  next.merged[3] = 4;
  expect(B.diffBoards(prev, next).map((c) => c.idx)).toEqual([1, 2, 3]);
  expect(B.diffBoards(prev, next)[0]).toEqual({ idx: 1, owner: 1, val: 20, merged: 0 });
  expect(B.diffBoards(prev, prev)).toEqual([]);
});

describe('territorio', () => {
  it('lista casillas y comprueba adyacencia', () => {
    const board = makeBoard({ 1: [1] });
    expect(B.territory(board, 1)).toEqual([0, 1]);
    expect(B.isAdjacent(board, 1, 2)).toBe(true);
    expect(B.isAdjacent(board, 1, 12)).toBe(false);
  });

  it('calcula la zona conectada aunque un robo la haya partido', () => {
    const board = makeBoard({ 1: [1, 5, 6, 12, 13] });
    expect(B.connectedTerritory(board, 1, 0)).toEqual([0, 1, 5, 6]);
    expect(B.connectedTerritory(board, 1, 13)).toEqual([12, 13]);
    expect(B.connectedTerritory(board, 1, 24)).toEqual([]);
  });

  it('detecta el tablero lleno', () => {
    const board = makeBoard();
    expect(B.isFull(board)).toBe(false);
    board.owners.fill(1);
    expect(B.isFull(board)).toBe(true);
  });
});
