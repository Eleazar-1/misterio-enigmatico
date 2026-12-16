/** El cuadrado del archivero: cuadrado mágico 3×3 con los números del 1 al 9. */
export const SUM = 15;
export const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const initial = () => Array(9).fill(0);

/** Coloca `value` en `pos`; si ya estaba en otra casilla, se mueve. 0 borra. */
export function place(state, pos, value) {
  const next = state.map((v) => (v === value ? 0 : v));
  next[pos] = value;
  return next;
}

export const lineSums = (state) => LINES.map((line) => line.reduce((sum, i) => sum + state[i], 0));

export const isSolved = (state) =>
  [...state].sort((a, b) => a - b).every((value, i) => value === i + 1) &&
  lineSums(state).every((sum) => sum === SUM);

export const serialize = (state) => state.join(',');
