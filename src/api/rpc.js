/** Llamadas a las funciones del servidor (/rest/v1/rpc/<funcion>). */
export function createRpc(http) {
  const call = (name, body = {}) => http.request(`/rest/v1/rpc/${name}`, { method: 'POST', body });

  return {
    serverTime: () => call('server_time'),

    createGame: (isPublic, minutes) => call('create_game', { p_is_public: isPublic, p_minutes: minutes }),
    joinGame: (code) => call('join_game', { p_code: code }),
    setReady: (gameId, ready) => call('set_ready', { p_game_id: gameId, p_ready: ready }),
    startGame: (gameId) => call('start_game', { p_game_id: gameId }),
    submitAnswer: (gameId, cell, answer, steal = false) =>
      call('submit_answer', { p_game_id: gameId, p_cell: cell, p_answer: answer, p_steal: steal }),
    finishIfExpired: (gameId) => call('finish_if_expired', { p_game_id: gameId }),
    leaveGame: (gameId) => call('leave_game', { p_game_id: gameId }),
    ping: (gameId) => call('ping_game', { p_game_id: gameId }),
    claimAbandonment: (gameId) => call('claim_abandonment', { p_game_id: gameId }),
    sendEmote: (gameId, emote) => call('send_emote', { p_game_id: gameId, p_emote: emote }),

    submitSoloAnswer: (puzzleId, answer, hintsUsed = 0) =>
      call('submit_solo_answer', { p_puzzle_id: puzzleId, p_answer: answer, p_hints_used: hintsUsed }),
    useDuelHint: (gameId, slot, n) => call('use_duel_hint', { p_game_id: gameId, p_slot: slot, p_n: n }),
    useHint: (puzzleId, n) => call('use_hint', { p_puzzle_id: puzzleId, p_n: n }),
  };
}
