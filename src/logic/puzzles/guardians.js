/** Los cuatro guardianes: problema de las 4 reinas. Estado: columna (1-4) del guardián de cada fila; 0 = sin colocar. */
export const SIZE = 4;

export const initial = () => [0, 0, 0, 0];

/** Pone (o quita, si ya estaba ahí) el guardián de una fila. */
export function toggle(state, row, col) {
  const next = [...state];
  next[row] = state[row] === col ? 0 : col;
  return next;
}

/** Filas que se amenazan entre sí (misma columna o diagonal). */
export function conflicts(state) {
  const rows = new Set();
  for (let a = 0; a < SIZE; a += 1) {
    for (let b = a + 1; b < SIZE; b += 1) {
      if (state[a] === 0 || state[b] === 0) continue;
      if (state[a] === state[b] || Math.abs(state[a] - state[b]) === b - a) rows.add(a).add(b);
    }
  }
  return [...rows].sort();
}

export const isSolved = (state) =>
  state.length === SIZE &&
  state.every((col) => Number.isInteger(col) && col >= 1 && col <= SIZE) &&
  conflicts(state).length === 0;

export const serialize = (state) => state.join(',');
