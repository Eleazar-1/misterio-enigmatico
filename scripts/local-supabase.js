/**
 * Emulador local de Supabase para desarrollar y probar SIN cuenta ni internet.
 *
 *   npm run supabase:local      (y en .env: VITE_SUPABASE_URL=http://localhost:54321)
 *
 * Ejecuta las migraciones reales sobre Postgres en WASM (PGlite) e imita la parte de
 * Auth, PostgREST y Realtime que usa el juego. Usuarios, sesiones y partidas se guardan en
 * la carpeta .supabase-local (Git la ignora).
 *
 *   npm run supabase:local -- --reset     borra los datos y empieza de cero
 *   npm run supabase:local -- --memory    no guarda nada (para pruebas)
 *
 * Es una herramienta de desarrollo: no forma parte de lo que se despliega.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createLocalDb, createUser, queryAs } from './local/db.js';

const PORT = Number(process.env.PORT ?? 54321);
const TOKEN_SECONDS = 3600;

// Dos procesos no pueden abrir la misma carpeta: se comprueba antes que el puerto está libre.
await new Promise((resolve) => {
  const probe = createServer();
  probe.once('error', () => {
    console.error(`El puerto ${PORT} está ocupado: probablemente el emulador ya está en marcha.`);
    process.exit(1);
  });
  probe.listen(PORT, () => probe.close(resolve));
});

const inMemory = process.argv.includes('--memory');
const dataDir = fileURLToPath(new URL(`../.supabase-local/${PORT}`, import.meta.url));
if (!inMemory && process.argv.includes('--reset')) rmSync(dataDir, { recursive: true, force: true });
if (!inMemory) mkdirSync(dataDir, { recursive: true });
const db = await createLocalDb(inMemory ? undefined : dataDir);

// Las sesiones también se guardan, para no tener que volver a entrar al reiniciar.
await db.exec(`create table if not exists local.sessions (
  refresh_token text primary key, access_token text not null, user_id uuid not null, email text not null)`);
const accessTokens = new Map(); // token → id de usuario
const refreshTokens = new Map();
for (const row of (await db.query('select * from local.sessions')).rows) {
  accessTokens.set(row.access_token, row.user_id);
  refreshTokens.set(row.refresh_token, { id: row.user_id, email: row.email });
}

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

// ------------------------------------------------------------------- Auth --

const hash = (password) => createHash('sha256').update(String(password)).digest('hex');

async function issue(user) {
  const session = { access_token: randomUUID(), refresh_token: randomUUID(), expires_in: TOKEN_SECONDS, user };
  accessTokens.set(session.access_token, user.id);
  refreshTokens.set(session.refresh_token, user);
  await db.query('insert into local.sessions values ($1, $2, $3, $4)',
    [session.refresh_token, session.access_token, user.id, user.email]);
  return session;
}

async function authRoute(path, params, body, userId) {
  if (path === 'signup') {
    if (String(body.password ?? '').length < 6) throw new HttpError(422, 'weak_password');
    const taken = (await db.query('select 1 from auth.users where email = $1', [body.email])).rows.length > 0;
    if (taken) throw new HttpError(422, 'user_already_exists');
    const id = await createUser(db, body.data?.username, body.email, hash(body.password));
    return issue({ id, email: body.email });
  }
  if (path === 'token' && params.get('grant_type') === 'password') {
    const { rows } = await db.query('select id, email from auth.users where email = $1 and password = $2',
      [body.email, hash(body.password)]);
    if (rows.length === 0) throw new HttpError(400, 'invalid_credentials');
    return issue(rows[0]);
  }
  if (path === 'token') {
    const user = refreshTokens.get(body.refresh_token);
    if (!user) throw new HttpError(400, 'refresh_token_not_found');
    refreshTokens.delete(body.refresh_token);
    await db.query('delete from local.sessions where refresh_token = $1', [body.refresh_token]);
    return issue(user);
  }
  if (path === 'logout') return null;
  if (path === 'user' && userId) return { id: userId };
  throw new HttpError(401, 'no_authorization');
}

// -------------------------------------------------------------- PostgREST --

const ident = (name) => {
  if (!/^[a-z_]+$/.test(name)) throw new HttpError(400, `identificador no válido: ${name}`);
  return `"${name}"`;
};

/** Traduce los filtros que usa src/api/db.js (eq, in, is, or, order, limit) a SQL. */
function whereClause(params, values) {
  const condition = (column, expression) => {
    const [, operator, value] = /^(eq|in|is)\.(.*)$/s.exec(expression);
    if (operator === 'is') return `${ident(column)} is ${value === 'false' ? 'false' : 'null'}`;
    const list = operator === 'in' ? value.slice(1, -1).split(',') : [value];
    values.push(list);
    return `${ident(column)}::text = any($${values.length})`;
  };
  const conditions = [];
  for (const [key, value] of params) {
    if (['select', 'order', 'limit'].includes(key)) continue;
    if (key === 'or') {
      const parts = value.slice(1, -1).split(',').map((part) => {
        const [column, ...rest] = part.split('.');
        return condition(column, rest.join('.'));
      });
      conditions.push(`(${parts.join(' or ')})`);
    } else {
      conditions.push(condition(key, value));
    }
  }
  return conditions.length ? ` where ${conditions.join(' and ')}` : '';
}

