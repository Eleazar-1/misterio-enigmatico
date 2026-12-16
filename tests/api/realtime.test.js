import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backoffDelay, createRealtime, HEARTBEAT_MS, JOIN_TIMEOUT_MS } from '../../src/api/realtime.js';
import { FakeWebSocket, KEY, URL } from './mocks.js';

let getToken;
let realtime;
const flush = () => vi.advanceTimersByTimeAsync(0);
const socket = () => FakeWebSocket.last;

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
  getToken = vi.fn(async () => 'token1');
  // random = 1 → las esperas valen exactamente 1 s, 2 s, 4 s…
  realtime = createRealtime({ url: URL, anonKey: KEY, getToken, WebSocketImpl: FakeWebSocket, random: () => 1 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Suscribe, abre el socket y contesta "ok" al phx_join. */
async function joined(name = 'game:1', options = {}) {
  const onStatus = vi.fn();
  const channel = realtime.subscribe(name, { onStatus, ...options });
  if (socket().readyState !== 1) socket().open();
  await flush();
  accept();
  return { channel, onStatus, topic: `realtime:${name}` };
}
const lastJoin = () => socket().sentEvents('phx_join').at(-1);
const accept = (join = lastJoin()) =>
  socket().message({ topic: join.topic, event: 'phx_reply', ref: join.ref, payload: { status: 'ok', response: {} } });
const beat = () => vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
const ack = () => socket().message({
  topic: 'phoenix', event: 'phx_reply', ref: socket().sentEvents('heartbeat').at(-1).ref, payload: { status: 'ok' },
});

describe('unión a canales', () => {
  it('abre el socket y envía phx_join con su configuración y el token', async () => {
    const change = { event: '*', schema: 'public', table: 'games' };
    realtime.subscribe('lobby', { postgresChanges: [change] });
    expect(socket().url).toBe('wss://demo.supabase.co/realtime/v1/websocket?apikey=clave-anon&vsn=1.0.0');
    expect(socket().sent).toEqual([]);
    socket().open();
    await flush();
    expect(socket().sent).toEqual([{
      topic: 'realtime:lobby', event: 'phx_join', ref: '1', join_ref: '1',
      payload: {
        config: {
          broadcast: { ack: false, self: false }, presence: { key: '', enabled: false },
          postgres_changes: [change], private: false,
        },
        access_token: 'token1',
      },
    }]);
  });

  it('informa del estado y no envía token si no hay sesión', async () => {
    getToken.mockResolvedValue(null);
    const { onStatus } = await joined();
    expect(onStatus.mock.calls.flat()).toEqual(['joining', 'joined']);
    expect(lastJoin().payload).not.toHaveProperty('access_token');
  });

  it('varios canales comparten socket', async () => {
    await joined('lobby');
    await joined('game:1', { isPrivate: true });
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(lastJoin().payload.config.private).toBe(true);
  });

  it('suscribirse y salir antes de que abra el socket no crea otro ni envía nada', async () => {
    realtime.subscribe('lobby');
    realtime.subscribe('game:1').leave();
    expect(FakeWebSocket.instances).toHaveLength(1);
    socket().open();
    await flush();
    expect(socket().sent.map((m) => m.topic)).toEqual(['realtime:lobby']);
  });

  it('suscribirse dos veces al mismo canal sustituye al anterior', async () => {
    const first = await joined();
    await joined();
    expect(socket().sentEvents('phx_leave')).toHaveLength(1);
    first.channel.leave(); // ya no es el vigente: no hace nada
    expect(socket().sentEvents('phx_leave')).toHaveLength(1);
  });

  it('con un rechazo espera y vuelve a intentarlo', async () => {
    const onStatus = vi.fn();
    realtime.subscribe('game:1', { onStatus });
    socket().open();
    await flush();
    socket().message({ topic: 'realtime:game:1', event: 'phx_reply', ref: lastJoin().ref, payload: { status: 'error' } });
    expect(onStatus).toHaveBeenLastCalledWith('error');
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket().sentEvents('phx_join')).toHaveLength(2);
    accept();
    expect(onStatus).toHaveBeenLastCalledWith('joined');
  });

  it('si el servidor no contesta al join, caduca y reintenta', async () => {
    const onStatus = vi.fn();
    realtime.subscribe('game:1', { onStatus });
    socket().open();
    await flush();
    await vi.advanceTimersByTimeAsync(JOIN_TIMEOUT_MS);
    expect(onStatus).toHaveBeenLastCalledWith('error');
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket().sentEvents('phx_join')).toHaveLength(2);
  });

  it('si no se puede obtener el token, reintenta', async () => {
    getToken.mockRejectedValueOnce(new Error('sin red'));
    realtime.subscribe('game:1');
    socket().open();
    await flush();
    expect(socket().sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket().sentEvents('phx_join')).toHaveLength(1);
  });

  it('salir mientras se espera el token cancela la unión', async () => {
    const channel = realtime.subscribe('game:1');
    socket().open();
    channel.leave();
    await flush();
    expect(socket().sentEvents('phx_join')).toEqual([]);
  });

  it('ignora respuestas con otra ref, canales ajenos y eventos desconocidos', async () => {
    const { onStatus, topic } = await joined();
    onStatus.mockClear();
    socket().message({ topic, event: 'phx_reply', ref: '999', payload: { status: 'error' } });
    socket().message({ topic, event: 'phx_reply', ref: lastJoin().ref, payload: { status: 'ok' } });
    socket().message({ topic: 'realtime:otro', event: 'broadcast', payload: {} });
    socket().message({ topic, event: 'system', payload: {} });
    expect(onStatus).not.toHaveBeenCalled();
  });
});

