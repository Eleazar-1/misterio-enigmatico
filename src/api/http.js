/**
 * Cliente HTTP mínimo para Supabase, sin SDK.
 * Añade las cabeceras `apikey` y, con sesión, `Authorization`; convierte los errores en ApiError y,
 * si el token ha caducado (401), lo renueva y repite la petición una sola vez.
 */
export class ApiError extends Error {
  /** @param {number} status código HTTP, o 0 si no hubo respuesta */
  constructor(code, status, details = null) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Auth y PostgREST devuelven el error en campos distintos. */
function errorFrom(status, body) {
  const code = body?.error_code ?? body?.message ?? body?.msg ?? body?.error_description ?? body?.error;
  return new ApiError(code ?? `http_${status}`, status, body);
}

async function parseBody(response) {
  const text = await response.text();
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

/**
 * @param {object} deps
 * @param {typeof fetch} deps.fetchImpl    inyectable para los tests
 * @param {object} [deps.tokens]           { getToken(), refresh() } — lo aporta auth.js
 */
export function createHttp({ url, anonKey, fetchImpl = (...args) => fetch(...args) }) {
  let tokens = null;

  async function send(path, { method = 'GET', body, headers = {} }, token) {
    let response;
    try {
      response = await fetchImpl(`${url}${path}`, {
        method,
        headers: {
          apikey: anonKey,
          // Solo con sesión: las claves nuevas (sb_publishable_…) no son un JWT y darían 401 aquí.
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (cause) {
      throw new ApiError('network_error', 0, cause);
    }
    const data = await parseBody(response);
    if (!response.ok) throw errorFrom(response.status, data);
    return data;
  }

  return {
    /** auth.js se registra aquí; así http.js no depende de él. */
    useTokens(provider) {
      tokens = provider;
    },

    /** Petición sin sesión o con un token explícito (la usa auth.js). */
    raw: (path, options = {}, token = null) => send(path, options, token),

    /** Petición en nombre del usuario conectado. */
    async request(path, options = {}) {
      const token = tokens ? await tokens.getToken() : null;
      try {
        return await send(path, options, token);
      } catch (error) {
        if (error.status !== 401 || token === null) throw error;
        return send(path, options, await tokens.refresh());
      }
    },
  };
}