async function restRoute(method, path, params, body, userId) {
  if (path.startsWith('rpc/')) {
    const names = Object.keys(body ?? {});
    const args = names.map((name, i) => `${ident(name)} => $${i + 1}`).join(', ');
    const rows = await queryAs(db, userId, `select public.${ident(path.slice(4))}(${args}) as result`, Object.values(body ?? {}));
    return rows[0].result === '' ? null : rows[0].result;
  }
  const table = `public.${ident(path)}`;
  const values = [];
  if (method === 'PATCH') {
    const sets = Object.entries(body).map(([column, value]) => {
      values.push(value);
      return `${ident(column)} = $${values.length}`;
    });
    await queryAs(db, userId, `update ${table} set ${sets.join(', ')}${whereClause(params, values)}`, values);
    return null;
  }
  const select = params.get('select');
  const columns = select === '*' ? '*' : select.split(',').map(ident).join(', ');
  const order = params.get('order')?.split(',').map((term) => {
    const [column, direction] = term.split('.');
    return `${ident(column)} ${direction === 'desc' ? 'desc' : 'asc'}`;
  }).join(', ');
  const sql = `select ${columns} from ${table}${whereClause(params, values)}` +
    `${order ? ` order by ${order}` : ''}${params.get('limit') ? ` limit ${Number(params.get('limit'))}` : ''}`;
  return queryAs(db, userId, sql, values);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${PORT}`);
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*, authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Content-Type': 'application/json',
  };
  const finish = (status, data) => {
    response.writeHead(status, headers);
    response.end(data === null || data === undefined ? '' : JSON.stringify(data));
  };
  if (request.method === 'OPTIONS') return finish(204);
  try {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    const token = (request.headers.authorization ?? '').replace('Bearer ', '');
    const userId = accessTokens.get(token) ?? null;
    if (!userId && token && token !== request.headers.apikey) throw new HttpError(401, 'JWT expired');
    const [, area, , ...rest] = url.pathname.split('/');
    const path = rest.join('/');
    const data = area === 'auth'
      ? await authRoute(path, url.searchParams, body, userId)
      : await restRoute(request.method, path, url.searchParams, body, userId);
    return finish(data === null ? 204 : 200, data);
  } catch (error) {
    return finish(error.status ?? 400, { message: error.message });
  }
});

// --------------------------------------------------------------- Realtime --

const sockets = new Set(); // cada uno: { ws, joined: Map(topic → { config, userId, ref }) }
const presence = new Map(); // topic → Map(clave → [{ phx_ref }])

const deliver = (client, message) => client.ws.send(JSON.stringify({ ref: null, ...message }));
function toTopic(topic, event, payload) {
  for (const client of sockets) {
    if (client.joined.has(topic)) deliver(client, { topic, event, payload });
  }
}

function untrack(client, topic) {
  const entry = client.joined.get(topic);
  client.joined.delete(topic);
  const key = entry?.config.presence?.key;
  const present = presence.get(topic);
  if (!entry?.phxRef || !present?.has(key)) return;
  const metas = present.get(key).filter((meta) => meta.phx_ref !== entry.phxRef);
  if (metas.length) present.set(key, metas);
  else present.delete(key);
  toTopic(topic, 'presence_diff', { joins: {}, leaves: { [key]: { metas: [{ phx_ref: entry.phxRef }] } } });
}

async function onMessage(client, { topic, event, payload, ref }) {
  const answer = (status) => deliver(client, { topic, event: 'phx_reply', ref, payload: { status, response: {} } });
  if (event === 'heartbeat') return answer('ok');
  if (event === 'phx_leave') {
    untrack(client, topic);
    return answer('ok');
  }
  if (event === 'phx_join') {
    const userId = accessTokens.get(payload.access_token) ?? null;
    if (payload.config.private) {
      const allowed = userId && (await queryAs(db, userId, 'select private.is_player_of_topic($1) as ok',
        [topic.replace('realtime:', '')]))[0].ok;
      if (!allowed) return answer('error');
    }
    untrack(client, topic);
    client.joined.set(topic, { config: payload.config, userId, phxRef: null });
    answer('ok');
    const state = Object.fromEntries([...(presence.get(topic) ?? [])].map(([key, metas]) => [key, { metas }]));
    return deliver(client, { topic, event: 'presence_state', payload: state });
  }
  const entry = client.joined.get(topic);
  if (event === 'presence' && entry) {
    const { key } = entry.config.presence;
    entry.phxRef = randomUUID();
    if (!presence.has(topic)) presence.set(topic, new Map());
    const present = presence.get(topic);
    present.set(key, [...(present.get(key) ?? []), { phx_ref: entry.phxRef }]);
    toTopic(topic, 'presence_diff', { joins: { [key]: { metas: [{ phx_ref: entry.phxRef }] } }, leaves: {} });
  }
  return undefined;
}

new WebSocketServer({ server }).on('connection', (ws) => {
  const client = { ws, joined: new Map() };
  sockets.add(client);
  ws.on('message', (raw) => onMessage(client, JSON.parse(raw)).catch(console.error));
  ws.on('close', () => {
    for (const topic of [...client.joined.keys()]) untrack(client, topic);
    sockets.delete(client);
  });
});

// Broadcast desde la base de datos (realtime.send).
await db.listen('realtime', (raw) => {
  const { topic, event, payload } = JSON.parse(raw);
  toTopic(`realtime:${topic}`, 'broadcast', { type: 'broadcast', event, payload });
});

// postgres_changes de "games": como en Supabase, un cambio solo llega a quien puede ver la
// fila (salas públicas en espera) y los DELETE llegan a todos.
await db.exec(`
  create or replace function public.local_notify() returns trigger language plpgsql security definer as $$
  begin
    perform pg_notify('games', jsonb_build_object('type', tg_op, 'id', coalesce(new.id, old.id),
      'visible', tg_op = 'DELETE' or (new.status = 'waiting' and new.is_public))::text);
    return null;
  end $$;
  create or replace trigger local_notify after insert or update or delete on public.games
    for each row execute function public.local_notify();`);
await db.listen('games', (raw) => {
  const { type, id, visible } = JSON.parse(raw);
  if (!visible) return;
  for (const client of sockets) {
    for (const [topic, { config }] of client.joined) {
      if (config.postgres_changes?.some((c) => c.event === '*' || c.event === type)) {
        deliver(client, { topic, event: 'postgres_changes', payload: { ids: [1], data: { type, table: 'games', record: { id } } } });
      }
    }
  }
});

server.listen(PORT, () => {
  console.log(`Supabase local en http://localhost:${PORT} (clave anon: cualquiera)`);
  console.log(inMemory ? 'Modo memoria: los datos se perderán al cerrarlo.' : `Datos guardados en ${dataDir}`);
});

// Cierre ordenado con Ctrl+C o al apagar.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, async () => {
    await db.close();
    process.exit(0);
  });
}
