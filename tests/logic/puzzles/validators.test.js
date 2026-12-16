import { describe, expect, it } from 'vitest';
import * as river from '../../../src/logic/puzzles/river.js';
import * as slide from '../../../src/logic/puzzles/slide.js';
import * as guardians from '../../../src/logic/puzzles/guardians.js';
import * as jugs from '../../../src/logic/puzzles/jugs.js';
import * as hanoi from '../../../src/logic/puzzles/hanoi.js';
import * as magic from '../../../src/logic/puzzles/magicSquare.js';
import * as map from '../../../src/logic/puzzles/mapColoring.js';
import * as lights from '../../../src/logic/puzzles/lightsOut.js';
import { shuffled } from '../../../src/logic/puzzles/random.js';
import { seeded, sequence } from '../../helpers.js';

/** Búsqueda en anchura: longitud de la solución más corta (o Infinity). */
function shortest(start, expand, isSolved, key) {
  const seen = new Set([key(start)]);
  let frontier = [start];
  for (let depth = 0; frontier.length > 0; depth += 1) {
    if (frontier.some(isSolved)) return depth;
    const next = [];
    for (const state of frontier) {
      for (const candidate of expand(state)) {
        if (candidate && !seen.has(key(candidate))) {
          seen.add(key(candidate));
          next.push(candidate);
        }
      }
    }
    frontier = next;
  }
  return Infinity;
}

describe('river', () => {
  it('acepta la solución de referencia de 7 viajes', () => {
    let state = river.initial();
    for (const cargo of ['raton', null, 'gato', 'raton', 'queso', null, 'raton']) {
      state = river.move(state, cargo);
      expect(river.danger(state)).toBeNull();
    }
    expect(river.isSolved(state)).toBe(true);
    expect(river.serialize(state)).toBe('1111');
  });
  it('detecta los dos peligros y las cargas imposibles', () => {
    expect(river.danger(river.move(river.initial(), 'queso'))).toBe('gato-raton');
    expect(river.danger(river.move(river.initial(), 'gato'))).toBe('raton-queso');
    expect(river.move([1, 0, 0, 0], 'gato')).toBeNull();
    expect(river.move(river.initial(), 'perro')).toBeNull();
    expect(river.move(river.initial(), 'bruno')).toBeNull();
    expect(river.isSolved(river.initial())).toBe(false);
  });
  it('7 es el mínimo', () => {
    const expand = (s) => [null, 'gato', 'raton', 'queso']
      .map((c) => river.move(s, c)).filter((n) => n && !river.danger(n));
    expect(shortest(river.initial(), expand, river.isSolved, river.serialize)).toBe(river.MIN_MOVES);
  });
});

describe('slide', () => {
  it('solo mueve piezas junto al hueco', () => {
    const state = slide.move(slide.SOLVED, 5);
    expect(state).toEqual([1, 2, 3, 4, 5, 0, 7, 8, 6]);
    expect(slide.move(slide.SOLVED, 0)).toBeNull();
    expect(slide.isSolved(state)).toBe(false);
    expect(slide.isSolved(slide.move(state, 8))).toBe(true);
    expect(slide.serialize(slide.SOLVED)).toBe('1,2,3,4,5,6,7,8,0');
  });
  it('la mezcla es siempre resoluble y nunca sale resuelta', () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const state = slide.shuffle(seeded(seed));
      expect(slide.isSolved(state)).toBe(false);
      // En un 3×3 es resoluble si el nº de inversiones (sin el hueco) es par.
      const pieces = state.filter((p) => p !== 0);
      const inversions = pieces.flatMap((p, i) => pieces.slice(i + 1).filter((q) => q < p)).length;
      expect(inversions % 2).toBe(0);
    }
    expect(slide.isSolved(slide.shuffle(Math.random, 0))).toBe(false);
    expect(slide.isSolved(slide.shuffle())).toBe(false);
  });
});

describe('guardians', () => {
  it('solo hay dos soluciones: 2413 y 3142', () => {
    const found = [];
    for (let n = 0; n < 256; n += 1) {
      const state = [n >> 6, (n >> 4) & 3, (n >> 2) & 3, n & 3].map((c) => c + 1);
      if (guardians.isSolved(state)) found.push(guardians.serialize(state));
    }
    expect(found).toEqual(['2,4,1,3', '3,1,4,2']);
  });
  it('rechaza estados incompletos o inválidos', () => {
    expect(guardians.isSolved(guardians.initial())).toBe(false);
    expect(guardians.isSolved([2, 4, 1])).toBe(false);
    expect(guardians.isSolved([2, 4, 1, 9])).toBe(false);
    expect(guardians.conflicts([1, 0, 1, 0])).toEqual([0, 2]);
    expect(guardians.conflicts([1, 2, 0, 0])).toEqual([0, 1]);
  });
  it('pone y quita guardianes', () => {
    const state = guardians.toggle(guardians.initial(), 1, 3);
    expect(state).toEqual([0, 3, 0, 0]);
    expect(guardians.toggle(state, 1, 3)).toEqual([0, 0, 0, 0]);
  });
});

