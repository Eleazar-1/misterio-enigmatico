/** Figuras SVG de los enunciados (config.figure). Ninguna revela la solución. */
import { mapBody } from '../assets/art.js';
import { EULER_FIGURES } from './eulerFigures.js';

const INK = '#2b1d14';
const svg = (viewBox, body) =>
  `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
const label = (x, y, text, size = 14) =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${INK}" stroke="none" font-family="'Old Standard TT', serif">${text}</text>`;
const range = (n) => Array.from({ length: n }, (_, i) => i);

function clock() {
  const marks = range(12).map((i) => {
    const a = (i * Math.PI) / 6;
    const at = (r) => `${(70 + r * Math.sin(a)).toFixed(1)} ${(70 - r * Math.cos(a)).toFixed(1)}`;
    return `<path d="M${at(50)}L${at(i % 3 ? 54 : 45)}"/>`;
  }).join('');
  return svg('0 0 140 140', `<circle cx="70" cy="70" r="62" fill="#b08d3c" fill-opacity=".35"/><circle cx="70" cy="70" r="56" fill="#f6ecd2"/>${marks}
    <path d="M70 70 48 46" stroke-width="5"/><path d="M70 70V24" stroke-width="3"/><circle cx="70" cy="70" r="4" fill="${INK}"/>`);
}

function stairs() {
  const steps = range(10).map(() => 'h18v-11').join('');
  return svg('0 0 230 140', `<path d="M20 130${steps}h18V130z" fill="#d9c08a"/>
    <g transform="translate(26 104)"><path d="M0 14c-2-10 2-14 8-14h10l3-5 3 5c3 3 1 8-3 8l-1 6h-3v-5H7v5H4l-1-4z" fill="#7a5230"/><path d="M1 8c-8-2-8-10-4-14"/></g>${label(214, 14, '10')}`);
}

const scale = () => svg('0 0 200 120', `<path d="M100 20v86M70 108h60M30 30h140M100 14v8"/><path d="M30 30 12 68h36zM170 30l-18 38h36z"/>
  <path d="M8 68h44c-4 14-40 14-44 0zM148 68h44c-4 14-40 14-44 0z" fill="#b08d3c" fill-opacity=".6"/><circle cx="100" cy="30" r="5" fill="#b08d3c"/>`);

function matches() {
  const stick = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#c79a55" stroke-width="6"/><circle cx="${x1}" cy="${y1}" r="4.500" fill="#7b2d26" stroke="none"/>`;
  return svg('0 0 300 90', [
    stick(15, 15, 50, 75), stick(50, 15, 15, 75),
    stick(75, 45, 115, 45), stick(95, 25, 95, 65),
    stick(140, 15, 140, 75),
    stick(165, 36, 200, 36), stick(165, 54, 200, 54),
    stick(225, 15, 225, 75), stick(245, 15, 280, 75), stick(280, 15, 245, 75),
  ].join(''));
}

const grid4 = () => svg('0 0 140 140', range(16).map((i) =>
  `<rect x="${10 + (i % 4) * 30}" y="${10 + Math.floor(i / 4) * 30}" width="30" height="30" fill="${(i + Math.floor(i / 4)) % 2 ? '#e6d2a2' : '#cdb27c'}"/>`).join(''));

function stained() {
  const colors = ['#7b2d26', '#3b5873', '#b08d3c', '#2f4a3a'];
  const point = (row, i) => [100 + (i - row / 2) * 60, 10 + row * 52];
  const shapes = [];
  for (let row = 0; row < 3; row += 1) {
    for (let i = 0; i <= row; i += 1) {
      shapes.push([point(row, i), point(row + 1, i), point(row + 1, i + 1)]);
      if (i < row) shapes.push([point(row, i), point(row, i + 1), point(row + 1, i + 1)]);
    }
  }
  return svg('0 0 200 176', shapes.map((s, i) => `<path d="M${s.map((p) => p.join(' ')).join('L')}z" fill="${colors[i % 4]}" fill-opacity=".55" stroke-width="3"/>`).join(''));
}

const train = () => svg('0 0 320 110', `<path d="M0 92h320" stroke-width="3"/><path d="M130 92V40c0-14 10-20 24-20h132c14 0 24 6 24 20v52z" fill="#9a8a6a"/><path d="M130 92V50c0-10 22-10 22 0v42z" fill="${INK}"/>
  <g fill="#7b2d26"><path d="M84 88V66h18V54h16v34z"/></g><g fill="#3b5873"><path d="M46 64h32v24H46zM8 64h32v24H8z"/></g><path d="M40 82h6M78 82h6"/>
  <g fill="#f6ecd2"><circle cx="16" cy="90" r="5"/><circle cx="32" cy="90" r="5"/><circle cx="54" cy="90" r="5"/><circle cx="70" cy="90" r="5"/><circle cx="92" cy="90" r="5"/><circle cx="110" cy="90" r="5"/></g>
  <path d="M112 48c2-8-8-10-4-18"/>${label(62, 54, '200 m')}${label(226, 14, '400 m')}`);

const letter = () => svg('0 0 240 110', `<path d="M10 10h220v90H10z" fill="#f6ecd2"/><path d="M10 10l110 34L230 10" opacity=".4"/>${label(120, 76, 'N J T U F S J P', 26)}`);

