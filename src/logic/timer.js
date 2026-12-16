/** TIEMPOS. El reloj siempre se recibe como parámetro para poder testear sin esperar. */

export const remainingMs = (until, now) => Math.max(0, until - now);

/** 65000 → "1:05". Redondea hacia arriba para que 0:00 signifique de verdad "se acabó". */
export function formatClock(ms) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const secondsLeft = (until, now) => Math.ceil(remainingMs(until, now) / 1000);

/**
 * Los relojes de los móviles no coinciden con el del servidor. Con una petición se estima
 * la diferencia suponiendo que la ida y la vuelta tardan lo mismo.
 */
export const clockOffset = (serverNow, sentAt, receivedAt) => serverNow - (sentAt + receivedAt) / 2;

/** Devuelve una función que solo da permiso (true) una vez cada `intervalMs`. */
export function createThrottle(intervalMs, now = Date.now) {
  let last = -Infinity;
  return () => {
    const current = now();
    if (current - last < intervalMs) return false;
    last = current;
    return true;
  };
}
