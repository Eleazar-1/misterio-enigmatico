/**
 * Router por hash. Cada ruta tiene una vista: (params) => { el, destroy? } (o una promesa).
 * Las rutas privadas mandan al login y, tras entrar, se vuelve a donde se iba (invitaciones).
 */
import { auth } from './services.js';
import { h } from './ui/dom.js';
import { errorMessage } from './ui/messages.js';

const RETURN_KEY = 'misterio-volver';

export const navigate = (path) => {
  location.hash = path;
};

/** Ruta pendiente de antes del login (se consume al leerla). */
export function takeReturnPath() {
  const path = sessionStorage.getItem(RETURN_KEY) ?? '/';
  sessionStorage.removeItem(RETURN_KEY);
  return path;
}

const compile = (pattern) => {
  const names = [];
  const source = pattern.replace(/:(\w+)/g, (_, name) => {
    names.push(name);
    return '([^/]+)';
  });
  return { regex: new RegExp(`^${source}$`), names };
};

export function startRouter(root, routes, notFound = '/') {
  const table = routes.map((route) => ({ ...route, ...compile(route.path) }));
  let current = null;
  let turn = 0;

  async function render() {
    const path = location.hash.slice(1) || '/';
    const route = table.find((r) => r.regex.test(path));
    if (!route) return navigate(notFound);

    const mine = ++turn; // si se navega otra vez mientras carga, este render se descarta
    current?.destroy?.();
    current = null;

    if (!auth.user && !route.isPublic) {
      if (path !== '/') {
        sessionStorage.setItem(RETURN_KEY, path);
        return navigate('/login');
      }
      return show(await route.guest());
    }
    if (auth.user && route.guestOnly) return navigate(takeReturnPath());

    const values = route.regex.exec(path).slice(1).map(decodeURIComponent);
    const params = Object.fromEntries(route.names.map((name, i) => [name, values[i]]));
    const loading = setTimeout(() => root.replaceChildren(h('p', { class: 'loading' }, 'Pasando página…')), 250);
    let view;
    try {
      view = await route.view(params);
    } catch (error) {
      if (mine !== turn) return undefined;
      view = {
        el: h('main', { class: 'page narrow' },
          h('section', { class: 'paper' },
            h('h1', {}, 'La niebla no deja ver'),
            h('p', {}, errorMessage(error)),
            h('div', { class: 'row' },
              h('button', { class: 'btn primary', onclick: render }, 'Reintentar'),
              h('a', { class: 'btn', href: '#/' }, 'Volver al inicio')))),
      };
    } finally {
      clearTimeout(loading);
    }
    if (mine !== turn) return view.destroy?.();
    return show(view);
  }

  function show(view) {
    current = view;
    view.el.classList.add('page-turn');
    root.replaceChildren(view.el);
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', render);
  // Sesión caducada o cerrada en mitad de una vista privada.
  auth.onChange((session) => {
    if (!session) render();
  });
  render();
}
