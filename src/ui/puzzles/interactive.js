/**
 * Los 8 minijuegos. Cada uno recibe `root` y devuelve { answer(), reset() }:
 *   answer()  estado final serializado, o null si todavía no está resuelto
 * Las reglas y la comprobación están en src/logic/puzzles (puras y testeadas).
 */
import { serializeInteractive } from '../../logic/answers.js';
import * as river from '../../logic/puzzles/river.js';
import * as slide from '../../logic/puzzles/slide.js';
import * as guardians from '../../logic/puzzles/guardians.js';
import * as jugs from '../../logic/puzzles/jugs.js';
import * as hanoi from '../../logic/puzzles/hanoi.js';
import * as magic from '../../logic/puzzles/magicSquare.js';
import * as coloring from '../../logic/puzzles/mapColoring.js';
import * as lights from '../../logic/puzzles/lightsOut.js';
import { art, h } from '../dom.js';
import { play } from '../sound.js';
import { mapPiece } from './figures.js';

/**
 * Esqueleto común: guarda estado, movimientos y mensaje, y repinta tras cada cambio.
 * Al repintar conserva el foco del teclado (los botones se identifican con data-key).
 */
function minigame(root, rules, { start, draw }) {
  let state;
  let moves;
  let message;
  const ui = {
    get state() { return state; },
    get moves() { return moves; },
    /** Aplica un estado nuevo; null = movimiento ilegal. */
    go(next, text = '') {
      if (next === null) {
        message = text || 'Ese movimiento no se puede hacer.';
      } else {
        state = next;
        moves += 1;
        message = text;
        play('pen');
      }
      paint();
    },
    /** Repinta sin contar movimiento (cambios de selección). */
    repaint: () => paint(),
    restart(text = '') {
      state = start();
      moves = 0;
      message = text;
      paint();
    },
  };
  function paint() {
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const done = rules.isSolved(state);
    root.replaceChildren(
      draw(ui),
      h('p', { class: `mini-status ${done ? 'done' : ''}`, 'aria-live': 'polite' },
        done ? '¡Parece resuelto! Pulsa «Enviar».' : message || `Movimientos: ${moves}`));
    if (focused) root.querySelector(`[data-key="${focused}"]`)?.focus();
  }
  ui.restart();
  return {
    answer: () => (rules.isSolved(state) ? serializeInteractive(rules.serialize(state), moves) : null),
    reset: () => ui.restart(),
  };
}

const btn = (key, label, onclick, props = {}) =>
  h('button', { type: 'button', 'data-key': key, onclick, ...props, class: `mini-btn ${props.class ?? ''}` }, label);

const RIVER_NAMES = { gato: '🐈 Gato', raton: '🐁 Ratón', queso: '🧀 Queso' };
const RIVER_DANGER = {
  'gato-raton': 'El gato se ha comido al ratón. ¡Vuelta a empezar!',
  'raton-queso': 'El ratón se ha comido el queso. ¡Vuelta a empezar!',
};

