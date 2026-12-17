/** REGLAS del Duelo de Ingenio: funciones puras, sin DOM ni red. */
import { cloneBoard, blockCells, FREE, isAdjacent, isBase, isFull } from './board.js';
import { findMerge } from './scoring.js';

/** Duración del duelo, en minutos. El servidor comprueba los mismos límites. */
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 20;
export const DEFAULT_MINUTES = 6;
export const LOCK_MS = 15 * 1000;
export const GRACE_MS = 30 * 1000;

/** Convierte lo que se haya escrito en una duración válida. */
export function clampMinutes(value) {
  const minutes = Math.round(Number(value));
  if (String(value).trim() === '' || !Number.isFinite(minutes)) return DEFAULT_MINUTES;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, minutes));
}

/**
 * ¿Puede `player` atacar la casilla `idx`?
 * @returns {{ok: boolean, steal: boolean, reason: string|null}}
 *   reason: 'invalid' | 'own' | 'base' | 'fused' | 'not_adjacent' | 'locked' | null
 */
export function checkAttack(board, player, idx, { lockedUntil = 0, now = 0 } = {}) {
  const deny = (reason) => ({ ok: false, steal: false, reason });
  if (!Number.isInteger(idx) || idx < 0 || idx >= board.owners.length) return deny('invalid');
  const owner = board.owners[idx];
  if (owner === player) return deny('own');
  if (owner !== FREE && isBase(idx, board.size)) return deny('base');
  if (board.merged[idx] !== 0) return deny('fused');
  if (!isAdjacent(board, player, idx)) return deny('not_adjacent');
  if (lockedUntil > now) return deny('locked');
  return { ok: true, steal: owner !== FREE, reason: null };
}

/** Todas las casillas que el jugador puede atacar ahora mismo (para resaltarlas). */
export function attackableCells(board, player, locks = [], now = 0) {
  const cells = [];
  for (let idx = 0; idx < board.owners.length; idx += 1) {
    if (checkAttack(board, player, idx, { lockedUntil: locks[idx], now }).ok) cells.push(idx);
  }
  return cells;
}

/**
 * Conquista `idx` y resuelve la fusión. Devuelve el tablero nuevo y el mismo diff que
 * emitiría el servidor, de modo que applyDiff(board, diff) ≡ board nuevo.
 */
export function conquer(board, player, idx) {
  const next = cloneBoard(board);
  next.owners[idx] = player;
  next.version += 1;
  const topLeft = findMerge(next, player, idx);
  if (topLeft !== null) {
    for (const cell of blockCells(topLeft, next.size)) {
      next.vals[cell] *= 2;
      next.merged[cell] = topLeft + 1;
    }
  }
  const diff = { v: next.version, idx, owner: player, val: next.vals[idx], b: topLeft };
  return { board: next, diff };
}

/** La partida acaba con el tablero lleno o cuando se agota el tiempo. */
export const isGameOver = (board, now, endsAt) => isFull(board) || now >= endsAt;
