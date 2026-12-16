/** La torre del relojero: Hanói de 3 engranajes. Estado: barra (1-3) de cada engranaje, del pequeño al grande. */
export const DISCS = 3;
export const MIN_MOVES = 7;

export const initial = () => [1, 1, 1];

/** Engranaje superior de una barra (0 = el más pequeño), o -1 si está vacía. */
export const topDisc = (state, peg) => state.indexOf(peg);

/** Mueve el engranaje superior de `from` a `to`; null si el movimiento es ilegal. */
export function move(state, from, to) {
  const disc = topDisc(state, from);
  if (disc === -1 || from === to) return null;
  const target = topDisc(state, to);
  if (target !== -1 && target < disc) return null;
  return state.map((peg, i) => (i === disc ? to : peg));
}

export const isSolved = (state) => state.every((peg) => peg === 3);
export const serialize = (state) => state.join('');
