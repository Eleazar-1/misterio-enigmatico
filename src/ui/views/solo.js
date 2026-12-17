/** Modo solitario: cuaderno de capítulos y pantalla de cada enigma. */
import { auth, db, loadPuzzles, refreshProfile, rpc } from '../../services.js';
import { CHAPTER_NAMES, chapterOf, isChapterUnlocked, solvedInChapter, UNLOCK_SOLVED } from '../../logic/progress.js';
import { navigate } from '../../router.js';
import { icons, seal, villageMap } from '../assets/art.js';
import { page } from '../components/common.js';
import { createPuzzlePanel } from '../components/puzzlePanel.js';
import { art, h } from '../dom.js';

async function loadProgress() {
  const [puzzles, rows] = await Promise.all([loadPuzzles(), db.progress(auth.user.id)]);
  const progress = new Map(rows.map((row) => [row.puzzle_id, row]));
  const solved = rows.filter((row) => row.solved).map((row) => row.puzzle_id);
  return { puzzles, progress, solved };
}

export async function soloView() {
  const [{ puzzles, progress, solved }] = await Promise.all([loadProgress(), refreshProfile()]);
  const chapters = CHAPTER_NAMES.map((name, i) => {
    const chapter = i + 1;
    const open = isChapterUnlocked(solved, chapter);
    const done = solvedInChapter(solved, chapter);
    return h('section', { class: `paper chapter ${open ? '' : 'closed'}` },
      h('header', { class: 'chapter-head' },
        h('div', {}, h('p', { class: 'eyebrow' }, `Capítulo ${chapter}`), h('h2', {}, name)),
        h('span', { class: 'value-tag' }, open ? `${done} / 10` : art(icons.lock, 'icon', 'Cerrado'))),
      open
        ? h('ol', { class: 'cases' }, [...puzzles.values()].filter((p) => p.chapter === chapter).map((p) =>
          h('li', {}, h('a', { href: `#/solo/puzzle/${p.id}`, class: progress.get(p.id)?.solved ? 'solved' : '' },
            progress.get(p.id)?.solved
              ? art(seal('#2f4a3a', '✓'), 'case-mark', 'Resuelto')
              : h('span', { class: 'case-mark number' }, String(p.id)),
            h('span', { class: 'case-title' }, p.title),
            h('span', { class: 'case-points' }, progress.get(p.id)?.solved ? `+${progress.get(p.id).points_awarded}` : `${p.points} pts`)))))
        : h('p', { class: 'empty' }, `Resuelve ${UNLOCK_SOLVED} enigmas del capítulo anterior para abrirlo (llevas ${solvedInChapter(solved, chapter - 1)}).`));
  });
  return page([
    h('section', { class: 'map-hero' }, art(villageMap, 'map-strip'),
      h('div', {}, h('h1', {}, 'El Cuaderno de Casos'), h('p', {}, `${solved.length} de 50 enigmas resueltos`))),
    chapters,
  ]);
}

export async function soloPuzzleView({ id }) {
  const puzzleId = Number(id);
  const [{ puzzles, progress, solved }] = await Promise.all([loadProgress(), refreshProfile()]);
  const puzzle = puzzles.get(puzzleId);
  if (!puzzle || !isChapterUnlocked(solved, puzzle.chapter)) {
    navigate('/solo');
    return { el: h('main', {}) };
  }
  const row = progress.get(puzzleId);

  const panel = createPuzzlePanel({
    puzzle,
    sketchKey: `solo-${puzzleId}`,
    label: `Enigma ${String(puzzleId).padStart(3, '0')}`,
    getHint: (n) => rpc.useHint(puzzleId, n),
    value: `${puzzle.points} puntos`,
    hintsUsed: row?.hints_used ?? 0,
    notice: row?.solved ? 'Ya lo resolviste: puedes repetirlo, pero no da más puntos.' : '',
    async onSubmit(answer, hintsUsed) {
      const result = await rpc.submitSoloAnswer(puzzleId, answer, hintsUsed);
      if (!result.correct) {
        return { kind: 'fail', title: 'No es eso…', text: result.already_solved ? '' : 'Cada fallo resta un 10 % de los puntos (hasta el 40 %). Repasa el enunciado.' };
      }
      await refreshProfile();
      const nowSolved = new Set([...solved, puzzleId]);
      const next = [...puzzles.keys()].find((n) => n > puzzleId && !nowSolved.has(n) && isChapterUnlocked([...nowSolved], chapterOf(n)));
      const gains = result.already_solved ? 'Enigma repasado'
        : `+${result.points} puntos${result.candles ? ` y ${result.candles} velas por acertar a la primera` : ''}`;
      return {
        kind: 'success',
        title: gains,
        text: result.explanation,
        actions: [
          next && h('a', { class: 'btn primary', href: `#/solo/puzzle/${next}` }, 'Siguiente enigma'),
          h('a', { class: 'btn', href: '#/solo' }, 'Volver al cuaderno'),
        ],
      };
    },
  });
  return page([h('a', { class: 'back', href: '#/solo' }, '← El Cuaderno de Casos'), panel], { className: 'puzzle-page' });
}
