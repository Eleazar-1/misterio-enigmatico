/** Las jarras de la fuente. Estado: litros en [jarra de 3, jarra de 5]. Objetivo: 4 en la grande. */
export const CAPACITY = [3, 5];
export const TARGET = 4;
export const MIN_MOVES = 6;

export const initial = () => [0, 0];

const withJug = (state, jug, litres) => state.map((value, i) => (i === jug ? litres : value));

export const fill = (state, jug) => withJug(state, jug, CAPACITY[jug]);
export const empty = (state, jug) => withJug(state, jug, 0);

/** Vierte la jarra `from` en la otra hasta vaciarla o llenar la otra. */
export function pour(state, from) {
  const to = 1 - from;
  const amount = Math.min(state[from], CAPACITY[to] - state[to]);
  return withJug(withJug(state, from, state[from] - amount), to, state[to] + amount);
}

export const isSolved = (state) => state[1] === TARGET;

/** Al servidor solo le importa la jarra grande. */
export const serialize = (state) => `jarra5=${state[1]}`;
