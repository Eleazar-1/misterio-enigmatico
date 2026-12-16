import { describe, expect, it } from 'vitest';
import * as H from '../../src/logic/hints.js';
import * as T from '../../src/logic/timer.js';
import * as P from '../../src/logic/progress.js';

describe('pistas', () => {
  it('cuestan 1, 1 y 2 velas', () => {
    expect([0, 1, 2, 3].map(H.nextHintCost)).toEqual([1, 1, 2, null]);
    expect([0, 1, 2, 3].map(H.totalHintCost)).toEqual([0, 1, 2, 4]);
  });
  it('solo se compran si hay velas y quedan pistas', () => {
    expect(H.canBuyHint(1, 0)).toBe(true);
    expect(H.canBuyHint(1, 2)).toBe(false);
    expect(H.canBuyHint(9, 3)).toBe(false);
  });
  it('resolver a la primera da 2 velas', () => {
    expect([H.candleReward(0), H.candleReward(1)]).toEqual([2, 0]);
  });
});

describe('tiempos', () => {
  it('calcula lo que queda', () => {
    expect(T.remainingMs(5000, 2000)).toBe(3000);
    expect(T.remainingMs(5000, 9000)).toBe(0);
    expect(T.secondsLeft(5000, 2500)).toBe(3);
  });
  it('formatea el reloj', () => {
    expect([360000, 65000, 900, 0].map(T.formatClock)).toEqual(['6:00', '1:05', '0:01', '0:00']);
  });
  it('corrige el desfase del reloj del cliente', () => {
    expect(T.clockOffset(10_100, 5000, 5200)).toBe(5000);
  });
  it('limita la frecuencia de envío', () => {
    let now = 0;
    const allow = T.createThrottle(1000, () => now);
    expect(allow()).toBe(true);
    now = 999;
    expect(allow()).toBe(false);
    now = 1000;
    expect(allow()).toBe(true);
    expect(T.createThrottle(1000)()).toBe(true);
  });
});

describe('capítulos', () => {
  it('asigna cada enigma a su capítulo', () => {
    expect([1, 10, 11, 50].map(P.chapterOf)).toEqual([1, 1, 2, 5]);
    expect(P.CHAPTER_NAMES).toHaveLength(P.CHAPTERS);
  });
  it('se desbloquean con 7 de 10 del anterior', () => {
    expect(P.isChapterUnlocked([], 1)).toBe(true);
    expect(P.isChapterUnlocked([1, 2, 3, 4, 5, 6], 2)).toBe(false);
    expect(P.isChapterUnlocked([1, 2, 3, 4, 5, 6, 7], 2)).toBe(true);
    expect(P.isChapterUnlocked([1, 2, 3, 4, 5, 6, 7], 3)).toBe(false);
  });
});
