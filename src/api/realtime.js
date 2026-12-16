/**
 * Cliente de Supabase Realtime sobre WebSocket nativo (protocolo Phoenix, vsn 1.0.0).
 *
 * Un único socket transporta varios canales. Cada mensaje es un JSON:
 *   { topic, event, payload, ref, join_ref }
 * `ref` es un contador que permite emparejar cada petición con su `phx_reply`.
 *
 * Reconexión: si el socket se cae se reintenta con espera exponencial (1 s, 2 s, 4 s…
 * hasta 30 s, con algo de azar para que una clase entera no reconecte a la vez) y, al
 * volver, se hace re-join de todos los canales y se avisa con onStatus('joined') para
 * que la vista pida el estado completo y no se pierda ningún cambio.
 */
export const HEARTBEAT_MS = 25_000;
export const JOIN_TIMEOUT_MS = 10_000;
const MAX_BACKOFF_MS = 30_000;
const OPEN = 1;

/** 1 s, 2 s, 4 s… 30 s, multiplicado por un factor aleatorio entre 0,5 y 1. */
export const backoffDelay = (attempt, random = Math.random) =>
  Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS) * (0.5 + random() / 2);

/**
 * @param {object} deps
 * @param {() => Promise<string|null>} deps.getToken  token de acceso vigente
 * @param {typeof WebSocket} deps.WebSocketImpl       inyectable para los tests
 */
