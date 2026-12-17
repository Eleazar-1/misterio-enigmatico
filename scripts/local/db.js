/** Postgres local (PGlite, WASM) con las migraciones reales del proyecto. */
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migrations = new URL('../../supabase/migrations/', import.meta.url);

/**
 * Sin `dataDir` la base de datos vive en memoria (tests). Con él se guarda en esa carpeta,
 * y en cada arranque solo se aplican las migraciones nuevas, sin tocar los datos.
 */
export async function createLocalDb(dataDir) {
  const db = new PGlite(dataDir);
  const { rows } = await db.query(`select to_regclass('local.migrations') is not null as ready`);
  if (!rows[0].ready) {
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(new URL('supabase-stubs.sql', import.meta.url), 'utf8'));
      await tx.exec('create schema local; create table local.migrations (name text primary key);');
    });
  }
  const applied = new Set((await db.query('select name from local.migrations')).rows.map((row) => row.name));
  for (const file of readdirSync(migrations).sort()) {
    if (applied.has(file)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(new URL(file, migrations), 'utf8'));
      await tx.query('insert into local.migrations values ($1)', [file]);
    });
  }
  return db;
}

/**
 * Ejecuta una consulta como la haría PostgREST: en una transacción, con el rol del usuario
 * y su id en los "claims" del JWT. Con userId = null se actúa como visitante anónimo.
 */
export function queryAs(db, userId, sql, params = [], topic = '') {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`,
      [userId ? JSON.stringify({ sub: userId }) : '', topic]);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    return (await tx.query(sql, params)).rows;
  });
}

export async function createUser(db, username, email = `${username}@example.com`, password = '') {
  const { rows } = await db.query(
    'insert into auth.users (email, password, raw_user_meta_data) values ($1, $2, $3) returning id',
    [email, password, { username }]);
  return rows[0].id;
}
