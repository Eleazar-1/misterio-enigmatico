/** Lecturas por PostgREST (/rest/v1). Las escrituras van por rpc.js. */

/** { select: 'id', id: 'eq.3', order: undefined } → "?select=id&id=eq.3" */
export function buildQuery(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) search.append(key, value);
  }
  const query = search.toString();
  return query === '' ? '' : `?${query}`;
}

// "hints" y "explanation" no tienen permiso de lectura: hay que enumerar las columnas.
const PUZZLE_COLUMNS = 'id,chapter,title,type,kind,difficulty,points,statement,options,config';
const DUEL_COLUMNS = 'slot,title,type,kind,difficulty,statement,options,config';

export function createDb(http) {
  const select = (table, params) => http.request(`/rest/v1/${table}${buildQuery(params)}`);
  const first = async (table, params) => (await select(table, { ...params, limit: 1 }))[0] ?? null;

  return {
    ranking: (limit = 20) => select('ranking', { select: '*', order: 'position.asc,username.asc', limit }),
    rankingOf: (userId) => first('ranking', { select: '*', id: `eq.${userId}` }),

    profile: (userId) => first('profiles', { select: '*', id: `eq.${userId}` }),
    usernames: (ids) => select('profiles', { select: 'id,username', id: `in.(${ids.join(',')})` }),
    isUsernameFree: async (username) =>
      (await first('profiles', { select: 'id', username: `eq.${username}` })) === null,
    rename: (userId, username) =>
      http.request(`/rest/v1/profiles${buildQuery({ id: `eq.${userId}` })}`, {
        method: 'PATCH',
        body: { username },
      }),

    waitingGames: () => select('waiting_games', { select: '*', order: 'created_at.desc', limit: 30 }),
    game: (id) => first('games', { select: '*', id: `eq.${id}` }),
    activeGame: (userId) =>
      first('games', {
        select: 'id,ends_at',
        status: 'eq.playing',
        or: `(host_id.eq.${userId},guest_id.eq.${userId})`,
        order: 'started_at.desc',
      }),
    /** Enigma extra de un robo a medias, o null. */
    pendingSteal: async (gameId, player, cell) =>
      (await first('game_steals', {
        select: 'puzzle_id',
        game_id: `eq.${gameId}`,
        player: `eq.${player}`,
        cell: `eq.${cell}`,
        done: 'is.false',
      }))?.puzzle_id ?? null,

    /** Enigmas generados de un duelo (o solo el del `slot` indicado). Solo si ha empezado. */
    gamePuzzles: (gameId, slot) =>
      select('game_puzzles', {
        select: DUEL_COLUMNS,
        game_id: `eq.${gameId}`,
        slot: slot === undefined ? undefined : `eq.${slot}`,
      }),

    /** Pistas que ya ha comprado el usuario en este duelo. */
    duelHints: (gameId) => select('game_hints', { select: 'slot,used', game_id: `eq.${gameId}` }),

    puzzles: () => select('puzzles', { select: PUZZLE_COLUMNS, order: 'id.asc' }),
    progress: (userId) => select('solo_progress', { select: '*', user_id: `eq.${userId}` }),
  };
}