export function createRealtime({
  url,
  anonKey,
  getToken,
  WebSocketImpl = globalThis.WebSocket,
  random = Math.random,
}) {
  const endpoint =
    `${url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;
  const channels = new Map(); // topic → canal

  let socket = null;
  let ref = 0;
  let attempts = 0;
  let heartbeatTimer = null;
  let reconnectTimer = null;
  let pendingHeartbeat = null;

  const nextRef = () => {
    ref += 1;
    return String(ref);
  };

  const isOpen = () => socket?.readyState === OPEN;

  /** Envía si hay conexión. Devuelve el ref usado, o null si no se pudo enviar. */
  function push(topic, event, payload, joinRef = null) {
    if (!isOpen()) return null;
    const messageRef = nextRef();
    socket.send(JSON.stringify({ topic, event, payload, ref: messageRef, join_ref: joinRef ?? messageRef }));
    return messageRef;
  }

  // ------------------------------------------------------------- conexión --

  function connect() {
    if (socket) return;
    clearTimeout(reconnectTimer);
    const current = new WebSocketImpl(endpoint);
    socket = current;
    // Los eventos de un socket ya sustituido se ignoran.
    const ifCurrent = (handler) => (event) => {
      if (socket === current) handler(event);
    };
    current.onopen = ifCurrent(() => {
      attempts = 0;
      pendingHeartbeat = null;
      heartbeatTimer = setInterval(heartbeat, HEARTBEAT_MS);
      for (const channel of channels.values()) channel.join();
    });
    current.onmessage = ifCurrent((event) => receive(event.data));
    current.onclose = ifCurrent(dropped);
    current.onerror = () => {}; // siempre va seguido de onclose
  }

  function dropped() {
    socket = null;
    clearInterval(heartbeatTimer);
    for (const channel of channels.values()) channel.lost();
    if (channels.size === 0) return;
    reconnectTimer = setTimeout(connect, backoffDelay(attempts, random));
    attempts += 1;
  }

  /** Cierra el socket sin esperar al evento onclose (que puede tardar si no hay red). */
  function kill() {
    const old = socket;
    dropped();
    old.close();
  }

  async function heartbeat() {
    // El latido anterior no ha tenido respuesta: la conexión está muerta aunque parezca abierta.
    if (pendingHeartbeat !== null) {
      kill();
      return;
    }
    pendingHeartbeat = push('phoenix', 'heartbeat', {});
    // El token caduca a la hora: si auth lo ha renovado, se comunica a los canales.
    const token = await getToken().catch(() => null);
    if (token === null) return;
    for (const channel of channels.values()) channel.updateToken(token);
  }

  function receive(raw) {
    const message = JSON.parse(raw);
    if (message.topic === 'phoenix') {
      if (message.ref === pendingHeartbeat) pendingHeartbeat = null;
      return;
    }
    channels.get(message.topic)?.receive(message);
  }

  // --------------------------------------------------------------- canales --

  /**
   * @param {string} name                   p. ej. "lobby" o "game:<uuid>"
   * @param {object} options
   * @param {boolean} [options.isPrivate]   exige autorización por RLS en realtime.messages
   * @param {Array}   [options.postgresChanges]  [{ event, schema, table, filter }]
   * @param {string}  [options.presenceKey] identificador propio en presence
   * @param {(event: string, payload: object) => void} [options.onBroadcast]
   * @param {(change: object) => void} [options.onPostgresChange]
   * @param {(keys: string[]) => void} [options.onPresence]  quién está conectado
   * @param {(status: 'joining'|'joined'|'lost'|'error') => void} [options.onStatus]
   */
  function createChannel(name, {
    isPrivate = false,
    postgresChanges = [],
    presenceKey = '',
    onBroadcast = () => {},
    onPostgresChange = () => {},
    onPresence = () => {},
    onStatus = () => {},
  }) {
    const topic = `realtime:${name}`;
    const usesPresence = presenceKey !== '';
    let status = 'lost';
    let joinRef = null;
    let channelToken = null; // último token que conoce el servidor para este canal
    let timer = null;
    let failures = 0;
    let closed = false;
    let present = new Map(); // clave → Set de phx_ref (una por pestaña abierta)

    function setStatus(next) {
      status = next;
      onStatus(next);
    }

    async function join() {
      clearTimeout(timer);
      setStatus('joining');
      // Si la sesión no se puede renovar ahora, se reintenta más tarde.
      const token = await getToken().catch(() => undefined);
      if (closed || status !== 'joining' || !isOpen()) return;
      if (token === undefined) {
        failed();
        return;
      }
      channelToken = token;
      present = new Map();
      joinRef = push(topic, 'phx_join', {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: presenceKey, enabled: usesPresence },
          postgres_changes: postgresChanges,
          private: isPrivate,
        },
        ...(token ? { access_token: token } : {}),
      });
      timer = setTimeout(failed, JOIN_TIMEOUT_MS);
    }

    /** El canal (no el socket) ha fallado: se reintenta solo él. */
    function failed() {
      clearTimeout(timer);
      setStatus('error');
      timer = setTimeout(join, backoffDelay(failures, random));
      failures += 1;
    }

    function reply({ ref: messageRef, payload }) {
      if (messageRef !== joinRef || status !== 'joining') return;
      if (payload.status !== 'ok') {
        failed();
        return;
      }
      clearTimeout(timer);
      failures = 0;
      setStatus('joined');
      if (usesPresence) {
        push(topic, 'presence', { type: 'presence', event: 'track', payload: {} }, joinRef);
      }
    }

    const refsOf = ({ metas }) => metas.map((meta) => meta.phx_ref);

    function presenceState(state) {
      present = new Map(Object.entries(state).map(([key, entry]) => [key, new Set(refsOf(entry))]));
      onPresence([...present.keys()]);
    }

    function presenceDiff({ joins, leaves }) {
      for (const [key, entry] of Object.entries(joins)) {
        present.set(key, new Set([...(present.get(key) ?? []), ...refsOf(entry)]));
      }
      for (const [key, entry] of Object.entries(leaves)) {
        const refs = present.get(key) ?? new Set();
        for (const presenceRef of refsOf(entry)) refs.delete(presenceRef);
        if (refs.size === 0) present.delete(key);
      }
      onPresence([...present.keys()]);
    }

    const handlers = {
      phx_reply: reply,
      phx_error: failed,
      // Phoenix también confirma con phx_close la sesión anterior al hacer re-join.
      phx_close: ({ ref: messageRef }) => {
        if (messageRef === joinRef) failed();
      },
      broadcast: ({ payload }) => onBroadcast(payload.event, payload.payload),
      postgres_changes: ({ payload }) => onPostgresChange(payload.data),
      presence_state: ({ payload }) => presenceState(payload),
      presence_diff: ({ payload }) => presenceDiff(payload),
    };

    return {
      topic,
      join,
      receive: (message) => handlers[message.event]?.(message),
      lost() {
        clearTimeout(timer);
        setStatus('lost');
      },
      updateToken(token) {
        if (status !== 'joined' || token === channelToken) return;
        channelToken = token;
        push(topic, 'access_token', { access_token: token }, joinRef);
      },
      send(event, payload) {
        if (status !== 'joined') return false;
        push(topic, 'broadcast', { type: 'broadcast', event, payload }, joinRef);
        return true;
      },
      close() {
        closed = true;
        clearTimeout(timer);
        push(topic, 'phx_leave', {}, joinRef);
      },
    };
  }

  return {
    /** Se une a un canal (abriendo el socket si hace falta) y devuelve { send, leave }. */
    subscribe(name, options = {}) {
      const channel = createChannel(name, options);
      channels.get(channel.topic)?.close();
      channels.set(channel.topic, channel);
      if (isOpen()) channel.join();
      else connect();
      return {
        /** Broadcast desde el cliente. Devuelve false si el canal no está unido. */
        send: channel.send,
        leave() {
          if (channels.get(channel.topic) !== channel) return;
          channel.close();
          channels.delete(channel.topic);
        },
      };
    },

    /** Reconecta ya, sin esperar (al volver a la pestaña o recuperar la red). */
    wake() {
      if (socket || channels.size === 0) return;
      attempts = 0;
      connect();
    },

    /** Cierre limpio: abandona todos los canales y no vuelve a conectar. */
    disconnect() {
      for (const channel of channels.values()) channel.close();
      channels.clear();
      clearTimeout(reconnectTimer);
      clearInterval(heartbeatTimer);
      const old = socket;
      socket = null;
      old?.close();
    },
  };
}
