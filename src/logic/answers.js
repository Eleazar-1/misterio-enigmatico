/**
 * Normalización de respuestas. Gemela de private.normalize_answer() en SQL: quien decide
 * es siempre el servidor; aquí se usa para validar el formulario antes de enviar.
 */
const FROM = 'áàäâãéèëêíìïîóòöôõúùüûñç';
const TO = 'aaaaaeeeeiiiiooooouuuunc';

/** minúsculas, sin tildes, sin signos de puntuación y con espacios simples. */
export function normalizeText(raw) {
  return [...String(raw ?? '').toLowerCase()]
    .map((char) => {
      const at = FROM.indexOf(char);
      return at === -1 ? char : TO[at];
    })
    .join('')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

/** "011" → "11" · "2,50" → "2.5" · "11 segundos" → "11" · sin número → "" */
export function normalizeNumber(raw) {
  const match = /^(-?\d{1,9}(?:\.\d{1,6})?)\D*$/.exec(String(raw ?? '').trim().replace(',', '.'));
  return match ? String(Number(match[1])) : '';
}

/** Los interactivos se serializan sin espacios; tras '#' viaja el nº de movimientos. */
export const normalizeState = (raw) => String(raw ?? '').replace(/\s/g, '').split('#')[0];

export function normalizeAnswer(type, raw) {
  if (type === 'number') return normalizeNumber(raw);
  if (type === 'interactive') return normalizeState(raw);
  return normalizeText(raw);
}

/** `accepted` es la lista de respuestas válidas separadas por '|'. */
export function matchesAnswer(type, raw, accepted) {
  const given = normalizeAnswer(type, raw);
  return given !== '' && accepted.split('|').some((option) => normalizeAnswer(type, option) === given);
}

/** Estado final + nº de movimientos (para la bonificación por solución mínima). */
export const serializeInteractive = (state, moves) => `${state}#${moves}`;
