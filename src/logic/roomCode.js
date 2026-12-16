/** Códigos de sala: 6 caracteres sin ambiguos (no hay I, L, O, 0 ni 1). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function generateRoomCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  }
  return code;
}

/** Limpia lo que escribe el usuario: mayúsculas y sin espacios ni guiones. */
export const normalizeRoomCode = (raw) => String(raw ?? '').toUpperCase().replace(/[\s-]/g, '');

export const isValidRoomCode = (code) =>
  typeof code === 'string' &&
  code.length === CODE_LENGTH &&
  [...code].every((char) => CODE_ALPHABET.includes(char));

export const inviteUrl = (origin, code) => `${origin}/#/sala/${code}`;
