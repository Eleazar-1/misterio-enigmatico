/** Los condados de la comarca: colorear 6 regiones (A-F) con 3 colores. 0 = sin pintar. */
export const REGIONS = ['A', 'B', 'C', 'D', 'E', 'F'];
export const COLORS = 3;
export const EDGES = [
  ['A', 'B'], ['A', 'C'], ['B', 'C'], ['B', 'D'],
  ['C', 'D'], ['C', 'E'], ['D', 'E'], ['E', 'F'],
].map(([a, b]) => [REGIONS.indexOf(a), REGIONS.indexOf(b)]);

export const initial = () => Array(REGIONS.length).fill(0);

export const paint = (state, region, color) => state.map((c, i) => (i === region ? color : c));

/** Fronteras cuyos dos lados tienen el mismo color. */
export const conflicts = (state) => EDGES.filter(([a, b]) => state[a] !== 0 && state[a] === state[b]);

export const isSolved = (state) =>
  state.every((c) => Number.isInteger(c) && c >= 1 && c <= COLORS) && conflicts(state).length === 0;

export const serialize = (state) => state.join('');