describe('mensajes', () => {
  it('entrega broadcasts y cambios de Postgres', async () => {
    const onBroadcast = vi.fn();
    const onPostgresChange = vi.fn();
    const { topic } = await joined('game:1', { onBroadcast, onPostgresChange });
    socket().message({ topic, event: 'broadcast', payload: { type: 'broadcast', event: 'cell', payload: { v: 1 } } });
    socket().message({ topic, event: 'postgres_changes', payload: { ids: [1], data: { type: 'INSERT' } } });
    expect(onBroadcast).toHaveBeenCalledWith('cell', { v: 1 });
    expect(onPostgresChange).toHaveBeenCalledWith({ type: 'INSERT' });
  });

  it('sin manejadores no falla', async () => {
    const { topic } = await joined();
    expect(() => {
      socket().message({ topic, event: 'broadcast', payload: {} });
      socket().message({ topic, event: 'postgres_changes', payload: {} });
      socket().message({ topic, event: 'presence_state', payload: {} });
    }).not.toThrow();
  });

  it('envía broadcasts solo cuando está unido', async () => {
    const channel = realtime.subscribe('game:1');
    expect(channel.send('hola', {})).toBe(false);
    socket().open();
    await flush();
    accept();
    expect(channel.send('hola', { a: 1 })).toBe(true);
    expect(socket().sent.at(-1)).toMatchObject({
      event: 'broadcast', join_ref: lastJoin().ref, payload: { type: 'broadcast', event: 'hola', payload: { a: 1 } },
    });
  });
});

describe('presence', () => {
  it('se anuncia y mantiene la lista de conectados', async () => {
    const onPresence = vi.fn();
    const { topic } = await joined('game:1', { presenceKey: 'ana', onPresence });
    expect(socket().sent.at(-1)).toMatchObject({ event: 'presence', payload: { type: 'presence', event: 'track' } });

    const meta = (...refs) => ({ metas: refs.map((phx_ref) => ({ phx_ref })) });
    const diff = (joins, leaves) => socket().message({ topic, event: 'presence_diff', payload: { joins, leaves } });
    socket().message({ topic, event: 'presence_state', payload: { ana: meta('a') } });
    expect(onPresence).toHaveBeenLastCalledWith(['ana']);
    diff({ leo: meta('b') }, {});
    diff({ leo: meta('c') }, {}); // segunda pestaña
    diff({}, { leo: meta('b') });
    expect(onPresence).toHaveBeenLastCalledWith(['ana', 'leo']);
    diff({}, { leo: meta('c'), nadie: meta('x') });
    expect(onPresence).toHaveBeenLastCalledWith(['ana']);
  });
});

