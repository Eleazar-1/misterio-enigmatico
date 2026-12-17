/**
 * Pantalla de enigma, común a los dos modos: pergamino con el enunciado arriba y zona
 * interactiva abajo, con Pistas, Borrar y Enviar.
 *
 * @param {object} o
 * @param {object} o.puzzle
 * @param {string} o.sketchKey       identifica el dibujo hecho encima del enigma
 * @param {string} o.label           antetítulo ("Enigma 012")
 * @param {(n: number) => Promise<string>} o.getHint  compra o relee la pista n
 * @param {string} o.value           texto del valor ("40 puntos")
 * @param {number} o.hintsUsed       pistas ya compradas
 * @param {(answer: string) => Promise<{kind: 'success'|'fail'|'info', title, text?, actions?}|null>} o.onSubmit
 *        devuelve lo que hay que mostrar; tras 'success' e 'info' el enigma queda cerrado
 */
import { HINT_COSTS, nextHintCost } from '../../logic/hints.js';
import { normalizeAnswer } from '../../logic/answers.js';
import { shuffled } from '../../logic/puzzles/random.js';
import { refreshProfile, store } from '../../services.js';
import { CHARACTERS, icons, seal } from '../assets/art.js';
import { art, h } from '../dom.js';
import { play } from '../sound.js';
import { figureFor } from '../puzzles/figures.js';
import { mountInteractive } from '../puzzles/interactive.js';
import { action, candles, portrait, toast } from './common.js';
import { createSketch } from './sketch.js';

/** Zona de respuesta según el tipo: { el, answer(), reset(), invalid } */
function answerZone(puzzle) {
  if (puzzle.type === 'interactive') {
    const el = h('div', { class: `mini mini-${puzzle.kind}` });
    return { el, ...mountInteractive(puzzle.kind, el), invalid: 'Todavía no está resuelto: sigue intentándolo.' };
  }
  if (puzzle.type === 'choice') {
    // Se barajan para que la posición no dé pistas; se envía el texto, no el número.
    const inputs = shuffled(puzzle.options).map((option) => h('input', { type: 'radio', name: 'option', value: option }));
    const el = h('fieldset', { class: 'options' },
      h('legend', { class: 'sr' }, 'Elige una respuesta'),
      inputs.map((input) => h('label', {}, input, h('span', {}, input.value))));
    return {
      el,
      answer: () => inputs.find((input) => input.checked)?.value ?? null,
      reset: () => inputs.forEach((input) => { input.checked = false; }),
      invalid: 'Elige una de las respuestas.',
    };
  }
  const isNumber = puzzle.type === 'number';
  const input = h('input', {
    type: 'text', inputmode: isNumber ? 'decimal' : 'text', autocomplete: 'off', maxlength: 60,
    'aria-label': 'Tu respuesta', placeholder: isNumber ? 'Escribe un número' : 'Escribe tu respuesta',
  });
  return {
    el: h('div', { class: 'answer-line' }, input),
    answer: () => (normalizeAnswer(puzzle.type, input.value) === '' ? null : input.value),
    reset: () => { input.value = ''; input.focus(); },
    invalid: isNumber ? 'La respuesta tiene que ser un número.' : 'Escribe una respuesta.',
  };
}

export function createPuzzlePanel({
  puzzle, sketchKey, label, value, getHint, hintsUsed = 0, notice = '', onSubmit, onHintBought = () => {},
}) {
  const zone = answerZone(puzzle);
  let used = hintsUsed;

  // ---- pistas ----
  const hintList = h('ol', { class: 'hint-list' });
  const hintButton = h('button', { type: 'button', class: 'btn' });
  const purse = h('span', {});
  const hintBox = h('details', { class: 'hints' },
    h('summary', {}, art(icons.candle, 'icon'), 'Pistas'), hintList, h('div', { class: 'row' }, hintButton, purse));
  const paintHints = () => {
    const cost = nextHintCost(used);
    hintButton.hidden = cost === null;
    hintButton.textContent = `Pista ${used + 1} (${cost} ${cost === 1 ? 'vela' : 'velas'})`;
    purse.replaceChildren(candles(store.get().profile?.candles ?? 0));
  };
  const addHint = (text) => hintList.append(h('li', {}, text));
  hintButton.addEventListener('click', action(async () => {
    addHint(await getHint(used + 1));
    used += 1;
    onHintBought(used);
    await refreshProfile();
    paintHints();
  }));
  paintHints();
  // Releer las pistas ya compradas es gratis; se piden al desplegar.
  hintBox.addEventListener('toggle', async () => {
    if (!hintBox.open || hintList.children.length > 0 || used === 0) return;
    const bought = await Promise.all(HINT_COSTS.slice(0, used).map((_, i) => getHint(i + 1))).catch(() => []);
    if (hintList.children.length === 0) bought.forEach(addHint);
  });

  // ---- envío ----
  const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
  const send = h('button', { type: 'submit', class: 'btn primary' }, 'Enviar');
  const form = h('form', { class: 'puzzle-form', novalidate: true }, zone.el,
    h('div', { class: 'row puzzle-actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => { zone.reset(); feedback.replaceChildren(); } },
        puzzle.type === 'interactive' ? 'Reiniciar' : 'Borrar'),
      send));

  form.addEventListener('submit', action(async () => {
    const answer = zone.answer();
    if (answer === null) {
      toast(zone.invalid);
      return;
    }
    const result = await onSubmit(answer, used);
    if (!result) return;
    play(result.kind === 'success' ? 'success' : 'fail');
    const stamp = { success: ['#2f4a3a', '¡RESUELTO!'], fail: ['#7b2d26', 'FALLO'] }[result.kind];
    feedback.replaceChildren(h('div', { class: `result ${result.kind}` },
      stamp && h('div', { class: 'stamp' }, art(seal(stamp[0], result.kind === 'success' ? '✓' : '✗'), 'stamp-seal'), h('strong', {}, stamp[1])),
      h('div', {}, h('h3', {}, result.title), result.text && h('p', {}, result.text),
        result.actions && h('div', { class: 'row' }, result.actions))));
    if (result.kind !== 'fail') {
      form.hidden = true;
      hintBox.hidden = true;
      sketch.close();
    }
    feedback.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }));

  const figure = figureFor(puzzle.config);
  const asker = puzzle.config.asker;
  const sheet = h('div', { class: 'sheet' },
    h('section', { class: 'paper scroll' },
      h('header', { class: 'puzzle-head' },
        h('div', {}, h('p', { class: 'eyebrow' }, label), h('h2', {}, puzzle.title)),
        h('span', { class: 'value-tag' }, value)),
      notice && h('p', { class: 'notice' }, notice),
      h('div', { class: 'statement' },
        h('figure', { class: 'asker' }, portrait(asker), h('figcaption', {}, CHARACTERS[asker].name)),
        h('p', {}, puzzle.statement)),
      figure && art(figure, `figure figure-${puzzle.config.figure}`, 'Dibujo del enigma')),
    h('section', { class: 'paper desk' }, form, feedback, hintBox));
  const sketch = createSketch(sketchKey, sheet);
  return h('article', { class: 'puzzle' }, sketch.bar, sheet);
}
