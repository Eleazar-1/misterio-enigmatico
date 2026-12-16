/** Sala de espera (#/sala/CODIGO). Abrir el enlace ya une a la sala: join_game es idempotente. */
import { auth, db, loadPuzzles, realtime, refreshProfile, rpc } from '../../services.js';
import { inviteUrl, normalizeRoomCode } from '../../logic/roomCode.js';
import { navigate } from '../../router.js';
import { PLAYER_COLORS, seal } from '../assets/art.js';
import { action, page, toast } from '../components/common.js';
import { art, h } from '../dom.js';
import { play } from '../sound.js';

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    prompt('Copia este texto:', text); // navegadores sin permiso de portapapeles
  }
}

export async function roomView({ codigo }) {
  const code = normalizeRoomCode(codigo);
  const gameId = await rpc.joinGame(code);
  let game = await db.game(gameId);
  if (game.status !== 'waiting') {
    navigate(`/partida/${gameId}`);
    return { el: h('main', {}) };
  }
  refreshProfile();
  loadPuzzles(); // para que la partida empiece sin esperas

  const me = game.host_id === auth.user.id ? 1 : 2;
  const link = inviteUrl(location.origin, code);
  const names = new Map();
  let online = new Set();
  let leaving = false; // ya se ha salido o la partida ha empezado: no hay que avisar al servidor

  const seats = h('div', { class: 'seats' });
  const controls = h('div', { class: 'row' });

  async function reload() {
    const fresh = await db.game(gameId);
    if (!fresh) {
      leaving = true;
      toast('El anfitrión ha cerrado la sala.');
      navigate('/');
      return;
    }
    if (me === 2 && fresh.guest_id !== auth.user.id) {
      leaving = true;
      navigate('/');
      return;
    }
    if (fresh.status !== 'waiting') {
      leaving = true;
      navigate(`/partida/${gameId}`);
      return;
    }
    if (!game.guest_id && fresh.guest_id) play('alert');
    game = fresh;
    await paint();
  }

  async function paint() {
    const missing = [game.host_id, game.guest_id].filter((id) => id && !names.has(id));
    if (missing.length) for (const row of await db.usernames(missing)) names.set(row.id, row.username);

    const seat = (player, id, ready) => h('div', { class: `seat p${player} ${id ? '' : 'vacant'}` },
      art(seal(PLAYER_COLORS[player], id ? names.get(id)?.[0]?.toUpperCase().replace(/[<&]/g, '') ?? '?' : '?'), 'seat-seal'),
      h('strong', {}, id ? names.get(id) ?? 'Detective' : 'Esperando rival…'),
      h('span', { class: 'eyebrow' }, player === 1 ? 'Anfitrión' : 'Invitado'),
      id && h('span', { class: `ready ${ready ? 'yes' : ''}` },
        !online.has(String(player)) ? 'Desconectado' : ready ? 'Listo' : 'Preparándose'));
    seats.replaceChildren(seat(1, game.host_id, game.host_ready), h('span', { class: 'versus' }, 'contra'), seat(2, game.guest_id, game.guest_ready));

    const ready = me === 1 ? game.host_ready : game.guest_ready;
    const bothReady = game.host_ready && game.guest_ready;
    controls.replaceChildren(
      h('button', { class: `btn ${ready ? '' : 'primary'}`, 'aria-pressed': String(ready), onclick: action(async () => { await rpc.setReady(gameId, !ready); await reload(); }) },
        ready ? 'Ya no estoy listo' : 'Estoy listo'),
      ...(me === 1 ? [h('button', { class: 'btn primary', disabled: !bothReady, onclick: action(async () => { await rpc.startGame(gameId); await reload(); }) }, 'Empezar')] : []),
      h('a', { class: 'btn danger', href: '#/' }, 'Salir'));
    hint.textContent = !game.guest_id ? 'Pasa el código o la invitación a tu rival.'
      : bothReady ? (me === 1 ? '¡Todo listo! Pulsa «Empezar».' : 'Esperando a que el anfitrión empiece…')
        : 'Cuando los dos estéis listos, el anfitrión podrá empezar.';
  }
  const hint = h('p', { 'aria-live': 'polite' });

  await paint();
  const channel = realtime.subscribe(`game:${gameId}`, {
    isPrivate: true,
    presenceKey: String(me),
    onBroadcast: (event, payload) => {
      if (event !== 'state') return;
      if (payload.status === 'closed') {
        leaving = true;
        toast('La sala se ha cerrado.');
        navigate('/');
      } else {
        reload().catch(() => {});
      }
    },
    onPresence: (keys) => {
      online = new Set(keys);
      paint().catch(() => {});
    },
    onStatus: (status) => status === 'joined' && reload().catch(() => {}),
  });
  const ping = () => rpc.ping(gameId).catch(() => {});
  ping();
  const heartbeat = setInterval(ping, 15_000);

  return page(h('section', { class: 'paper framed center stack' },
    h('p', { class: 'eyebrow' }, game.is_public ? 'Sala pública' : 'Sala privada'),
    h('h1', {}, 'Sala de espera'),
    h('p', { class: 'room-code', 'aria-label': `Código ${[...code].join(' ')}` }, code),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => copy(code, 'Código copiado') }, 'Copiar código'),
      h('button', { class: 'btn', onclick: () => copy(link, 'Invitación copiada') }, 'Copiar invitación'),
      navigator.share && h('button', { class: 'btn', onclick: () => navigator.share({ title: 'Misterio Enigmático', text: `Te reto a un Duelo de Ingenio. Código: ${code}`, url: link }).catch(() => {}) }, 'Compartir')),
    seats, hint, controls), {
    className: 'narrow',
    destroy() {
      channel.leave();
      clearInterval(heartbeat);
      if (!leaving && auth.user) rpc.leaveGame(gameId).catch(() => {});
    },
  });
}