const posts = () => svg('0 0 320 110', `<path d="M0 96c20-8 30 8 50 0s30 8 50 0 30 8 50 0 30 8 50 0 30 8 50 0 30 8 70 0" stroke="#3b5873"/>${['U', 'D', 'T', 'C', 'C', 'S', '?'].map((c, i) =>
  `<path d="M${12 + i * 44} 100V22h30v78" fill="#b98f5a"/>${label(27 + i * 44, 58, c, 22)}`).join('')}`);

const books = () => svg('0 0 200 130', `<path d="M10 118h180" stroke-width="5"/>${[['1', '#7b2d26'], ['2', '#2f4a3a'], ['3', '#3b5873']].map(([n, c], i) =>
  `<rect x="${40 + i * 40}" y="18" width="40" height="98" rx="3" fill="${c}"/><path d="M${44 + i * 40} 34h32M${44 + i * 40} 100h32" stroke="#b08d3c"/><text x="${60 + i * 40}" y="76" font-size="26" text-anchor="middle" fill="#f3e6c8" stroke="none" font-family="serif">${n}</text>`).join('')}${label(60, 12, '4 cm', 11)}`);

const streets = () => svg('0 0 160 160', `${range(9).map((i) => `<rect x="${24 + (i % 3) * 40}" y="${24 + Math.floor(i / 3) * 40}" width="32" height="32" fill="#d9c08a"/>`).join('')}
  ${range(4).map((i) => `<path d="M${20 + i * 40} 20v120M20 ${20 + i * 40}h120" stroke-width="3" stroke="#7a5230"/>`).join('')}
  <circle cx="20" cy="140" r="7" fill="#3b5873"/><circle cx="140" cy="20" r="7" fill="#7b2d26"/><path d="M34 152h18l-5-4m5 4-5 4M8 126v-18l-4 5m4-5 4 5"/>`);

const dice = () => {
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="5.500" fill="${INK}" stroke="none"/>`;
  return svg('0 0 140 140', `<path d="M70 12 122 40 70 68 18 40z" fill="#f6ecd2"/><path d="M18 40v58l52 30V68z" fill="#e6d2a2"/><path d="M122 40v58l-52 30V68z" fill="#cdb27c"/>
    ${dot(70, 40)}${dot(32, 62)}${dot(56, 106)}${dot(84, 108)}${dot(96, 84)}${dot(110, 60)}`);
};

const cube = () => {
  const faces = [];
  const a = 22;
  for (const i of range(3)) {
    for (const j of range(3)) {
      const top = [80 + (i - j) * a, 14 + (i + j) * 12];
      faces.push(`<path d="M${top[0]} ${top[1]}l${a} 12-${a} 12-${a}-12z" fill="#7b2d26" fill-opacity=".6"/>`);
      faces.push(`<path d="M${80 - 3 * a + i * a} ${50 + i * 12 + j * 25}l${a} 12v25l-${a}-12z" fill="#7b2d26" fill-opacity=".8"/>`);
      faces.push(`<path d="M${80 + i * a} ${86 - i * 12 + j * 25}l${a}-12v25l-${a} 12z" fill="#7b2d26" fill-opacity=".95"/>`);
    }
  }
  return svg('0 0 160 170', faces.join(''));
};

function euler() {
  const draw = ({ points, edges }) => {
    const at = (i) => points[i].map((v) => v.toFixed(1)).join(' ');
    return edges.map(([a, b, r]) => `<path d="M${at(a)}${r ? `A${r} ${r} 0 0 1 ` : 'L'}${at(b)}"/>`).join('') +
      points.map((_, i) => `<circle cx="${points[i][0].toFixed(1)}" cy="${points[i][1].toFixed(1)}" r="2" fill="${INK}"/>`).join('');
  };
  // El nombre se parte en dos líneas para que quepa con letra legible.
  const caption = (name) => {
    const words = name.split(' ');
    const lines = words.length < 3 ? [name] : [words.slice(0, 2).join(' '), words.slice(2).join(' ')];
    return lines.map((line, i) => label(50, 108 + i * 13, line, 12.5)).join('');
  };
  return svg('0 0 240 270', Object.entries(EULER_FIGURES).map(([name, figure], i) =>
    `<g transform="translate(${10 + (i % 2) * 120} ${5 + Math.floor(i / 2) * 134})">${draw(figure)}${caption(name)}</g>`).join(''));
}

// Las pistas de la caja son texto: en HTML se leen mejor en el móvil que dentro de un SVG.
const safe = ({ clues }) =>
  clues.map(([code, text]) => `<span class="clue"><b>${code}</b><span>${text}</span></span>`).join('');

const FIGURES = { clock, stairs, scale, matches, grid4, stained, train, letter, posts, books, streets, dice, cube, euler, safe };

/** Marcado SVG de la figura del enigma, o null si no tiene. */
export const figureFor = (config) => FIGURES[config.figure]?.(config) ?? null;

/** Trozo n (1-8) del mapa de 3×3 para el puzzle deslizante. */
export const mapPiece = (n) => {
  const x = ((n - 1) % 3) * 100;
  const y = Math.floor((n - 1) / 3) * 100;
  return `<svg viewBox="${x} ${y} 100 100" xmlns="http://www.w3.org/2000/svg">${mapBody}</svg>`;
};
