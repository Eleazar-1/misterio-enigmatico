/** El mapa rasgado: puzzle deslizante 3×3. El 0 es el hueco. */
import { neighbors } from '../board.js';
import { randomInt } from './random.js';

export const SIZE = 3;
export const SOLVED = [1, 2, 3, 4, 5, 6, 7, 8, 0];

export const isSolved = (state) => SOLVED.every((piece, i) => state[i] === piece);
export const serialize = (state) => state.join(',');

/** Desliza la pieza de la posición `pos` al hueco; null si no está al lado. */
export function move(state, pos) {
  const gap = state.indexOf(0);
  if (!neighbors(gap, SIZE).includes(pos)) return null;
  const next = [...state];
  next[gap] = state[pos];
  next[pos] = 0;
  return next;
}

/** Mezcla con movimientos legales desde el estado resuelto: siempre tiene solución. */
export function shuffle(random = Math.random, steps = 60) {
  let state = SOLVED;
  let previous = -1;
  for (let i = 0; i < steps; i += 1) {
    const gap = state.indexOf(0);
    const options = neighbors(gap, SIZE).filter((pos) => pos !== previous);
    state = move(state, options[randomInt(options.length, random)]);
    previous = gap;
  }
  return isSolved(state) ? move(state, 7) : state;
}
