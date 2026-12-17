/**
 * Página del duelo (#/partida/:id).
 *
 * El servidor manda. La vista pide el estado completo (GET) al entrar y cada vez que el
 * canal se (re)une, y entre medias solo aplica diffs. Recargar la página es seguro: no hay
 * nada en memoria que no se pueda volver a pedir.
 */
import { auth, db, realtime, refreshProfile, rpc } from '../../services.js';
import { applyDiff, blockCells, boardFromRow, diffBoards, FREE, rivalOf } from '../../logic/board.js';
import { attackableCells, checkAttack, GRACE_MS } from '../../logic/rules.js';
import { duelPoints, scoreOf } from '../../logic/scoring.js';
import { clockOffset, createThrottle, formatClock, remainingMs, secondsLeft } from '../../logic/timer.js';
import { navigate } from '../../router.js';
import { icons, PLAYER_COLORS, seal, villageMap } from '../assets/art.js';
import { confirmDialog, dialog, page, toast } from '../components/common.js';
import { createPuzzlePanel } from '../components/puzzlePanel.js';
import { art, h } from '../dom.js';
import { errorMessage, MOVE_REASONS } from '../messages.js';
import { play } from '../sound.js';

const EMOTES = ['¡Ajá!', 'Hmm…', '¡Elemental!', '¡Por los pelos!', 'Qué niebla…', '¡Buena!'];
const PING_MS = 10_000;
const HELP = 'Pulsa una casilla iluminada para abrir su enigma.';

