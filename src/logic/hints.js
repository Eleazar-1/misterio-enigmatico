/** PISTAS: se compran en orden con velas. Una pista comprada se conserva para siempre. */
export const HINT_COSTS = [1, 1, 2];
export const MAX_HINTS = HINT_COSTS.length;
export const FIRST_TRY_REWARD = 2;

/** Coste de la siguiente pista, o null si ya se tienen todas. */
export const nextHintCost = (used) => HINT_COSTS[used] ?? null;

export const totalHintCost = (used) => HINT_COSTS.slice(0, used).reduce((sum, cost) => sum + cost, 0);

export function canBuyHint(candles, used) {
  const cost = nextHintCost(used);
  return cost !== null && candles >= cost;
}

/** Se ganan 2 velas al resolver un enigma a la primera. */
export const candleReward = (failedAttempts) => (failedAttempts === 0 ? FIRST_TRY_REWARD : 0);
