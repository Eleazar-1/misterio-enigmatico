/** Instancias únicas de la capa de comunicación y datos compartidos entre vistas. */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.js';
import { createAuth } from './api/auth.js';
import { createDb } from './api/db.js';
import { createHttp } from './api/http.js';
import { createRealtime } from './api/realtime.js';
import { createRpc } from './api/rpc.js';
import { createStore } from './state/store.js';

const http = createHttp({ url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY });
export const auth = createAuth({ http, storage: localStorage });
export const db = createDb(http);
export const rpc = createRpc(http);
export const realtime = createRealtime({
  url: SUPABASE_URL,
  anonKey: SUPABASE_ANON_KEY,
  getToken: () => auth.getToken(),
});

/** { profile } del usuario conectado; la cabecera se repinta sola al cambiar. */
export const store = createStore({ profile: null });

export async function refreshProfile() {
  if (!auth.user) return null;
  const profile = await db.profile(auth.user.id);
  store.set({ profile });
  return profile;
}

// Los enunciados no cambian: se piden una vez y abrir una casilla es instantáneo.
let puzzlesPromise = null;
export function loadPuzzles() {
  puzzlesPromise ??= db.puzzles()
    .then((list) => new Map(list.map((puzzle) => [puzzle.id, puzzle])))
    .catch((error) => {
      puzzlesPromise = null;
      throw error;
    });
  return puzzlesPromise;
}

auth.onChange((session) => {
  if (!session) {
    store.set({ profile: null });
    realtime.disconnect();
  }
});

// Al volver a la pestaña o recuperar la red se reconecta sin esperar al siguiente intento.
window.addEventListener('online', () => realtime.wake());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) realtime.wake();
});