export async function gameView({ id: gameId }) {
  const sentAt = Date.now();
  const [serverNow, firstRow, puzzleRows, hintRows] = await Promise.all([
    rpc.serverTime().then((time) => ({ time, receivedAt: Date.now() })),
    db.game(gameId), db.gamePuzzles(gameId), db.duelHints(gameId), refreshProfile(),
  ]);
  if (!firstRow || ![firstRow.host_id, firstRow.guest_id].includes(auth.user.id)) {
    toast(MOVE_REASONS.finished);
    navigate('/');
    return { el: h('main', {}) };
  }
  if (firstRow.status === 'waiting') {
    navigate(`/sala/${firstRow.code}`);
    return { el: h('main', {}) };
  }

  const offset = clockOffset(serverNow.time, sentAt, serverNow.receivedAt);
  const now = () => Date.now() + offset;
  const me = firstRow.host_id === auth.user.id ? 1 : 2;
  const rival = rivalOf(me);
  const names = Object.fromEntries((await db.usernames([firstRow.host_id, firstRow.guest_id]))
    .map((row) => [row.id === firstRow.host_id ? 1 : 2, row.username]));
  // Se piden todos al entrar: así, abrir una casilla es instantáneo.
  const puzzles = new Map(puzzleRows.map((puzzle) => [puzzle.slot, puzzle]));
  const hintsUsed = new Map(hintRows.map((hint) => [hint.slot, hint.used]));
  const allowAnswer = createThrottle(1000);

  let row = firstRow;
  let board = boardFromRow(row);
  let locks = [];
  let open = null;        // { cell, steal, dialog, sending } enigma abierto
  let resultDialog = null;
  let rivalGoneAt = null; // momento en que se perdió la presencia del rival
  let nextClaimAt = 0;
  let nextFinishAt = 0;
  let destroyed = false;

  // ------------------------------------------------------------- marcado --
  const cells = Array.from(board.owners, (_, idx) => {
    const number = h('span', { class: 'cell-value' });
    const mark = h('span', { class: 'cell-mark' });
    const button = h('button', { type: 'button', class: 'cell', onclick: () => openCell(idx) }, mark, number);
    return { button, number, mark, owner: null };
  });
  const grid = h('div', { class: 'board-grid', role: 'group', 'aria-label': 'Mapa de Villabruma, 5 por 5 casillas' }, cells.map((c) => c.button));
  grid.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -board.size, ArrowDown: board.size }[event.key];
    const at = cells.findIndex((c) => c.button === document.activeElement);
    if (!step || at === -1) return;
    event.preventDefault();
    cells[at + step]?.button.focus();
  });

  const clock = h('span', { class: 'clock', role: 'timer' });
  const status = h('p', { class: 'game-status', 'aria-live': 'polite' });
  const bar = h('div', { class: 'balance', 'aria-hidden': 'true' }, h('i', {}), h('i', {}));
  const side = (player) => {
    const points = h('strong', { class: 'side-points' }, '0');
    const bubble = h('span', { class: 'bubble', 'aria-live': 'polite' });
    const el = h('div', { class: `side p${player}` }, h('span', { class: 'side-name' }, player === me ? `${names[player]} (tú)` : names[player]), points, bubble);
    return { el, points, bubble };
  };
  const sides = { 1: side(1), 2: side(2) };

  const emotes = h('div', { class: 'emotes' }, EMOTES.map((text, i) =>
    h('button', { class: 'btn small', onclick: () => allowEmote() && rpc.sendEmote(gameId, i).catch(() => {}) }, text)));
  const allowEmote = createThrottle(1500);

  const leaveButton = h('button', { class: 'btn danger small', onclick: async () => {
    if (row.status !== 'playing') navigate('/');
    else if (await confirmDialog('¿Abandonar el duelo?', 'Tu rival ganará la partida y no sumarás puntos.', 'Abandonar')) {
      rpc.leaveGame(gameId).then(sync).catch((error) => toast(errorMessage(error), 'bad'));
    }
  } }, 'Abandonar');

  // ------------------------------------------------------------- pintado --
  function paint() {
    const time = now();
    const playing = row.status === 'playing';
    const options = new Set(playing ? attackableCells(board, me, locks, time) : []);
    cells.forEach((cell, idx) => {
      const owner = board.owners[idx];
      const block = board.merged[idx];
      const wait = secondsLeft(locks[idx] ?? 0, time);
      const locked = playing && owner !== me && wait > 0;
      const corner = block ? ['tl', 'tr', 'bl', 'br'][blockCells(block - 1, board.size).indexOf(idx)] : '';
      cell.button.className = ['cell', owner ? `p${owner}` : 'free', corner && `merged ${corner}`,
        options.has(idx) && 'open', locked && 'locked'].filter(Boolean).join(' ');
      cell.number.textContent = locked ? `${wait}s` : board.vals[idx] || '⌂';
      if (cell.owner !== owner) {
        cell.mark.replaceChildren(...(owner ? [art(seal(PLAYER_COLORS[owner], ''), 'cell-seal')] : []));
        cell.owner = owner;
      }
      const who = owner === FREE ? 'libre' : owner === me ? 'tuya' : `de ${names[owner]}`;
      cell.button.setAttribute('aria-label', `Fila ${Math.floor(idx / board.size) + 1}, columna ${(idx % board.size) + 1}: ${who}, valor ${board.vals[idx]}` +
        `${block ? ', fusionada' : ''}${locked ? `, bloqueada ${wait} segundos` : options.has(idx) ? ', disponible' : ''}`);
    });
    const score = { 1: scoreOf(board, 1).points, 2: scoreOf(board, 2).points };
    for (const player of [1, 2]) {
      sides[player].points.textContent = score[player];
      bar.children[player - 1].style.flexGrow = score[player] + 10;
    }
  }

  function animate(idx, name) {
    const { button } = cells[idx];
    button.classList.remove(name);
    void button.offsetWidth; // reinicia la animación
    button.classList.add(name);
    setTimeout(() => button.classList.remove(name), 900);
  }

  function tick() {
    const time = now();
    const left = remainingMs(Date.parse(row.ends_at), time);
    clock.textContent = row.status === 'playing' ? formatClock(left) : '0:00';
    clock.classList.toggle('hurry', row.status === 'playing' && left < 30_000);
    if (row.status !== 'playing') return;
    paint();
    if (left === 0 && time > nextFinishAt) {
      nextFinishAt = time + 2000;
      rpc.finishIfExpired(gameId).then(sync).catch(() => {});
    }
    if (rivalGoneAt === null) return;
    const grace = secondsLeft(rivalGoneAt + GRACE_MS, time);
    status.textContent = grace > 0
      ? `El rival se ha desconectado. Si no vuelve en ${grace} s, ganas la partida.`
      : 'El rival no ha vuelto…';
    if (grace === 0 && time > nextClaimAt) {
      nextClaimAt = time + 4000; // el servidor comprueba los latidos por su cuenta
      rpc.claimAbandonment(gameId).then((ended) => ended && sync()).catch(() => {});
    }
  }

  // ------------------------------------------------------ sincronización --
  function setBoard(next) {
    const changes = diffBoards(board, next);
    board = next;
    paint();
    for (const { idx, merged } of changes) animate(idx, merged ? 'pop-merge' : 'pop');
    if (changes.length) play(changes.some((c) => c.merged) ? 'merge' : 'pen');
    const lost = open && !open.sending && changes.find((c) => c.idx === open.cell);
    if (lost) {
      closePuzzle();
      if (lost.owner !== me) toast(open?.steal ? MOVE_REASONS.fused : MOVE_REASONS.taken, 'bad');
    }
  }

  function onDiff(diff) {
    const result = applyDiff(board, diff);
    if (result.status === 'applied') setBoard(result.board);
    else if (result.status === 'gap') sync();
  }

  let syncing = null;
  /** Estado completo del servidor. Las llamadas simultáneas comparten petición. */
  function sync() {
    syncing ??= db.game(gameId).then((fresh) => {
      if (destroyed || !fresh) return;
      row = fresh;
      const next = boardFromRow(fresh);
      locks = me === 1 ? [...fresh.locks_host] : [...fresh.locks_guest];
      if (next.version >= board.version) setBoard(next);
      if (row.status === 'playing') leaveButton.textContent = 'Abandonar';
      else finish();
    }).finally(() => { syncing = null; });
    return syncing;
  }

  function finish() {
    if (resultDialog) return;
    rivalGoneAt = null;
    closePuzzle();
    paint();
    tick();
    status.textContent = 'La partida ha terminado.';
    leaveButton.textContent = 'Salir';
    emotes.hidden = true;
    const abandonedBy = row.status === 'abandoned' ? rivalOf(row.winner) : 0;
    const title = row.winner === 0 ? 'Empate' : row.winner === me ? '¡Caso resuelto: has ganado!' : `Ha ganado ${names[rival]}`;
    const text = abandonedBy === rival ? 'Tu rival ha abandonado el duelo.'
      : abandonedBy === me ? 'Has abandonado el duelo.' : `${row.score_host} – ${row.score_guest}`;
    play(row.winner === me ? 'success' : 'alert');
    refreshProfile().catch(() => {});
    resultDialog = dialog([
      art(seal(row.winner === 0 ? '#b08d3c' : PLAYER_COLORS[row.winner], row.winner === 0 ? '=' : '★'), 'stamp-seal big'),
      h('h2', {}, title), h('p', { class: 'final-score' }, text),
      h('p', {}, `+${duelPoints(me, row.winner, abandonedBy)} puntos de detective`),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => navigate('/') }, 'Volver al inicio'),
        h('button', { class: 'btn', onclick: () => resultDialog.close() }, 'Ver el mapa')),
    ], { className: 'paper center' });
  }

  // ------------------------------------------------------------- enigmas --
  function closePuzzle() {
    open?.dialog?.close();
  }

  async function openCell(idx) {
    if (row.status !== 'playing' || open) return;
    const check = checkAttack(board, me, idx, { lockedUntil: locks[idx], now: now() });
    if (!check.ok) {
      toast(MOVE_REASONS[check.reason]);
      return;
    }
    const current = { cell: idx, steal: check.steal, dialog: null, sending: false };
    open = current;
    try {
      const extra = check.steal ? await db.pendingSteal(gameId, me, idx) : null;
      if (open !== current || destroyed) return;
      await loadExtra(extra);
      if (open !== current || destroyed) return;
      showPuzzle(current, extra ?? board.puzzleIds[idx], extra !== null);
    } catch (error) {
      open = null;
      toast(errorMessage(error), 'bad');
    }
  }

  /** Los enigmas extra se generan durante el robo: no estaban en la carga inicial. */
  async function loadExtra(slot) {
    if (slot === null || puzzles.has(slot)) return;
    for (const puzzle of await db.gamePuzzles(gameId, slot)) puzzles.set(slot, puzzle);
  }

  function showPuzzle(current, puzzleId, isExtra) {
    const puzzle = puzzles.get(puzzleId);
    const close = h('button', { class: 'btn small close', onclick: () => current.dialog.close() }, 'Volver al mapa');
    const panel = createPuzzlePanel({
      puzzle,
      sketchKey: `${gameId}-${puzzleId}`,
      label: isExtra ? 'Enigma extra' : 'Enigma del duelo',
      getHint: (n) => rpc.useDuelHint(gameId, puzzleId, n),
      value: `Vale ${board.vals[current.cell]}`,
      hintsUsed: hintsUsed.get(puzzleId) ?? 0,
      onHintBought: (n) => hintsUsed.set(puzzleId, n),
      notice: !current.steal ? '' : isExtra ? 'Robo, segundo paso: resuelve este enigma extra y la casilla será tuya.'
        : 'Robo, primer paso: resuelve el enigma de la casilla. Después habrá otro más.',
      onSubmit: (answer) => submit(current, answer),
    });
    const previous = current.dialog;
    current.dialog = dialog([close, panel], {
      className: 'puzzle-dialog',
      onClose() {
        // Al pasar al enigma extra se sustituye el diálogo: solo el último libera "open".
        if (open === current && current.dialog === shown) open = null;
      },
    });
    const shown = current.dialog;
    previous?.close();
  }

  async function submit(current, answer) {
    if (!allowAnswer()) return null;
    current.sending = true;
    let result;
    try {
      result = await rpc.submitAnswer(gameId, current.cell, answer, current.steal);
    } finally {
      current.sending = false;
    }
    const back = h('button', { class: 'btn primary', onclick: () => current.dialog.close() }, 'Volver al mapa');

    if (result.lock_until) {
      locks[current.cell] = result.lock_until;
      paint();
      toast('Respuesta incorrecta: casilla bloqueada 15 segundos.', 'bad');
      play('fail');
      current.dialog.close();
      return null;
    }
    if (result.diff) {
      const merged = result.diff.b !== null;
      current.sending = true; // el cambio es nuestro: que setBoard no cierre la explicación
      onDiff(result.diff);
      return {
        kind: 'success',
        title: merged ? `¡Fusión! Tu bloque 2×2 vale el doble y nadie puede robarlo` : `Casilla conquistada: +${result.diff.val}`,
        text: result.explanation,
        actions: [back],
      };
    }
    if (result.extra_puzzle_id) {
      await loadExtra(result.extra_puzzle_id);
      const next = h('button', { class: 'btn primary', onclick: () => showPuzzle(current, result.extra_puzzle_id, true) }, 'Resolver el enigma extra');
      return { kind: 'success', title: 'Primer cerrojo abierto', text: result.explanation, actions: [next] };
    }
    if (result.reason === 'finished') {
      await sync();
      return null;
    }
    sync().catch(() => {});
    return { kind: 'info', title: MOVE_REASONS[result.reason], text: result.explanation, actions: [back] };
  }

  // --------------------------------------------------------- tiempo real --
  const channel = realtime.subscribe(`game:${gameId}`, {
    isPrivate: true,
    presenceKey: String(me),
    onBroadcast(event, payload) {
      if (event === 'cell') onDiff(payload);
      else if (event === 'state') sync().catch(() => {});
      else if (event === 'lock' && payload.player === me) locks[payload.idx] = payload.until;
      else if (event === 'chat_emote') {
        const { bubble } = sides[payload.player];
        bubble.textContent = EMOTES[payload.emote];
        bubble.classList.add('show');
        clearTimeout(bubble.timer);
        bubble.timer = setTimeout(() => bubble.classList.remove('show'), 3000);
      }
    },
    onPresence(keys) {
      if (row.status !== 'playing') return;
      if (keys.includes(String(rival))) {
        if (rivalGoneAt !== null) status.textContent = HELP;
        rivalGoneAt = null;
      } else {
        rivalGoneAt ??= now();
      }
    },
    onStatus(state) {
      if (state === 'joined') {
        if (row.status === 'playing') status.textContent = HELP;
        sync().catch(() => {});
      } else if (state === 'lost') {
        rivalGoneAt = null; // sin conexión propia no se sabe nada del rival
        status.textContent = 'Conexión perdida. Reconectando…';
      }
    },
  });
  const ping = () => row.status === 'playing' && rpc.ping(gameId).catch(() => {});
  ping();
  const timers = [setInterval(tick, 250), setInterval(ping, PING_MS)];
  locks = me === 1 ? [...row.locks_host] : [...row.locks_guest];
  paint();
  tick();
  if (row.status !== 'playing') setTimeout(() => !destroyed && finish());

  return page([
    h('div', { class: 'scoreboard' }, sides[1].el,
      h('div', { class: 'clock-box' }, art(icons.watch, 'icon'), clock), sides[2].el),
    bar, status,
    h('div', { class: 'board' }, art(villageMap, 'board-map'), grid),
    h('details', { class: 'rules' }, h('summary', {}, 'Cómo se juega'),
      h('ul', {},
        h('li', {}, 'Abre una casilla que toque tu territorio y resuelve su enigma para conquistarla.'),
        h('li', {}, 'Si fallas, esa casilla queda bloqueada para ti 15 segundos.'),
        h('li', {}, 'Cuatro casillas tuyas en cuadrado se fusionan: valen el doble y no se pueden robar.'),
        h('li', {}, 'Para robar una casilla rival hay que resolver dos enigmas seguidos.'))),
    emotes,
    h('div', { class: 'row center' }, leaveButton),
  ], {
    className: 'game',
    destroy() {
      destroyed = true;
      channel.leave();
      timers.forEach(clearInterval);
      closePuzzle();
      resultDialog?.close();
    },
  });
}
