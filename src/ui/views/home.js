/** Página principal: modos de juego, ranking y salas en espera en tiempo real. */
import { auth, db, realtime, refreshProfile, rpc } from '../../services.js';
import { clampMinutes, DEFAULT_MINUTES, MAX_MINUTES, MIN_MINUTES } from '../../logic/rules.js';
import { isValidRoomCode, normalizeRoomCode } from '../../logic/roomCode.js';
import { navigate } from '../../router.js';
import { CHARACTERS } from '../assets/art.js';
import { action, page, rankingTable, toast } from '../components/common.js';
import { art, h } from '../dom.js';

const POLL_MS = 20_000;

/** Duración del duelo: se escribe o se cambia con los botones − y +. */
function minutesField() {
  const input = h('input', {
    id: 'minutes', type: 'number', inputmode: 'numeric', min: String(MIN_MINUTES), max: String(MAX_MINUTES), step: '1',
    value: String(DEFAULT_MINUTES), onchange: () => set(input.value), onfocus: () => input.select(),
  });
  const button = (label, text, delta) => h('button', {
    type: 'button', class: 'btn', 'aria-label': label, onclick: () => set(clampMinutes(input.value) + delta),
  }, text);
  const less = button('Un minuto menos', '−', -1);
  const more = button('Un minuto más', '+', 1);

  function set(value) {
    const minutes = clampMinutes(value);
    input.value = String(minutes);
    less.disabled = minutes === MIN_MINUTES;
    more.disabled = minutes === MAX_MINUTES;
    return minutes;
  }

  return {
    el: h('div', { class: 'minutes' },
      h('label', { for: 'minutes' }, 'Duración (minutos)'),
      h('div', { class: 'stepper' }, less, input, more)),
    read: () => set(input.value),
  };
}

export async function homeView() {
  const me = auth.user.id;
  const rankingBox = h('div', {});
  const waitingBox = h('div', { 'aria-live': 'polite' });
  const resume = h('div', {});

  const join = async (code) => {
    await rpc.joinGame(code);
    navigate(`/sala/${code}`);
  };

  function paintWaiting(games) {
    const others = games.filter((game) => game.host_name !== myName);
    waitingBox.replaceChildren(others.length === 0
      ? h('p', { class: 'empty' }, 'Nadie espera ahora mismo. Crea una sala y serás el primero.')
      : h('ul', { class: 'waiting' }, others.map((game) => h('li', {},
        h('span', {}, h('strong', {}, game.host_name), ` busca rival · ${game.minutes} min`),
        h('button', { class: 'btn small', onclick: action(() => join(game.code).catch((error) => { loadWaiting(); throw error; })) }, 'Unirse')))));
  }
  const loadWaiting = () => db.waitingGames().then(paintWaiting).catch(() => {});

  // Con muchos cambios seguidos (toda la clase creando salas) se agrupan las recargas.
  let pending = null;
  const scheduleWaiting = () => {
    pending ??= setTimeout(() => { pending = null; loadWaiting(); }, 400 + Math.random() * 600);
  };

  const [ranking, mine, waiting, active, profile] = await Promise.all([
    db.ranking(), db.rankingOf(me), db.waitingGames(), db.activeGame(me), refreshProfile(),
  ]);
  const myName = profile?.username;
  paintWaiting(waiting);
  rankingBox.append(ranking.length ? rankingTable(ranking, me) : h('p', { class: 'empty' }, 'Todavía no hay detectives.'));
  if (mine && !ranking.some((row) => row.id === me)) {
    rankingBox.append(h('p', { class: 'my-position' }, `Tu posición: ${mine.position}.ª con ${mine.points} puntos`));
  }
  if (active && Date.parse(active.ends_at) > Date.now()) {
    resume.append(h('a', { class: 'banner', href: `#/partida/${active.id}` }, 'Tienes un duelo en marcha. Volver a la partida →'));
  }

  const channel = realtime.subscribe('lobby', {
    postgresChanges: [
      { event: 'INSERT', schema: 'public', table: 'games', filter: 'status=eq.waiting' },
      { event: 'UPDATE', schema: 'public', table: 'games', filter: 'status=eq.waiting' },
      { event: 'DELETE', schema: 'public', table: 'games' },
    ],
    onPostgresChange: scheduleWaiting,
    onStatus: (status) => status === 'joined' && scheduleWaiting(),
  });
  const poll = setInterval(loadWaiting, POLL_MS); // retira las salas cuyo anfitrión se fue

  const minutes = minutesField();
  const create = (isPublic) => action(async () => {
    const { code } = await rpc.createGame(isPublic, minutes.read());
    navigate(`/sala/${code}`);
  });
  const codeForm = h('form', { class: 'code-form' },
    h('label', { class: 'sr', for: 'code' }, 'Código de sala'),
    h('input', { id: 'code', name: 'code', placeholder: 'CÓDIGO', maxlength: 8, autocomplete: 'off', autocapitalize: 'characters', required: true }),
    h('button', { class: 'btn' }, 'Unirse'));
  codeForm.addEventListener('submit', action(async () => {
    const code = normalizeRoomCode(new FormData(codeForm).get('code'));
    if (!isValidRoomCode(code)) toast('El código tiene 6 letras y números.', 'bad');
    else await join(code);
  }));

  return page([
    resume,
    h('div', { class: 'modes' },
      h('section', { class: 'poster solo' },
        art(CHARACTERS.elvira.svg, 'poster-art'),
        h('p', { class: 'eyebrow' }, '1 jugador'),
        h('h2', {}, 'El Cuaderno de Casos'),
        h('p', {}, 'Cincuenta enigmas de los vecinos de Villabruma, en cinco capítulos. A tu ritmo.'),
        h('a', { class: 'btn primary', href: '#/solo' }, 'Abrir el cuaderno')),
      h('section', { class: 'poster duel' },
        art(CHARACTERS.bruno.svg, 'poster-art'),
        h('p', { class: 'eyebrow' }, '2 jugadores'),
        h('h2', {}, 'Duelo de Ingenio'),
        h('p', {}, 'Conquista el mapa casilla a casilla, resolviendo antes que tu rival.'),
        minutes.el,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: create(true) }, 'Sala pública'),
          h('button', { class: 'btn', onclick: create(false) }, 'Sala privada')),
        codeForm)),
    h('div', { class: 'panels' },
      h('section', { class: 'paper' }, h('h2', {}, 'Partidas en espera'), waitingBox),
      h('section', { class: 'paper' }, h('h2', {}, 'Ranking'), rankingBox, h('p', { class: 'foot' }, h('a', { href: '#/ranking' }, 'Ver el ranking completo')))),
  ], {
    destroy() {
      channel.leave();
      clearInterval(poll);
      clearTimeout(pending);
    },
  });
}