describe('jugs', () => {
  it('acepta la solución de referencia de 6 acciones', () => {
    let s = jugs.fill(jugs.initial(), 1);
    s = jugs.pour(s, 1);
    s = jugs.empty(s, 0);
    s = jugs.pour(s, 1);
    s = jugs.fill(s, 1);
    expect(jugs.isSolved(s)).toBe(false);
    s = jugs.pour(s, 1);
    expect(s).toEqual([3, 4]);
    expect(jugs.isSolved(s)).toBe(true);
    expect(jugs.serialize(s)).toBe('jarra5=4');
  });
  it('6 es el mínimo', () => {
    const expand = (s) => [0, 1].flatMap((j) => [jugs.fill(s, j), jugs.empty(s, j), jugs.pour(s, j)]);
    expect(shortest(jugs.initial(), expand, jugs.isSolved, String)).toBe(jugs.MIN_MOVES);
  });
});

describe('hanoi', () => {
  it('rechaza movimientos ilegales', () => {
    const state = hanoi.move(hanoi.initial(), 1, 3);
    expect(state).toEqual([3, 1, 1]);
    expect(hanoi.move(state, 1, 3)).toBeNull();
    expect(hanoi.move(state, 2, 3)).toBeNull();
    expect(hanoi.move(state, 1, 1)).toBeNull();
    expect(hanoi.move(state, 3, 1)).toEqual([1, 1, 1]);
  });
  it('se resuelve en 7 movimientos como mínimo', () => {
    const pegs = [1, 2, 3];
    const expand = (s) => pegs.flatMap((a) => pegs.map((b) => hanoi.move(s, a, b)));
    expect(shortest(hanoi.initial(), expand, hanoi.isSolved, hanoi.serialize)).toBe(hanoi.MIN_MOVES);
    expect(hanoi.serialize([3, 3, 3])).toBe('333');
  });
});

describe('magicSquare', () => {
  const solution = [2, 7, 6, 9, 5, 1, 4, 3, 8];
  it('acepta un cuadrado válido y rechaza los demás', () => {
    expect(magic.isSolved(solution)).toBe(true);
    expect(magic.isSolved([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(false);
    expect(magic.isSolved(Array(9).fill(5))).toBe(false);
    expect(magic.isSolved(magic.initial())).toBe(false);
    expect(magic.serialize(solution)).toBe('2,7,6,9,5,1,4,3,8');
  });
  it('un número solo puede estar en una casilla', () => {
    const state = magic.place(magic.place(magic.initial(), 0, 5), 4, 5);
    expect(state).toEqual([0, 0, 0, 0, 5, 0, 0, 0, 0]);
    expect(magic.lineSums(state)).toEqual([0, 5, 0, 0, 5, 0, 5, 5]);
    expect(magic.place(state, 4, 0)).toEqual(magic.initial());
  });
});

describe('mapColoring', () => {
  it('acepta el ejemplo y rechaza choques, huecos y un 4.º color', () => {
    expect(map.isSolved([1, 2, 3, 1, 2, 1])).toBe(true);
    expect(map.serialize([1, 2, 3, 1, 2, 1])).toBe('123121');
    expect(map.isSolved([1, 1, 3, 1, 2, 1])).toBe(false);
    expect(map.conflicts([1, 1, 3, 1, 2, 1])).toEqual([[0, 1], [1, 3]]);
    expect(map.isSolved(map.initial())).toBe(false);
    expect(map.isSolved([1, 2, 3, 4, 2, 1])).toBe(false);
  });
  it('pinta una región', () => expect(map.paint(map.initial(), 2, 3)).toEqual([0, 0, 3, 0, 0, 0]));
});

describe('lightsOut', () => {
  it('pulsar dos veces lo deja igual', () => {
    const once = lights.press(lights.OFF, 4);
    expect(lights.serialize(once)).toBe('010111010');
    expect(lights.isSolved(once)).toBe(false);
    expect(lights.press(once, 4)).toEqual(lights.OFF);
  });
  it('la mezcla es resoluble y nunca sale resuelta', () => {
    const presses = (s) => lights.OFF.map((_, i) => lights.press(s, i));
    for (let seed = 0; seed < 10; seed += 1) {
      const state = lights.shuffle(seeded(seed));
      expect(lights.isSolved(state)).toBe(false);
      expect(shortest(state, presses, lights.isSolved, lights.serialize)).toBeLessThanOrEqual(9);
    }
    // La pulsación inicial se anula a sí misma: se conserva la primera.
    expect(lights.shuffle(sequence(0, 0, 0.9))).toEqual(lights.press(lights.OFF, 0));
    expect(lights.isSolved(lights.shuffle())).toBe(false);
  });
});

it('shuffled baraja sin perder elementos ni mutar', () => {
  const items = [1, 2, 3, 4];
  expect(shuffled(items, () => 0)).toEqual([2, 3, 4, 1]);
  expect(shuffled(items).sort()).toEqual(items);
  expect(items).toEqual([1, 2, 3, 4]);
});
