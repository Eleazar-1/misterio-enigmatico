/** Las farolas de la verja: Lights Out 3×3. 1 = encendida. */
import { neighbors } from '../board.js';
import { randomInt } from './random.js';

export const SIZE = 3;
export const OFF = Array(SIZE * SIZE).fill(0);

/** Cambia una farola y sus vecinas ortogonales. */
export function press(state, pos) {
  const affected = [pos, ...neighbors(pos, SIZE)];
  return state.map((light, i) => (affected.includes(i) ? 1 - light : light));
}

export const isSolved = (state) => state.every((light) => light === 0);
export const serialize = (state) => state.join('');

/**
 * Pulsa farolas al azar desde "todo apagado", así siempre hay solución. En 3×3 cada
 * conjunto de pulsaciones da un estado distinto: con al menos una, nunca sale resuelto.
 */
export function shuffle(random = Math.random) {
  let state = press(OFF, randomInt(OFF.length, random));
  const first = state;
  for (let pos = 0; pos < OFF.length; pos += 1) {
    if (random() < 0.5) state = press(state, pos);
  }
  return isSolved(state) ? first : state;
}
