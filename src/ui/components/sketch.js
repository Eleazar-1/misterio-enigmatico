/**
 * Lápiz de apuntes: una capa transparente para dibujar encima de un enigma.
 *
 * Los trazos se guardan como puntos relativos al ancho de la hoja, no como imagen, para poder
 * deshacerlos y repintarlos si cambia el tamaño de la pantalla. Se conservan al cerrar y
 * volver a abrir el enigma, hasta que se recarga la página. No se envían al servidor.
 */
import { icons } from '../assets/art.js';
import { art, h } from '../dom.js';

const COLORS = [['Tinta negra', '#2b1d14'], ['Tinta roja', '#b3261e'], ['Tinta azul', '#1f5fa8']];
const PEN_WIDTH = 3;
const ERASER_WIDTH = 26;

const drawings = new Map(); // clave del enigma → trazos { color, erase, points: [x, y, x, y…] }

/**
 * @param {string} key          identifica el enigma, para recuperar su dibujo
 * @param {HTMLElement} sheet   hoja sobre la que se dibuja (con position: relative)
 * @returns {{bar: HTMLElement, close: () => void}} la barra de herramientas y cómo retirarlo todo
 */
export function createSketch(key, sheet) {
  if (!drawings.has(key)) drawings.set(key, []);
  const strokes = drawings.get(key);
  const canvas = h('canvas', { class: 'sketch', 'aria-hidden': 'true' });
  const ctx = canvas.getContext('2d');
  let color = COLORS[0][1];
  let erase = false;
  let current = null; // trazo en curso
  let pointer = null;

  // ---- pintado ----
  /** Pinta el trazo desde el punto `from`; así, al dibujar, solo se añade el tramo nuevo. */
  function paint({ color: ink, erase: rubber, points }, from = 0) {
    const size = canvas.clientWidth;
    ctx.globalCompositeOperation = rubber ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ink;
    ctx.lineWidth = rubber ? ERASER_WIDTH : PEN_WIDTH;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(points[from] * size, points[from + 1] * size);
    if (points.length === from + 2) ctx.lineTo(points[from] * size, points[from + 1] * size); // un punto
    for (let i = from + 2; i < points.length; i += 2) ctx.lineTo(points[i] * size, points[i + 1] * size);
    ctx.stroke();
  }
  function repaint() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    ctx.scale(ratio, ratio);
    strokes.forEach((stroke) => paint(stroke));
  }
  const observer = new ResizeObserver(repaint);
  observer.observe(canvas);

  // ---- dibujo ----
  const addPoint = (event) => {
    const box = canvas.getBoundingClientRect();
    current.points.push((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.width);
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (pointer !== null || event.button !== 0) return; // un solo dedo a la vez
    event.preventDefault();
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    current = { color, erase, points: [] };
    strokes.push(current);
    addPoint(event);
    paint(current);
    refresh();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const from = current.points.length - 2;
    const events = event.getCoalescedEvents?.() ?? [];
    (events.length > 0 ? events : [event]).forEach(addPoint);
    paint(current, from);
  });
  const stop = (event) => {
    if (event.pointerId === pointer) pointer = null;
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);

  // ---- herramientas ----
  const tool = (label, content, onclick, className = '') =>
    h('button', { type: 'button', class: `tool ${className}`, 'aria-label': label, title: label, onclick }, content);
  const pens = COLORS.map(([name, value]) => {
    const dot = h('span', { class: 'ink', style: `background:${value}` });
    return tool(name, dot, () => { color = value; erase = false; refresh(); });
  });
  const rubber = tool('Goma', art(icons.eraser, 'icon'), () => { erase = true; refresh(); });
  const undo = tool('Deshacer', art(icons.undo, 'icon'), () => { strokes.pop(); repaint(); refresh(); });
  const clear = tool('Borrar todo el dibujo', art(icons.trash, 'icon'), () => { strokes.length = 0; repaint(); refresh(); });
  const tools = h('div', { class: 'tools', role: 'group', 'aria-label': 'Herramientas de dibujo' }, pens, rubber, undo, clear);
  const toggleText = h('span', {});
  const toggle = h('button', { type: 'button', class: 'btn small', onclick: () => setActive(tools.hidden) },
    art(icons.pencil, 'icon'), toggleText);
  const bar = h('div', { class: 'sketch-bar' }, toggle, tools);

  function refresh() {
    pens.forEach((pen, i) => pen.setAttribute('aria-pressed', String(!erase && COLORS[i][1] === color)));
    rubber.setAttribute('aria-pressed', String(erase));
    undo.disabled = strokes.length === 0;
    clear.disabled = strokes.length === 0;
  }
  function setActive(active) {
    tools.hidden = !active;
    toggleText.textContent = active ? 'Listo' : 'Dibujar';
    bar.classList.toggle('active', active);
    sheet.classList.toggle('drawing', active);
  }

  sheet.append(canvas);
  setActive(false);
  refresh();

  return {
    bar,
    /** Al resolver el enigma se retira, para que el dibujo no tape la explicación. */
    close() {
      observer.disconnect();
      setActive(false);
      canvas.remove();
      bar.remove();
      drawings.delete(key);
    },
  };
}
