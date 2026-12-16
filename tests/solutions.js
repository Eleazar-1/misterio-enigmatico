import { readFileSync } from 'node:fs';

/** Lee las soluciones de la migración, que es el único sitio donde están. */
const sql = readFileSync(new URL('../supabase/migrations/005_seed_solutions.sql', import.meta.url), 'utf8');

export const solutions = new Map(
  [...sql.matchAll(/^ {2}\((\d+), '(.*)'\)/gm)].map(([, id, answer]) => [Number(id), answer.split('|')]),
);
export const numeric = (id) => Number(solutions.get(id)[0]);
