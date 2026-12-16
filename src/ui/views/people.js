/** Ranking completo y perfil. */
import { auth, db, loadPuzzles, refreshProfile } from '../../services.js';
import { navigate } from '../../router.js';
import { action, page, rankingTable, toast } from '../components/common.js';
import { h } from '../dom.js';
import { isMusicOn, setMusic } from '../music.js';
import { isMuted, play, setMuted } from '../sound.js';

export async function rankingView() {
  const me = auth.user.id;
  const [rows, mine] = await Promise.all([db.ranking(100), db.rankingOf(me), refreshProfile()]);
  return page(h('section', { class: 'paper framed' },
    h('h1', {}, 'Detectives de Villabruma'),
    mine && h('p', {}, `Estás en la posición ${mine.position} con ${mine.points} puntos.`),
    rankingTable(rows, me)), { className: 'narrow' });
}

export async function profileView() {
  const [profile, progress, puzzles] = await Promise.all([refreshProfile(), db.progress(auth.user.id), loadPuzzles()]);
  const solved = progress.filter((row) => row.solved);
  const firstTry = solved.filter((row) => row.attempts === 1).length;

  const nameForm = h('form', { class: 'stack' },
    h('label', { class: 'field' }, h('span', {}, 'Nombre de detective'),
      h('input', { name: 'username', value: profile.username, minlength: 3, maxlength: 20, required: true })),
    h('button', { class: 'btn' }, 'Cambiar nombre'));
  nameForm.addEventListener('submit', action(async () => {
    const username = new FormData(nameForm).get('username').trim();
    if (username === profile.username) return;
    if (username.length < 3) return toast('El nombre necesita al menos 3 caracteres.', 'bad');
    if (!(await db.isUsernameFree(username))) return toast('Ese nombre ya está cogido.', 'bad');
    await db.rename(profile.id, username);
    Object.assign(profile, await refreshProfile());
    return toast('Nombre cambiado.');
  }));

  const stat = (value, label) => h('div', { class: 'stat' }, h('strong', {}, String(value)), h('span', {}, label));
  return page(h('section', { class: 'paper framed stack' },
    h('h1', {}, 'Tu ficha'),
    h('div', { class: 'stats' }, stat(profile.points, 'puntos'), stat(profile.candles, 'velas'),
      stat(`${solved.length}/${puzzles.size}`, 'enigmas'), stat(firstTry, 'a la primera')),
    nameForm,
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: isMusicOn(), onchange: (event) => setMusic(event.target.checked) }), 'Música'),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !isMuted(), onchange: (event) => { setMuted(!event.target.checked); play('success'); } }), 'Efectos de sonido'),
    h('div', { class: 'row' },
      h('a', { class: 'btn', href: '#/ranking' }, 'Ver ranking'),
      h('button', { class: 'btn danger', onclick: action(async () => { navigate('/'); await auth.signOut(); }) }, 'Cerrar sesión'))),
  { className: 'narrow' });
}
