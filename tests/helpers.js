import { createBoard } from '../src/logic/board.js';
import { cellValue } from '../src/logic/scoring.js';

/** Tablero 5×5 con todos los enigmas de dificultad 2 y los propietarios indicados. */
export function makeBoard(owned = {}) {
  const board = createBoard({
    vals: Array.from({ length: 25 }, (_, i) => cellValue(2, i)),
    puzzleIds: Array.from({ length: 25 }, (_, i) => i + 1),
  });
  for (const [player, cells] of Object.entries(owned)) {
    for (const cell of cells) board.owners[cell] = Number(player);
  }
  return board;
}

/** Generador que devuelve los valores dados uno tras otro (y repite el último). */
export function sequence(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

/** Generador pseudoaleatorio con semilla (mulberry32). */
export function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
