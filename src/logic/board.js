/**
 * TABLERO — estructura de datos central del juego.
 *
 * Es una matriz size×size APLANADA: la casilla (fila, col) vive en `fila*size + col`.
 * En vez de un array de objetos se usa una "estructura de arrays": un array paralelo
 * por propiedad, con la misma representación que en Postgres (allí empiezan en 1 → idx+1).
 * Son TypedArrays: memoria contigua, acceso O(1) y copia muy barata.
 *
 *   owners[i]    0 = libre · 1 = anfitrión · 2 = invitado
 *   vals[i]      valor numérico de la casilla
 *   merged[i]    0 = sin fusionar · n = pertenece al bloque 2×2 cuya esquina superior izda. es n-1
 *   puzzleIds[i] enigma escondido en la casilla
 *   version      se incrementa en el servidor con cada cambio del tablero
 */

export const FREE = 0;
export const HOST = 1;
export const GUEST = 2;
export const DEFAULT_SIZE = 5;

export const indexOf = (row, col, size = DEFAULT_SIZE) => row * size + col;

export const coordsOf = (idx, size = DEFAULT_SIZE) => ({ row: Math.floor(idx / size), col: idx % size });

export const rivalOf = (player) => (player === HOST ? GUEST : HOST);

/** Las esquinas iniciales: (0,0) del anfitrión y (size-1,size-1) del invitado. */
export const isBase = (idx, size = DEFAULT_SIZE) => idx === 0 || idx === size * size - 1;

/** Vecinas ortogonales (2 en las esquinas, 3 en los bordes, 4 en el interior). */
export function neighbors(idx, size = DEFAULT_SIZE) {
  const { row, col } = coordsOf(idx, size);
  const result = [];
  if (row > 0) result.push(idx - size);
  if (col > 0) result.push(idx - 1);
  if (col < size - 1) result.push(idx + 1);
  if (row < size - 1) result.push(idx + size);
  return result;
}

/** Tablero inicial: todo libre salvo las dos bases, que valen 0. */
export function createBoard({ size = DEFAULT_SIZE, vals, puzzleIds }) {
  const total = size * size;
  const board = {
    size,
    version: 0,
    owners: new Int8Array(total),
    vals: Int16Array.from(vals),
    merged: new Int8Array(total),
    puzzleIds: Int16Array.from(puzzleIds),
  };
  board.owners[0] = HOST;
  board.owners[total - 1] = GUEST;
  board.vals[0] = 0;
  board.vals[total - 1] = 0;
  return board;
}

/** Convierte una fila de la tabla `games` (JSON de PostgREST) en un tablero del cliente. */
export const boardFromRow = (row) => ({
  size: row.size,
  version: row.version,
  owners: Int8Array.from(row.owners),
  vals: Int16Array.from(row.vals),
  merged: Int8Array.from(row.merged),
  puzzleIds: Int16Array.from(row.puzzle_ids),
});

/** Copia independiente; puzzleIds nunca cambia durante la partida y se comparte. */
export const cloneBoard = (board) => ({
  ...board,
  owners: board.owners.slice(),
  vals: board.vals.slice(),
  merged: board.merged.slice(),
});

/** Los cuatro índices del bloque 2×2 cuya esquina superior izquierda es `topLeft`. */
export const blockCells = (topLeft, size = DEFAULT_SIZE) => [
  topLeft,
  topLeft + 1,
  topLeft + size,
  topLeft + size + 1,
];

/**
 * Aplica un diff del servidor: { v, idx, owner, val, b }.
 *   v     versión del tablero DESPUÉS del cambio
 *   val   valor final de la casilla `idx` (ya duplicado si hubo fusión)
 *   b     esquina superior izquierda del bloque fusionado, o null
 *
 * Devuelve { status, board }:
 *   'applied'  el diff era justo el siguiente
 *   'stale'    ya lo teníamos (repetido o antiguo) → se ignora
 *   'gap'      falta alguno en medio → hay que pedir el estado completo
 */
export function applyDiff(board, diff) {
  if (diff.v <= board.version) return { status: 'stale', board };
  if (diff.v !== board.version + 1) return { status: 'gap', board };

  const next = cloneBoard(board);
  next.version = diff.v;
  next.owners[diff.idx] = diff.owner;
  if (Number.isInteger(diff.b)) {
    for (const cell of blockCells(diff.b, next.size)) {
      next.vals[cell] *= 2;
      next.merged[cell] = diff.b + 1;
    }
  }
  next.vals[diff.idx] = diff.val;
  return { status: 'applied', board: next };
}

/** Lista de casillas que cambian entre dos estados completos (tras una resincronización). */
export function diffBoards(prev, next) {
  const changes = [];
  for (let idx = 0; idx < next.owners.length; idx += 1) {
    const changed =
      prev.owners[idx] !== next.owners[idx] ||
      prev.vals[idx] !== next.vals[idx] ||
      prev.merged[idx] !== next.merged[idx];
    if (changed) {
      changes.push({ idx, owner: next.owners[idx], val: next.vals[idx], merged: next.merged[idx] });
    }
  }
  return changes;
}

/** Índices de todas las casillas de un jugador. */
export function territory(board, player) {
  const cells = [];
  board.owners.forEach((owner, idx) => {
    if (owner === player) cells.push(idx);
  });
  return cells;
}

/** ¿Alguna vecina ortogonal de `idx` es de `player`? */
export const isAdjacent = (board, player, idx) =>
  neighbors(idx, board.size).some((n) => board.owners[n] === player);

/**
 * Zona conectada (relleno por inundación) del jugador a partir de `start`.
 * Un robo puede partir un territorio en varios trozos; todos siguen sirviendo para atacar.
 */
export function connectedTerritory(board, player, start) {
  if (board.owners[start] !== player) return [];
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    for (const n of neighbors(queue.pop(), board.size)) {
      if (board.owners[n] === player && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return [...seen].sort((a, b) => a - b);
}

export const isFull = (board) => !board.owners.includes(FREE);
