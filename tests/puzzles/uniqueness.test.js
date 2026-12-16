/** Comprueba por cálculo o fuerza bruta que cada solución es correcta y única (§7). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import puzzles from '../../supabase/seed/puzzles.json';
import { numeric, solutions } from '../solutions.js';
import { buildSeed } from '../../scripts/build-seed.js';
import { matchesAnswer } from '../../src/logic/answers.js';
import { EULER_FIGURES, oddVertices } from '../../src/ui/puzzles/eulerFigures.js';
import * as guardians from '../../src/logic/puzzles/guardians.js';
import * as hanoi from '../../src/logic/puzzles/hanoi.js';
import * as jugs from '../../src/logic/puzzles/jugs.js';
import * as lights from '../../src/logic/puzzles/lightsOut.js';
import * as magic from '../../src/logic/puzzles/magicSquare.js';
import * as map from '../../src/logic/puzzles/mapColoring.js';
import * as river from '../../src/logic/puzzles/river.js';
import * as slide from '../../src/logic/puzzles/slide.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const permutations = (items) => (items.length < 2 ? [items]
  : items.flatMap((x, i) => permutations(items.toSpliced(i, 1)).map((rest) => [x, ...rest])));

describe('integridad de los datos', () => {
  it('hay 50 enigmas completos, con solución y sin spoilers en el JSON', () => {
    expect(puzzles.map((p) => p.id)).toEqual(range(1, 50));
    expect([...solutions.keys()]).toEqual(range(1, 50));
    for (const p of puzzles) {
      expect(p.chapter).toBe(Math.ceil(p.id / 10));
      expect(p.points).toBe({ 1: 20, 2: 30, 3: 40, 4: 50, 5: 80 }[p.difficulty]);
      expect(p.hints).toHaveLength(3);
      expect(p).not.toHaveProperty('answer');
      expect(Boolean(p.kind)).toBe(p.type === 'interactive');
      expect(Boolean(p.options)).toBe(p.type === 'choice');
    }
  });
  it('en los de opciones, exactamente una es la correcta', () => {
    for (const p of puzzles.filter((q) => q.type === 'choice')) {
      const accepted = solutions.get(p.id).join('|');
      expect(p.options.filter((o) => matchesAnswer('choice', o, accepted)), p.title).toHaveLength(1);
    }
  });
  it('la migración 004 está generada a partir del JSON actual', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/004_seed_puzzles.sql', import.meta.url), 'utf8');
    expect(sql).toBe(buildSeed(puzzles));
  });
});

describe('enigmas numéricos', () => {
  const check = (id, title, solve) => it(`${id} · ${title}`, () => expect(solve()).toBe(numeric(id)));

  check(1, 'campanadas', () => (12 - 1) * (5 / (6 - 1)));
  check(2, 'el gato en la escalera', () => {
    for (let minute = 1, step = 0; ; minute += 1) {
      step += 3;
      if (step >= 10) return minute;
      step -= 2;
    }
  });
  check(3, 'la familia', () => {
    const found = range(1, 20).flatMap((boys) => range(1, 20)
      .filter((girls) => boys - 1 === girls && boys === 2 * (girls - 1)).map((girls) => boys + girls));
    expect(found).toHaveLength(1);
    return found[0];
  });
  check(4, 'perlas: cada pesada distingue entre 3 grupos', () => range(1, 9).find((k) => 3 ** k >= 9));
  check(9, 'monedas de 3 y 5', () => {
    const payable = (n) => range(0, n).some((a) => range(0, n).some((b) => 3 * a + 5 * b === n));
    return Math.max(...range(1, 100).filter((n) => !payable(n)));
  });
  check(10, 'la florista', () => {
    const found = range(1, 80).filter((h) => 3 * h + 12 === 2 * (h + 12));
    expect(found).toHaveLength(1);
    return found[0];
  });
  check(11, 'la serie', () => {
    const series = [2];
    while (series.length < 6) series.push(2 * series.at(-1) - 1);
    expect(series.slice(0, 5)).toEqual([2, 3, 5, 9, 17]);
    return series[5];
  });
  check(12, 'cuadrados en 4×4', () => range(1, 4).reduce((sum, k) => sum + (5 - k) ** 2, 0));
  check(13, 'triángulos en el vitral', () => {
    // Hacia arriba de lado k: (4-k)(5-k)/2. Hacia abajo solo caben de lado 1: 3.
    return range(1, 3).reduce((sum, k) => sum + ((4 - k) * (5 - k)) / 2, 0) + 3;
  });
  check(16, 'el tren', () => (200 + 400) / 20);
  check(19, 'apretones', () => range(1, 6).flatMap((a) => range(1, 6).filter((b) => b > a)).length);
  check(26, 'el ladrillo', () => range(1, 20).find((kg) => kg === 1 + kg / 2));
  check(27, 'la goma', () => range(1, 110).find((c) => c + (c + 100) === 110));
  check(36, 'velocidad media', () => (2 * 30 * 60) / (30 + 60));
  check(38, 'agujas del reloj', () => {
    // La diferencia de ángulo avanza 11 vueltas en 12 h: una coincidencia por vuelta.
    const minutes = new Set(range(0, 10).map((k) => (k * 720) / 11));
    for (const m of minutes) expect((((m * 5.5) % 360) + 360) % 360).toBeCloseTo(0, 6);
    return minutes.size;
  });
  check(40, 'el número del farolero', () => {
    const found = range(10, 99).filter((x) => {
      const [a, b] = [Math.floor(x / 10), x % 10];
      return a + b === 9 && b * 10 + a === x + 27;
    });
    expect(found).toHaveLength(1);
    return found[0];
  });
  check(41, 'caminos', () => {
    const paths = (x, y) => (x === 0 || y === 0 ? 1 : paths(x - 1, y) + paths(x, y - 1));
    return paths(3, 3);
  });
  check(42, 'el dado', () => 7 - 1 + (7 - 2) + (7 - 3));
  check(43, 'las pesas', () => {
    const reachable = (weights) => weights.reduce(
      (sums, w) => new Set([...sums].flatMap((s) => [s - w, s, s + w])), new Set([0]));
    const sums = reachable([1, 3, 9, 27]);
    expect(range(1, 40).every((kg) => sums.has(kg))).toBe(true);
    // Con 3 pesas hay como mucho (3³-1)/2 = 13 pesos positivos: no bastan.
    expect((3 ** 3 - 1) / 2).toBeLessThan(40);
    return 4;
  });
  check(46, 'el cubo pintado', () => {
    const axis = [0, 1, 2];
    return axis.flatMap((x) => axis.flatMap((y) => axis.map((z) => [x, y, z])))
      .filter((c) => c.filter((v) => v !== 1).length === 2).length;
  });
  check(47, 'la cola', () => 6 + 1 + 6);
  check(50, 'la caja fuerte: 938 es la única solución de 000 a 999', () => {
    const clues = [['135', 1, 0], ['246', 0, 0], ['357', 0, 1], ['891', 0, 2], ['750', 0, 0]];
    const found = range(0, 999).map((x) => String(x).padStart(3, '0'))
      .filter((code) => new Set(code).size === 3)
      .filter((code) => clues.every(([guess, placed, misplaced]) => {
        const hits = [...guess].filter((d, i) => code[i] === d).length;
        const present = [...guess].filter((d) => code.includes(d)).length;
        return hits === placed && present - hits === misplaced;
      }));
    expect(found).toEqual(['938']);
    return Number(found[0]);
  });
});

describe('enigmas de lógica', () => {
  it('7 · tres vecinos: solo es coherente que diga la verdad Benito', () => {
    const worlds = range(0, 7).map((n) => [n & 1, n & 2, n & 4].map(Boolean))
      .filter(([a, b, c]) => a === !b && b === !c && c === (!a && !b));
    expect(worlds).toEqual([[false, true, false]]);
    expect(solutions.get(7)).toEqual(['Solo Benito']);
  });

  it('21 · la carta cifrada se descifra', () => {
    const plain = [...'NJTUFSJP'].map((c) => String.fromCharCode(c.charCodeAt(0) - 1)).join('');
    expect(plain.toLowerCase()).toBe(solutions.get(21)[0]);
  });

  it('24 · tres viajeros: única asignación posible', () => {
    const found = permutations(['roja', 'verde', 'azul']).filter(([ana, luis]) => ana !== 'roja' && luis === 'verde');
    expect(found).toEqual([['azul', 'verde', 'roja']]);
  });

  it('30 · solo una figura se puede dibujar de un trazo (0 o 2 vértices impares)', () => {
    const drawable = Object.entries(EULER_FIGURES).filter(([, f]) => oddVertices(f).length <= 2);
    expect(drawable.map(([name]) => name)).toEqual(solutions.get(30));
    expect(Object.keys(EULER_FIGURES)).toEqual(puzzles[29].options);
  });
});

describe('interactivos: las soluciones del servidor son las que acepta el validador del cliente', () => {
  it('14 · guardianes', () => {
    const all = range(0, 255).map((n) => [n >> 6, (n >> 4) & 3, (n >> 2) & 3, n & 3].map((c) => c + 1));
    expect(all.filter(guardians.isSolved).map(guardians.serialize)).toEqual(solutions.get(14));
  });
  it('29 · los 8 cuadrados mágicos', () => {
    const found = permutations(range(1, 9)).filter(magic.isSolved).map(magic.serialize);
    expect(found).toEqual(solutions.get(29));
    expect(found).toHaveLength(8);
  });
  it('35 · todos los coloreados con 3 colores', () => {
    const all = range(0, 3 ** 6 - 1).map((n) => [...n.toString(3).padStart(6, '0')].map((d) => Number(d) + 1));
    expect(all.filter(map.isSolved).map(map.serialize)).toEqual(solutions.get(35));
  });
  it('6, 8, 15, 20 y 44 · estado final', () => {
    expect([river.serialize([1, 1, 1, 1])]).toEqual(solutions.get(6));
    expect([slide.serialize(slide.SOLVED)]).toEqual(solutions.get(8));
    expect([jugs.serialize([3, 4])]).toEqual(solutions.get(15));
    expect([hanoi.serialize([3, 3, 3])]).toEqual(solutions.get(20));
    expect([lights.serialize(lights.OFF)]).toEqual(solutions.get(44));
    for (const [id, min] of [[6, river.MIN_MOVES], [15, jugs.MIN_MOVES], [20, hanoi.MIN_MOVES]]) {
      expect(puzzles[id - 1].config.min_moves).toBe(min);
    }
  });
});