describe('latido', () => {
  it('late cada 25 s y acepta la respuesta', async () => {
    await joined();
    await beat();
    expect(socket().sentEvents('heartbeat')).toEqual([
      expect.objectContaining({ topic: 'phoenix', payload: {} }),
    ]);
    socket().message({ topic: 'phoenix', event: 'phx_reply', ref: 'otra', payload: {} });
    ack();
    await beat();
    expect(socket().sentEvents('heartbeat')).toHaveLength(2);
    expect(socket().close).not.toHaveBeenCalled();
  });

  it('sin respuesta da la conexión por muerta y reconecta', async () => {
    const { onStatus } = await joined();
    const dead = socket();
    await beat();
    await beat();
    expect(dead.close).toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith('lost');
    dead.onclose({}); // llega tarde: se ignora
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('comunica el token renovado solo a los canales unidos', async () => {
    await joined('lobby');
    realtime.subscribe('game:1'); // aún sin confirmar
    await flush();
    getToken.mockResolvedValue('token2');
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    const sent = socket().sentEvents('access_token');
    expect(sent.map((m) => [m.topic, m.payload.access_token])).toEqual([['realtime:lobby', 'token2']]);
  });

  it('un fallo al renovar el token no rompe el latido', async () => {
    await joined();
    getToken.mockRejectedValueOnce(new Error('red'));
    await beat();
    expect(socket().sentEvents('access_token')).toEqual([]);
  });
});

describe('reconexión', () => {
  it('reintenta con espera exponencial y vuelve a unirse', async () => {
    const { onStatus } = await joined();
    socket().drop();
    expect(onStatus).toHaveBeenLastCalledWith('lost');
    await vi.advanceTimersByTimeAsync(999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWebSocket.instances).toHaveLength(2);
    socket().drop();
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeWebSocket.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    socket().open();
    await flush();
    accept();
    expect(onStatus).toHaveBeenLastCalledWith('joined');
  });

  it('perder el socket mientras se pide el token no envía nada', async () => {
    realtime.subscribe('game:1');
    socket().open();
    socket().drop();
    await flush();
    expect(socket().sent).toEqual([]);
  });

  it.each(['phx_error', 'phx_close'])('un %s del servidor re-une solo ese canal', async (event) => {
    const { onStatus, topic } = await joined();
    socket().message({ topic, event, ref: lastJoin().ref, payload: {} });
    expect(onStatus).toHaveBeenLastCalledWith('error');
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket().sentEvents('phx_join')).toHaveLength(2);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('un phx_close de una unión anterior se ignora', async () => {
    const { onStatus, topic } = await joined();
    socket().message({ topic, event: 'phx_close', ref: 'vieja', payload: {} });
    expect(onStatus).toHaveBeenLastCalledWith('joined');
  });

  it('wake reconecta al instante, pero solo si hace falta', async () => {
    realtime.wake();
    expect(FakeWebSocket.instances).toHaveLength(0);
    await joined();
    realtime.wake();
    expect(FakeWebSocket.instances).toHaveLength(1);
    socket().drop();
    realtime.wake();
    expect(FakeWebSocket.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5000); // el temporizador pendiente se canceló
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('la espera crece hasta 30 s con una parte aleatoria', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map((n) => backoffDelay(n, () => 1)))
      .toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(backoffDelay(0, () => 0)).toBe(500);
    expect(backoffDelay(0)).toBeLessThanOrEqual(1000);
  });
});

describe('cierre', () => {
  it('leave envía phx_leave y deja de recibir', async () => {
    const onBroadcast = vi.fn();
    const { channel, topic } = await joined('game:1', { onBroadcast });
    channel.leave();
    expect(socket().sent.at(-1)).toMatchObject({ topic, event: 'phx_leave' });
    socket().message({ topic, event: 'broadcast', payload: {} });
    expect(onBroadcast).not.toHaveBeenCalled();
    socket().drop(); // sin canales no hay nada que reconectar
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('disconnect cierra todo sin reconectar', async () => {
    realtime.disconnect(); // sin socket no hace nada
    await joined();
    const ws = socket();
    realtime.disconnect();
    expect(ws.sent.at(-1).event).toBe('phx_leave');
    expect(ws.close).toHaveBeenCalled();
    ws.onclose({});
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

it('por defecto usa el WebSocket global', () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  createRealtime({ url: 'http://localhost:54321', anonKey: 'a b', getToken }).subscribe('lobby');
  expect(socket().url).toBe('ws://localhost:54321/realtime/v1/websocket?apikey=a%20b&vsn=1.0.0');
});
