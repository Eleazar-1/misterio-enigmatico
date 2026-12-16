import './ui/styles/main.css';
import { isConfigured } from './config.js';
import { h } from './ui/dom.js';
import { startMusic } from './ui/music.js';

const root = document.getElementById('app');

if (!isConfigured) {
  root.append(h('main', { class: 'page narrow' }, h('section', { class: 'paper' },
    h('h1', {}, 'Falta la configuración'),
    h('p', {}, 'Copia .env.example como .env y rellena VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Está explicado en el README.'))));
} else {
  const [{ startRouter }, pub, { homeView }, solo, people, { roomView }, { gameView }] = await Promise.all([
    import('./router.js'), import('./ui/views/public.js'), import('./ui/views/home.js'), import('./ui/views/solo.js'),
    import('./ui/views/people.js'), import('./ui/views/room.js'), import('./ui/views/game.js'),
  ]);
  startMusic();
  startRouter(root, [
    { path: '/', view: homeView, guest: pub.splashView }, // sin sesión, la portada
    { path: '/login', view: pub.loginView, isPublic: true, guestOnly: true },
    { path: '/registro', view: pub.registerView, isPublic: true, guestOnly: true },
    { path: '/solo', view: solo.soloView },
    { path: '/solo/puzzle/:id', view: solo.soloPuzzleView },
    { path: '/sala/:codigo', view: roomView },
    { path: '/partida/:id', view: gameView },
    { path: '/ranking', view: people.rankingView },
    { path: '/perfil', view: people.profileView },
  ]);
}
