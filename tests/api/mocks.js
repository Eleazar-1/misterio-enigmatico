import { vi } from 'vitest';

export const URL = 'https://demo.supabase.co';
export const KEY = 'clave-anon';

/** Respuesta de fetch falsa. */
export const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  text: async () => (body === null ? '' : typeof body === 'string' ? body : JSON.stringify(body)),
});

/** fetch falso que devuelve las respuestas en orden; un Error se lanza como fallo de red. */
export function mockFetch(...responses) {
  const queue = [...responses];
  return vi.fn(async () => {
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next;
  });
}

export function mockStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

/** WebSocket falso: guarda lo enviado y deja simular al servidor. */
export class FakeWebSocket {
  static instances = [];

  static get last() {
    return FakeWebSocket.instances.at(-1);
  }

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    this.close = vi.fn(() => { this.readyState = 3; });
    FakeWebSocket.instances.push(this);
  }

  send(raw) {
    this.sent.push(JSON.parse(raw));
  }

  open() {
    this.readyState = 1;
    this.onopen({});
  }

  drop() {
    this.readyState = 3;
    this.onerror({});
    this.onclose({});
  }

  message(message) {
    this.onmessage({ data: JSON.stringify(message) });
  }

  sentEvents(event) {
    return this.sent.filter((m) => m.event === event);
  }
}
