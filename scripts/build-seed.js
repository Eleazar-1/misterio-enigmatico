/**
 * Genera supabase/migrations/004_seed_puzzles.sql a partir de supabase/seed/puzzles.json,
 * que es la fuente única de los enunciados. Las soluciones NO están en el JSON: viven
 * solo en 005_seed_solutions.sql.  Uso: npm run seed:build
 */
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);

const text = (value) => (value === null ? 'null' : `'${String(value).replaceAll("'", "''")}'`);
const json = (value) => (value === null ? 'null' : `${text(JSON.stringify(value))}::jsonb`);

export function buildSeed(puzzles) {
  const rows = puzzles.map((p) =>
    `  (${p.id}, ${p.chapter}, ${text(p.title)}, ${text(p.type)}, ${text(p.kind)}, ${p.difficulty}, ${p.points},\n` +
    `   ${text(p.statement)},\n   ${json(p.options)}, ${json(p.config)},\n   ${json(p.hints)},\n   ${text(p.explanation)})`);
  return `-- GENERADO por "npm run seed:build" a partir de supabase/seed/puzzles.json. No editar a mano.
insert into public.puzzles
  (id, chapter, title, type, kind, difficulty, points, statement, options, config, hints, explanation)
values
${rows.join(',\n')}
on conflict (id) do update set
  chapter = excluded.chapter, title = excluded.title, type = excluded.type, kind = excluded.kind,
  difficulty = excluded.difficulty, points = excluded.points, statement = excluded.statement,
  options = excluded.options, config = excluded.config, hints = excluded.hints,
  explanation = excluded.explanation;
`;
}

if (process.argv[1]?.endsWith('build-seed.js')) {
  const puzzles = JSON.parse(readFileSync(new URL('supabase/seed/puzzles.json', root), 'utf8'));
  writeFileSync(new URL('supabase/migrations/004_seed_puzzles.sql', root), buildSeed(puzzles));
  console.log(`004_seed_puzzles.sql generado con ${puzzles.length} enigmas`);
}