const GAMES = {
  river: (root) => {
    let cargo = null;
    return minigame(root, river, {
      start: () => { cargo = null; return river.initial(); },
      draw: (ui) => {
        const side = ui.state[0];
        const bank = (n, name) => h('div', { class: `bank ${side === n ? 'here' : ''}` },
          h('h4', {}, name),
          side === n && h('span', { class: 'bruno-token' }, '🧒 Bruno'),
          Object.keys(RIVER_NAMES).filter((item) => ui.state[river.ITEMS.indexOf(item)] === n).map((item) =>
            btn(item, RIVER_NAMES[item], () => {
              cargo = cargo === item ? null : item;
              ui.repaint();
            }, { disabled: side !== n, 'aria-pressed': String(cargo === item) })));
        const cross = () => {
          const next = river.move(ui.state, cargo);
          cargo = null;
          const danger = river.danger(next);
          if (danger) ui.restart(RIVER_DANGER[danger]);
          else ui.go(next);
        };
        return h('div', {},
          h('div', { class: 'river' }, bank(0, 'Orilla del pueblo'), h('div', { class: 'water', 'aria-hidden': 'true' }, side === 0 ? '⛵ →' : '← ⛵'), bank(1, 'Otra orilla')),
          btn('cross', cargo ? `Cruzar con ${RIVER_NAMES[cargo]}` : 'Cruzar a solas', cross, { class: 'wide' }));
      },
    });
  },

  slide: (root) => minigame(root, slide, {
    start: () => slide.shuffle(),
    draw: (ui) => h('div', { class: 'slide' }, ui.state.map((piece, pos) =>
      piece === 0
        ? h('span', { class: 'slide-gap' })
        : h('button', {
          type: 'button', 'data-key': `p${piece}`, class: 'slide-piece', 'aria-label': `Pieza ${piece}`,
          onclick: () => ui.go(slide.move(ui.state, pos)),
        }, art(mapPiece(piece)), h('span', { class: 'slide-number' }, String(piece))))),
  }),

  guardians: (root) => minigame(root, guardians, {
    start: guardians.initial,
    draw: (ui) => {
      const bad = guardians.conflicts(ui.state);
      return h('div', { class: 'grid4' }, ui.state.flatMap((placed, row) => [1, 2, 3, 4].map((col) => {
        const here = placed === col;
        return btn(`${row}${col}`, here ? '💂' : '', () => ui.go(guardians.toggle(ui.state, row, col)), {
          class: `square ${(row + col) % 2 ? 'dark' : ''} ${here && bad.includes(row) ? 'bad' : ''}`,
          'aria-label': `Fila ${row + 1}, columna ${col}${here ? ', guardián' : ''}`,
        });
      })));
    },
  }),

  jugs: (root) => minigame(root, jugs, {
    start: jugs.initial,
    draw: (ui) => h('div', { class: 'jugs' }, jugs.CAPACITY.map((capacity, j) => h('div', { class: 'jug' },
      h('div', { class: 'jug-glass', style: `height:${capacity * 26}px` },
        h('div', { class: 'jug-water', style: `height:${(ui.state[j] / capacity) * 100}%` })),
      h('strong', {}, `${ui.state[j]} de ${capacity} L`),
      btn(`f${j}`, 'Llenar', () => ui.go(jugs.fill(ui.state, j))),
      btn(`e${j}`, 'Vaciar', () => ui.go(jugs.empty(ui.state, j))),
      btn(`p${j}`, j === 0 ? 'Verter en la grande →' : '← Verter en la pequeña', () => ui.go(jugs.pour(ui.state, j)))))),
  }),

  hanoi: (root) => {
    let from = null;
    return minigame(root, hanoi, {
      start: () => { from = null; return hanoi.initial(); },
      draw: (ui) => h('div', { class: 'hanoi' }, [1, 2, 3].map((peg) => {
        const click = () => {
          if (from === null) {
            if (hanoi.topDisc(ui.state, peg) === -1) return;
            from = peg;
            hold();
          } else {
            const origin = from;
            from = null;
            if (origin === peg) hold();
            else ui.go(hanoi.move(ui.state, origin, peg));
          }
        };
        const hold = () => root.querySelectorAll('.peg').forEach((el, i) => {
          el.classList.toggle('held', i + 1 === from);
          el.setAttribute('aria-pressed', String(i + 1 === from));
        });
        const discs = ui.state.flatMap((p, disc) => (p === peg ? [disc] : []));
        return h('button', {
          type: 'button', class: 'peg', 'data-key': `peg${peg}`, onclick: click, 'aria-pressed': 'false',
          'aria-label': `Barra ${peg}: ${discs.length ? discs.map((d) => ['pequeño', 'mediano', 'grande'][d]).join(', ') : 'vacía'}`,
        }, discs.map((disc) => h('span', { class: `disc disc-${disc}` })));
      })),
    });
  },

  magicSquare: (root) => {
    let chosen = null;
    return minigame(root, magic, {
      start: () => { chosen = null; return magic.initial(); },
      draw: (ui) => {
        const sums = magic.lineSums(ui.state);
        const sum = (line) => h('span', { class: `sum ${sums[line] === magic.SUM ? 'ok' : ''}` }, String(sums[line]));
        const cell = (pos) => btn(`c${pos}`, ui.state[pos] || '', () => {
          const value = chosen ?? 0;
          chosen = null;
          ui.go(magic.place(ui.state, pos, value));
        }, { class: 'square', 'aria-label': `Casilla ${pos + 1}: ${ui.state[pos] || 'vacía'}` });
        const tray = h('div', { class: 'tray' }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
          btn(`n${n}`, String(n), (event) => {
            chosen = chosen === n ? null : n;
            for (const other of tray.children) other.setAttribute('aria-pressed', 'false');
            event.currentTarget.setAttribute('aria-pressed', String(chosen === n));
          }, { class: ui.state.includes(n) ? 'used' : '', 'aria-pressed': 'false', 'aria-label': `Número ${n}` })));
        return h('div', {},
          h('p', { class: 'mini-help' }, 'Elige un número y después una casilla. Pulsa una casilla sin elegir número para vaciarla.'),
          tray,
          h('div', { class: 'magic' },
            [0, 1, 2].flatMap((row) => [...[0, 1, 2].map((col) => cell(row * 3 + col)), sum(row)]),
            sum(3), sum(4), sum(5), h('span', { class: 'sum' }, '')));
      },
    });
  },

  mapColoring: (root) => {
    const SHAPES = [
      'M10 10H110L90 80 10 95z', 'M110 10H235L215 75 150 100 90 80z', 'M10 95 90 80 150 100 130 165 60 190 10 170z',
      'M150 100 215 75 290 110 250 165 130 165z', 'M60 190 130 165 250 165 220 235 110 245z', 'M110 245 220 235 290 290H60z',
    ];
    const CENTERS = [[52, 52], [160, 50], [72, 132], [205, 128], [160, 205], [175, 270]];
    const COLORS = ['#f6ecd2', '#7b2d26', '#3b5873', '#b08d3c'];
    const NAMES = ['sin pintar', 'burdeos', 'azul', 'dorado'];
    return minigame(root, coloring, {
      start: coloring.initial,
      draw: (ui) => {
        const bad = new Set(coloring.conflicts(ui.state).flat());
        const el = art(`<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">${SHAPES.map((d, i) => `
          <g class="region ${bad.has(i) ? 'bad' : ''}" tabindex="0" role="button" data-key="r${i}" aria-label="Región ${coloring.REGIONS[i]}: ${NAMES[ui.state[i]]}">
          <path d="${d}" fill="${COLORS[ui.state[i]]}"/><text x="${CENTERS[i][0]}" y="${CENTERS[i][1]}" fill="${[1, 2].includes(ui.state[i]) ? '#f6ecd2' : '#2b1d14'}">${coloring.REGIONS[i]}</text></g>`).join('')}</svg>`, 'regions');
        el.removeAttribute('aria-hidden');
        el.querySelectorAll('.region').forEach((region, i) => {
          const paint = () => ui.go(coloring.paint(ui.state, i, (ui.state[i] + 1) % 4));
          region.addEventListener('click', paint);
          region.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            paint();
          });
        });
        return h('div', {}, h('p', { class: 'mini-help' }, 'Pulsa una región para cambiar su color.'), el);
      },
    });
  },

  lightsOut: (root) => minigame(root, lights, {
    start: () => lights.shuffle(),
    draw: (ui) => h('div', { class: 'lamps' }, ui.state.map((on, pos) =>
      btn(`l${pos}`, '', () => ui.go(lights.press(ui.state, pos)), {
        class: `lamp ${on ? 'on' : ''}`, 'aria-label': `Farola ${pos + 1}: ${on ? 'encendida' : 'apagada'}`,
      }))),
  }),
};

export const mountInteractive = (kind, root) => GAMES[kind](root);
