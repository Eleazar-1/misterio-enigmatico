/** Cada enigma generado se resuelve por separado en JavaScript, leyendo solo su enunciado. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createLocalDb } from '../../scripts/local/db.js';
import { DUEL_TITLES, solveDuelPuzzle } from '../../scripts/local/duelSolver.js';
import { matchesAnswer } from '../../src/logic/answers.js';
import { CHARACTERS } from '../../src/ui/assets/art.js';

const SAMPLES = 60;
let db;
let templates;
beforeAll(async () => {
  db = await createLocalDb();
  await db.query('select setseed(0.1907)'); // el azar de los tests es siempre el mismo
  templates = (await db.query('select private.duel_templates() as t')).rows[0].t;
});

const generate = async (template, count) => (await db.query(
  'select private.generate_puzzle($1) as p from generate_series(1, $2)', [template, count])).rows.map((r) => r.p);

it('hay un resolutor para cada plantilla', () => expect(templates).toHaveLength(DUEL_TITLES.length));

describe.each(Array.from({ length: 21 }, (_, i) => i))('plantilla %i', (index) => {
  it('la solución es correcta y el enigma está completo', async () => {
    const puzzles = await generate(templates[index], SAMPLES);
    for (const p of puzzles) {
      const context = `${p.title}: ${p.statement} ${JSON.stringify(p.config)}`;
      expect(matchesAnswer(p.type, solveDuelPuzzle(p), p.answer), `${context} → ${p.answer}`).toBe(true);
      expect(p.difficulty).toBeGreaterThanOrEqual(1);
      expect(p.difficulty).toBeLessThanOrEqual(5);
      expect(p.hints).toHaveLength(3);
      expect(p.hints.every(Boolean), context).toBe(true);
      expect(p.explanation).toBeTruthy();
      expect(CHARACTERS).toHaveProperty(p.config.asker);
      if (p.type === 'choice') {
        expect(new Set(p.options).size).toBe(4);
        expect(p.options.filter((o) => matchesAnswer('choice', o, p.answer))).toHaveLength(1);
      }
    }
    // Salvo los dos minijuegos (que se mezclan en el cliente), los datos cambian.
    if (puzzles[0].type !== 'interactive') {
      expect(new Set(puzzles.map((p) => p.statement + JSON.stringify(p.config))).size).toBeGreaterThan(5);
    }
  });
});
