/** Piezas pequeñas compartidas: cabecera, avisos, diálogos, velas y retratos. */
import { auth, store } from '../../services.js';
import { art, h } from '../dom.js';
import { CHARACTERS, icons } from '../assets/art.js';
import { errorMessage } from '../messages.js';
import { musicButton } from '../music.js';

/**
 * Aviso breve (región aria-live en index.html). Es un popover que se vuelve a abrir con
 * cada aviso para quedar por encima de los <dialog> modales.
 */
export function toast(text, kind = '') {
  const box = document.getElementById('toasts');
  for (const old of box.children) if (old.textContent === text) old.remove();
  const el = h('div', { class: `toast ${kind}` }, text);
  box.append(el);
  box.hidePopover?.();
  box.showPopover?.();
  setTimeout(() => el.remove(), 4500);
}

/** Envuelve una acción asíncrona de un botón: lo desactiva mientras dura y muestra los errores. */
export const action = (fn) => async (event) => {
  event.preventDefault();
  const button = event.submitter ?? event.currentTarget;
  if (button.disabled) return;
  button.disabled = true;
  try {
    await fn(event);
  } catch (error) {
    toast(errorMessage(error), 'bad');
  } finally {
    button.disabled = false;
  }
};

export const candles = (n) => h('span', { class: 'candles', title: 'Velas para comprar pistas' },
  art(icons.candle, 'icon'), h('span', { class: 'sr' }, 'Velas: '), String(n));

/** Cabecera con el estado del jugador; `onDestroy` la desconecta del store. */
export function header() {
  const stats = h('div', { class: 'top-stats' });
  const stop = store.subscribe(({ profile }) => stats.replaceChildren(...(profile ? [
    candles(profile.candles),
    h('span', { class: 'points', title: 'Puntos de detective' }, art(icons.seal, 'icon'), `${profile.points} pts`),
    h('a', { class: 'who', href: '#/perfil' }, profile.username),
  ] : [])));
  const el = h('header', { class: 'top' },
    h('a', { class: 'brand', href: '#/' }, art(icons.lens, 'icon'), 'Misterio Enigmático'),
    h('div', { class: 'top-right' }, auth.user && stats, musicButton()));
  return { el, destroy: stop };
}

/** Página con cabecera. `destroy` encadena la limpieza de la vista y la de la cabecera. */
export function page(children, { className = '', destroy } = {}) {
  const top = header();
  return {
    el: h('div', { class: 'screen' }, top.el, h('main', { class: `page ${className}` }, children)),
    destroy() {
      top.destroy();
      destroy?.();
    },
  };
}

export const portrait = (id, className = 'portrait') => art(CHARACTERS[id].svg, className, CHARACTERS[id].name);

/** Diálogo modal nativo (gestiona foco y Escape). Devuelve el <dialog> ya abierto. */
export function dialog(children, { className = '', onClose, dismissable = true } = {}) {
  const el = h('dialog', { class: `dialog ${className}` }, children);
  if (!dismissable) el.addEventListener('cancel', (event) => event.preventDefault());
  el.addEventListener('close', () => {
    el.remove();
    onClose?.();
  });
  document.body.append(el);
  el.showModal();
  return el;
}

export const confirmDialog = (title, text, yes) => new Promise((resolve) => {
  let answer = false;
  const el = dialog([
    h('h2', {}, title),
    h('p', {}, text),
    h('div', { class: 'row' },
      h('button', { class: 'btn danger', onclick: () => { answer = true; el.close(); } }, yes),
      h('button', { class: 'btn', onclick: () => el.close() }, 'Cancelar')),
  ], { className: 'paper', onClose: () => resolve(answer) });
});

export function rankingTable(rows, myId) {
  return h('table', { class: 'ranking' },
    h('thead', {}, h('tr', {}, h('th', {}, 'N.º'), h('th', {}, 'Detective'), h('th', {}, 'Enigmas'), h('th', {}, 'Puntos'))),
    h('tbody', {}, rows.map((row) => h('tr', { class: row.id === myId ? 'me' : '' },
      h('td', {}, String(row.position)), h('td', {}, row.username),
      h('td', {}, String(row.solved_count)), h('td', {}, String(row.points))))));
}
