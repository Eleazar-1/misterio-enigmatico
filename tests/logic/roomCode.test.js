import { expect, it } from 'vitest';
import * as C from '../../src/logic/roomCode.js';
import { sequence } from '../helpers.js';

it('genera 6 caracteres del alfabeto sin ambiguos', () => {
  for (let i = 0; i < 200; i += 1) expect(C.isValidRoomCode(C.generateRoomCode())).toBe(true);
  expect(C.CODE_ALPHABET).not.toMatch(/[ILO01]/);
});

it('la aleatoriedad es inyectable', () => {
  expect(C.generateRoomCode(() => 0)).toBe('AAAAAA');
  expect(C.generateRoomCode(sequence(0, 0.999))).toBe('A99999');
});

it('normaliza lo que escribe el usuario', () => {
  expect(C.normalizeRoomCode(' abc-d2 3')).toBe('ABCD23');
  expect(C.normalizeRoomCode(undefined)).toBe('');
});

it.each([['ABCD23', true], ['ABCD2', false], ['ABCD10', false], ['abcd23', false], [null, false]])(
  'valida %s → %s', (code, expected) => expect(C.isValidRoomCode(code)).toBe(expected));

it('crea el enlace de invitación', () => {
  expect(C.inviteUrl('https://x.app', 'ABCD23')).toBe('https://x.app/#/sala/ABCD23');
});
