import { expect, it } from 'vitest';
import * as A from '../../src/logic/answers.js';
import cases from '../fixtures/answers.json';

it.each(cases)('normaliza ($type) "$raw" → "$expected"', ({ type, raw, expected }) =>
  expect(A.normalizeAnswer(type, raw)).toBe(expected));

it('acepta sinónimos separados por |', () => {
  const accepted = 'trillizas|son trillizas|tres hermanas';
  expect(A.matchesAnswer('text', 'Son trillizas.', accepted)).toBe(true);
  expect(A.matchesAnswer('text', 'TRES HERMANAS', accepted)).toBe(true);
  expect(A.matchesAnswer('text', 'primas', accepted)).toBe(false);
});

it('una respuesta vacía nunca es correcta', () => {
  expect(A.matchesAnswer('number', 'nada', 'nada')).toBe(false);
});

it('serializa estado y movimientos de los interactivos', () => {
  expect(A.serializeInteractive('1111', 7)).toBe('1111#7');
});
