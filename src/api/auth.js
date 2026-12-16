/** Autenticación con GoTrue (/auth/v1) por fetch. Guarda la sesión en `storage`. */
import { ApiError } from './http.js';

export const STORAGE_KEY = 'misterio-sesion';
/** Se renueva el token un minuto antes de que caduque. */
const MARGIN_MS = 60_000;

export function createAuth({ http, storage, now = Date.now }) {
  const listeners = new Set();
  let session = read();
  let refreshing = null;

  function read() {
    try {
      return JSON.parse(storage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  }

  function save(next) {
    session = next;
    if (next) storage.setItem(STORAGE_KEY, JSON.stringify(next));
    else storage.removeItem(STORAGE_KEY);
    for (const listener of listeners) listener(session);
  }

  const toSession = (data) => ({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: now() + data.expires_in * 1000,
    user: { id: data.user.id, email: data.user.email },
  });

  async function doRefresh() {
    try {
      const data = await http.raw('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: { refresh_token: session.refreshToken },
      });
      save(toSession(data));
      return session.accessToken;
    } catch (error) {
      // Un fallo de red o del servidor no invalida la sesión; un rechazo explícito, sí.
      if (error.status >= 400 && error.status < 500 && error.status !== 429) save(null);
      throw error;
    }
  }

  const auth = {
    get session() {
      return session;
    },
    get user() {
      return session?.user ?? null;
    },

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** @returns {Promise<boolean>} false si el proyecto exige confirmar el correo */
    async signUp({ email, password, username }) {
      const data = await http.raw('/auth/v1/signup', {
        method: 'POST',
        body: { email, password, data: { username } },
      });
      if (!data.access_token) return false;
      save(toSession(data));
      return true;
    },

    async signIn({ email, password }) {
      const data = await http.raw('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: { email, password },
      });
      save(toSession(data));
      return session.user;
    },

    /** Cierra la sesión en este dispositivo aunque el servidor no responda. */
    async signOut() {
      const token = session?.accessToken;
      save(null);
      if (!token) return;
      await http.raw('/auth/v1/logout?scope=local', { method: 'POST' }, token).catch(() => null);
    },

    fetchUser: () => http.request('/auth/v1/user'),

    /** Renueva el token. Si varias peticiones lo piden a la vez, comparten una sola llamada. */
    refresh() {
      if (!session) return Promise.reject(new ApiError('no_session', 401));
      refreshing ??= doRefresh().finally(() => {
        refreshing = null;
      });
      return refreshing;
    },

    /** Token válido (renovado si está a punto de caducar) o null sin sesión. */
    async getToken() {
      if (!session) return null;
      return now() >= session.expiresAt - MARGIN_MS ? auth.refresh() : session.accessToken;
    },
  };

  http.useTokens(auth);
  return auth;
}
