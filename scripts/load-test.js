/**
 * Prueba de carga: N partidas simultáneas (2N jugadores con sus WebSockets) usando los
 * mismos clientes de src/api que el navegador. Mide la latencia de submit_answer y el
 * tiempo hasta que el RIVAL recibe el diff por Realtime.
 *
 *   npm run load-test -- 10 15        10 partidas, 15 jugadas por partida
 *
 * Toma la URL y la clave de .env o de las variables de entorno. Crea usuarios de prueba:
 * úsalo contra el emulador local o un proyecto de pruebas, no contra producción.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createHttp } from '../src/api/http.js';
import { createAuth } from '../src/api/auth.js';
import { createDb } from '../src/api/db.js';
import { createRpc } from '../src/api/rpc.js';
import { createRealtime } from '../src/api/realtime.js';
import { applyDiff, boardFromRow, rivalOf } from '../src/logic/board.js';
import { attackableCells } from '../src/logic/rules.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  console.error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY');
  process.exit(1);
}
const GAMES = Number(process.argv[2] ?? 10);
const MOVES = Number(process.argv[3] ?? 15);
const run = Date.now().toString(36);
// Supabase rechaza dominios de ejemplo en el registro: contra un proyecto real, indica uno tuyo.
const DOMAIN = process.env.LOAD_TEST_EMAIL_DOMAIN ?? 'example.com';

// Las respuestas salen de la migración: el robot necesita acertar para conquistar.
const answers = new Map([...readFileSync(new URL('../supabase/migrations/005_seed_solutions.sql', import.meta.url), 'utf8')
  .matchAll(/^ {2}\((\d+), '(.*)'\)/gm)].map(([, id, text]) => [Number(id), text.split('|')[0]]));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const submitTimes = [];
const broadcastTimes = [];
let errors = 0;

async function createPlayer(name) {
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
  const http = createHttp({ url, anonKey });
  const auth = createAuth({ http, storage });
  const ok = await auth.signUp({ email: `${name}@${DOMAIN}`, password: `clave-${run}`, username: name });
  if (!ok) throw new Error('Desactiva "Confirm email" en Authentication → Providers para esta prueba');
  return { db: createDb(http), rpc: createRpc(http), realtime: createRealtime({ url, anonKey, getToken: auth.getToken }) };
}

const joinChannel = (player, gameId, key, onDiff) => new Promise((resolve) => {
  player.realtime.subscribe(`game:${gameId}`, {
    isPrivate: true,
    presenceKey: key,
    onBroadcast: (event, payload) => event === 'cell' && onDiff(payload),
    onStatus: (status) => status === 'joined' && resolve(),
  });
});

async function playGame(n) {
  const players = { 1: await createPlayer(`bot${run}a${n}`), 2: await createPlayer(`bot${run}b${n}`) };
  const { id, code } = await players[1].rpc.createGame(false);
  await players[2].rpc.joinGame(code);
  const waiting = new Map(); // versión → función que anota la llegada al rival
  await Promise.all([1, 2].map((me) => joinChannel(players[me], id, String(me), (diff) => {
    if (diff.owner !== me) waiting.get(diff.v)?.();
  })));
  await Promise.all([1, 2].map((me) => players[me].rpc.setReady(id, true)));
  await players[1].rpc.startGame(id);

  let board = boardFromRow(await players[1].db.game(id));
  let player = 1;
  for (let move = 0; move < MOVES; move += 1, player = rivalOf(player)) {
    const cell = attackableCells(board, player).find((c) => board.owners[c] === 0);
    if (cell === undefined) continue;
    const started = performance.now();
    const arrival = new Promise((resolve) => {
      waiting.set(board.version + 1, () => resolve(performance.now() - started));
      setTimeout(resolve, 10_000, null);
    });
    const { diff } = await players[player].rpc.submitAnswer(id, cell, answers.get(board.puzzleIds[cell]));
    submitTimes.push(performance.now() - started);
    const latency = await arrival;
    if (latency === null) errors += 1;
    else broadcastTimes.push(latency);
    board = applyDiff(board, diff).board;
    await sleep(500 + Math.random() * 1000);
  }
  for (const p of Object.values(players)) p.realtime.disconnect();
}

const percentile = (values, p) => values.sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const summary = (name, values) => console.log(values.length === 0 ? `${name}: sin datos`
  : `${name.padEnd(28)} n=${values.length}  p50=${percentile(values, 0.5).toFixed(0)} ms  p95=${percentile(values, 0.95).toFixed(0)} ms  máx=${percentile(values, 1).toFixed(0)} ms`);

console.log(`${GAMES} partidas simultáneas (${GAMES * 2} jugadores), ${MOVES} jugadas por partida…`);
const results = await Promise.allSettled(Array.from({ length: GAMES }, (_, n) => playGame(n)));
for (const failed of results.filter((r) => r.status === 'rejected')) console.error('Partida fallida:', failed.reason.message);
summary('submit_answer', submitTimes);
summary('diff recibido por el rival', broadcastTimes);
console.log(`diffs perdidos: ${errors} · partidas fallidas: ${results.filter((r) => r.status === 'rejected').length}`);
process.exit(0);
