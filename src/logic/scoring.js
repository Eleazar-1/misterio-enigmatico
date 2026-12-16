/**
 * PUNTUACIÓN. El servidor aplica estas mismas reglas en SQL (003_rpc.sql); los casos de
 * tests/fixtures/*.json se ejecutan contra las dos implementaciones.
 */
import { blockCells, coordsOf, DEFAULT_SIZE, GUEST, HOST } from './board.js';

/** Puntos de detective que se suman al ranking al acabar un duelo. */
export const DUEL_POINTS = { win: 30, lose: 10, draw: 20, abandon: 0 };

/** Premio en modo solitario por resolver un interactivo con el mínimo de movimientos. */
export const PERFECT_BONUS = 10;

/**
 * Valor de una casilla: dificultad×10, +10 en el anillo interior y +30 en el centro.
 * Con dificultades 1-5 el rango es 10..80.
 */
export function cellValue(difficulty, idx, size = DEFAULT_SIZE) {
  const { row, col } = coordsOf(idx, size);
  const middle = (size - 1) / 2;
  const distance = Math.max(Math.abs(row - middle), Math.abs(col - middle));
  if (distance === 0) return difficulty * 10 + 30;
  return difficulty * 10 + (distance === 1 ? 10 : 0);
}

/**
 * Busca el bloque 2×2 que se fusiona al conquistar `idx`, o null.
 * Los (hasta) cuatro bloques posibles comparten `idx`, y una casilla solo puede fusionarse
 * una vez, así que nunca hay más de una fusión por conquista. Si varios bloques son
 * posibles se elige el de mayor valor y, a igualdad, el de índice menor.
 */
export function findMerge(board, player, idx) {
  const { size, owners, vals, merged } = board;
  const { row, col } = coordsOf(idx, size);
  let best = null;
  let bestSum = -1;
  for (const r of [row - 1, row]) {
    for (const c of [col - 1, col]) {
      if (r < 0 || c < 0 || r >= size - 1 || c >= size - 1) continue;
      const topLeft = r * size + c;
      const cells = blockCells(topLeft, size);
      if (!cells.every((cell) => owners[cell] === player && merged[cell] === 0)) continue;
      const sum = cells.reduce((total, cell) => total + vals[cell], 0);
      if (sum > bestSum) {
        best = topLeft;
        bestSum = sum;
      }
    }
  }
  return best;
}

/** Suma de valores (con fusiones) y número de casillas de un jugador. */
export function scoreOf(board, player) {
  let points = 0;
  let cells = 0;
  for (let idx = 0; idx < board.owners.length; idx += 1) {
    if (board.owners[idx] === player) {
      points += board.vals[idx];
      cells += 1;
    }
  }
  return { points, cells };
}

/** 1 = anfitrión · 2 = invitado · 0 = empate. Desempata el número de casillas. */
export function decideWinner(board) {
  const host = scoreOf(board, HOST);
  const guest = scoreOf(board, GUEST);
  const difference = host.points - guest.points || host.cells - guest.cells;
  if (difference === 0) return 0;
  return difference > 0 ? HOST : GUEST;
}

/** Puntos de ranking de `player` según el ganador (y quién abandonó, si alguien lo hizo). */
export function duelPoints(player, winner, abandonedBy = 0) {
  if (player === abandonedBy) return DUEL_POINTS.abandon;
  if (winner === 0) return DUEL_POINTS.draw;
  return winner === player ? DUEL_POINTS.win : DUEL_POINTS.lose;
}

/** Solitario: −10 % por intento fallido, mínimo el 40 %, más el premio por perfección. */
export function soloPoints(basePoints, failedAttempts, perfect = false) {
  const percent = Math.max(40, 100 - failedAttempts * 10);
  return Math.round((basePoints * percent) / 100) + (perfect ? PERFECT_BONUS : 0);
}
