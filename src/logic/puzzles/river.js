/**
 * La barquera del río. Estado: orilla (0 = salida, 1 = llegada) de [Bruno, gato, ratón, queso].
 */
export const ITEMS = ['bruno', 'gato', 'raton', 'queso'];
export const MIN_MOVES = 7;

export const initial = () => [0, 0, 0, 0];

/** ¿Alguien se come a alguien? Solo hay peligro en la orilla donde NO está Bruno. */
export function danger([bruno, cat, mouse, cheese]) {
  if (cat === mouse && mouse !== bruno) return 'gato-raton';
  if (mouse === cheese && mouse !== bruno) return 'raton-queso';
  return null;
}

/** Cruza Bruno solo (cargo = null) o con un objeto ('gato' | 'raton' | 'queso'). Null si no se puede. */
export function move(state, cargo = null) {
  const next = [...state];
  next[0] = 1 - state[0];
  if (cargo !== null) {
    const at = ITEMS.indexOf(cargo);
    if (at < 1 || state[at] !== state[0]) return null;
    next[at] = next[0];
  }
  return next;
}

export const isSolved = (state) => state.every((side) => side === 1);
export const serialize = (state) => state.join('');
