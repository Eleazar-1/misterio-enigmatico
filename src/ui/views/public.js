/** Portada, login y registro. */
import { auth, db } from '../../services.js';
import { navigate, takeReturnPath } from '../../router.js';
import { CHARACTERS, icons, logo, villageMap } from '../assets/art.js';
import { action, toast } from '../components/common.js';
import { art, h } from '../dom.js';
import { musicButton } from '../music.js';

export const splashView = () => ({
  el: h('main', { class: 'splash' },
    art(villageMap, 'splash-map'),
    musicButton('floating'),
    h('div', { class: 'splash-card' },
      h('h1', {}, art(logo, 'logo', 'Misterio Enigmático')),
      h('p', {}, 'Villabruma, 1907. La niebla ha bajado del río, el reloj de la torre da una hora que no existe y todos los vecinos tienen una pregunta que nadie sabe responder.'),
      h('div', { class: 'splash-cast' }, art(CHARACTERS.elvira.svg, 'portrait'), art(CHARACTERS.bruno.svg, 'portrait')),
      h('a', { class: 'btn primary big', href: '#/login' }, art(icons.key, 'icon'), 'Comenzar'))),
});

const field = (label, props) => h('label', { class: 'field' }, h('span', {}, label), h('input', { required: true, ...props }));

function formPage(title, intro, form, footer) {
  return {
    el: h('main', { class: 'page narrow' },
      musicButton('floating'),
      h('a', { class: 'logo-link', href: '#/', 'aria-label': 'Portada' }, art(logo, 'logo small')),
      h('section', { class: 'paper framed' }, h('h1', {}, title), h('p', {}, intro), form, footer)),
  };
}

export function loginView() {
  const form = h('form', { class: 'stack' },
    field('Correo electrónico', { type: 'email', name: 'email', autocomplete: 'email' }),
    field('Contraseña', { type: 'password', name: 'password', autocomplete: 'current-password' }),
    h('button', { class: 'btn primary' }, 'Entrar'));
  form.addEventListener('submit', action(async () => {
    const { email, password } = Object.fromEntries(new FormData(form));
    await auth.signIn({ email: email.trim(), password });
    navigate(takeReturnPath());
  }));
  return formPage('Identifícate', 'El agente de la puerta quiere ver tus credenciales.', form,
    h('p', { class: 'foot' }, '¿Primera vez en Villabruma? ', h('a', { href: '#/registro' }, 'Crea tu ficha de detective')));
}

export function registerView() {
  const form = h('form', { class: 'stack' },
    field('Nombre de detective', { name: 'username', minlength: 3, maxlength: 20, autocomplete: 'nickname', pattern: '.*\\S.*\\S.*\\S.*', title: 'De 3 a 20 caracteres' }),
    field('Correo electrónico', { type: 'email', name: 'email', autocomplete: 'email' }),
    field('Contraseña (mínimo 6 caracteres)', { type: 'password', name: 'password', minlength: 6, autocomplete: 'new-password' }),
    h('button', { class: 'btn primary' }, 'Registrarme'));
  form.addEventListener('submit', action(async () => {
    const data = Object.fromEntries(new FormData(form));
    const username = data.username.trim();
    if (!(await db.isUsernameFree(username))) {
      toast('Ese nombre de detective ya está cogido. Elige otro.', 'bad');
      return;
    }
    const signedIn = await auth.signUp({ email: data.email.trim(), password: data.password, username });
    if (signedIn) {
      navigate(takeReturnPath());
    } else {
      toast('Ficha creada. Confirma tu correo con el enlace que te hemos enviado y después entra.');
      navigate('/login');
    }
  }));
  return formPage('Ficha de detective', 'Elige el nombre con el que te conocerán en el pueblo.', form,
    h('p', { class: 'foot' }, '¿Ya tienes ficha? ', h('a', { href: '#/login' }, 'Entra')));
}
