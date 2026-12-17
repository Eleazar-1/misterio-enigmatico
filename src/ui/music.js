/**
 * Música de fondo en bucle, con interruptor propio (independiente de los efectos de sonido).
 *
 * Con `npm run dev` se intenta primero public/musica/local.m4a, un archivo opcional que Git
 * ignora (para usar en tu ordenador música que no se puede publicar). Si no existe, y siempre
 * en la web publicada, suena la pieza original.
 */
import { icons } from './assets/art.js';
import { art, h } from './dom.js';

const KEY = 'misterio-musica';
const SOURCES = [...(import.meta.env.DEV ? ['/musica/local.m4a'] : []), '/musica/villabruma.mp3'];
const VOLUME = 0.35;

let source = 0;
const audio = new Audio();
audio.loop = true;
audio.volume = VOLUME;
audio.preload = 'none';
audio.src = SOURCES[source];
audio.addEventListener('error', () => {
  source += 1;
  if (source >= SOURCES.length) return;
  audio.src = SOURCES[source];
  sync();
});

export const isMusicOn = () => localStorage.getItem(KEY) !== '0';

/** Reproduce o pausa según la preferencia y si la pestaña está a la vista. */
function sync() {
  if (isMusicOn() && !document.hidden) audio.play().catch(() => {}); // sin gesto previo, el navegador lo bloquea
  else audio.pause();
}

export function setMusic(on) {
  localStorage.setItem(KEY, on ? '1' : '0');
  for (const button of document.querySelectorAll('.music-toggle')) paint(button);
  sync();
}

function paint(button) {
  button.setAttribute('aria-pressed', String(isMusicOn()));
  button.title = isMusicOn() ? 'Quitar la música' : 'Poner la música';
}

export function musicButton(className = '') {
  const button = h('button', {
    type: 'button', class: `music-toggle ${className}`, 'aria-label': 'Música', onclick: () => setMusic(!isMusicOn()),
  }, art(icons.music, 'icon'));
  paint(button);
  return button;
}

/** Los navegadores no dejan sonar nada hasta que el usuario toca la página. */
export function startMusic() {
  const events = ['click', 'keydown'];
  const unlock = () => {
    sync();
    for (const name of events) document.removeEventListener(name, unlock);
  };
  for (const name of events) document.addEventListener(name, unlock);
  document.addEventListener('visibilitychange', sync);
}
