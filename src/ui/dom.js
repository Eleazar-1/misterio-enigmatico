/**
 * Crea un elemento. Las cadenas se insertan como TEXTO, nunca como HTML, así que los
 * nombres de usuario no pueden inyectar código.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

/** Inserta un SVG propio. SOLO para cadenas escritas en el código, nunca datos de usuario. */
export function art(markup, className = 'art', label = '') {
  const el = h('span', { class: className, ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }) });
  el.innerHTML = markup;
  return el;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
