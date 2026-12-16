/** Progreso del modo solitario: 5 capítulos × 10 enigmas. */
export const CHAPTERS = 5;
export const UNLOCK_SOLVED = 7;

export const CHAPTER_NAMES = [
  'La llegada a Villabruma',
  'Las calles del reloj',
  'Secretos de la biblioteca',
  'La niebla del puerto',
  'El gran enigma de Villabruma',
];

export const chapterOf = (puzzleId) => Math.ceil(puzzleId / 10);

export const solvedInChapter = (solvedIds, chapter) =>
  solvedIds.filter((id) => chapterOf(id) === chapter).length;

/** El capítulo 1 está siempre abierto; los demás, al resolver 7 de 10 del anterior. */
export const isChapterUnlocked = (solvedIds, chapter) =>
  chapter === 1 || solvedInChapter(solvedIds, chapter - 1) >= UNLOCK_SOLVED;
