import { describe, it, expect } from 'vitest';
import { evaluate, compareValues } from '../../src/poker/evaluator.js';

const ev = (s: string) => evaluate(s.split(' '));
const cmp = (a: string, b: string) => Math.sign(compareValues(ev(a), ev(b)));

describe('poker evaluator', () => {
  const byCategory: Array<[string, number, string]> = [
    ['As Kd 9h 7c 3s', 0, '高牌 A'],
    ['Ks Kd 9h 7c 3s', 1, '一对 K'],
    ['As Ad Kh Kc 3s', 2, '两对 A、K'],
    ['7s 7d 7h Kc 3s', 3, '三条 7'],
    ['5s 6d 7h 8c 9s', 4, '顺子 到 9'],
    ['As 2d 3h 4c 5s', 4, '顺子 到 5'],
    ['Ts Jd Qh Kc As', 4, '顺子 到 A'],
    ['As Js 9s 7s 3s', 5, '同花 A 高'],
    ['8s 8d 8h 3c 3s', 6, '葫芦 8 带 3'],
    ['Qs Qd Qh Qc 3s', 7, '四条 Q'],
    ['5h 6h 7h 8h 9h', 8, '同花顺 到 9'],
    ['Ah 2h 3h 4h 5h', 8, '同花顺 到 5'],
    ['Th Jh Qh Kh Ah', 8, '皇家同花顺'],
    ['Td 2s 4c 6h 8d', 0, '高牌 10'],
  ];
  it.each(byCategory)('%s -> category %i, %s', (cards, cat, name) => {
    const v = ev(cards);
    expect(v.category).toBe(cat);
    expect(v.name).toBe(name);
  });

  it('categories are ordered', () => {
    const ordered = [
      'As Kd 9h 7c 3s', 'Ks Kd 9h 7c 3s', 'As Ad Kh Kc 3s', '7s 7d 7h Kc 3s', '5s 6d 7h 8c 9s',
      'As Js 9s 7s 3s', '8s 8d 8h 3c 3s', 'Qs Qd Qh Qc 3s', '5h 6h 7h 8h 9h', 'Th Jh Qh Kh Ah',
    ];
    for (let i = 0; i + 1 < ordered.length; i++) expect(cmp(ordered[i + 1]!, ordered[i]!)).toBe(1);
    // low-ranked of a higher category beats high of a lower one
    expect(cmp('2s 2d 3h 3c 4s', 'As Ad Kh Qc Js')).toBe(1);
  });

  it('wheel is the lowest straight', () => {
    expect(cmp('As 2d 3h 4c 5s', '2s 3d 4h 5c 6s')).toBe(-1);
    expect(cmp('Ah 2h 3h 4h 5h', '2s 3s 4s 5s 6s')).toBe(-1);
    expect(cmp('As 2d 3h 4c 5s', 'As Ad Ah Kc Qs')).toBe(1); // still a straight > trips
  });

  it('kickers decide', () => {
    expect(cmp('Ks Kd Ah 7c 3s', 'Kh Kc Qh 7d 3d')).toBe(1);
    expect(cmp('Ks Kd Ah 7c 4s', 'Kh Kc Ad 7d 3d')).toBe(1);
    expect(cmp('As Ad Kh Kc 4s', 'Ah Ac Kd Ks 3s')).toBe(1);
    expect(cmp('As Ad 3h 3c Ks', 'Ah Ac Kd Ks 2s')).toBe(-1); // second pair beats kicker
    expect(cmp('8s 8d 8h 2c 2s', '7s 7d 7h Ac As')).toBe(1);
    expect(cmp('Qs Qd Qh Qc 5s', 'Qs Qd Qh Qc 4s')).toBe(1);
    expect(cmp('As Js 9s 7s 4s', 'Ah Jh 9h 7h 3h')).toBe(1);
    expect(cmp('As Kd 9h 7c 3s', 'Ah Kc 9d 6c 5s')).toBe(1);
  });

  it('exact ties compare 0', () => {
    expect(cmp('As Kd 9h 7c 3s', 'Ad Kh 9c 7d 3c')).toBe(0);
    expect(cmp('5s 6d 7h 8c 9s', '5h 6h 7d 8d 9c')).toBe(0);
    expect(cmp('As Ad Kh Kc 3s', 'Ah Ac Ks Kd 3d')).toBe(0);
  });

  it('chooses the best 5 of 7', () => {
    expect(ev('As Ks 2d 7s 9s 3s Kd').name).toBe('同花 A 高');
    expect(ev('2c 3d 4h 5s 6c 7d 8h').name).toBe('顺子 到 8');
    expect(ev('8s 8d 8h 3c 3s 3d 2c').name).toBe('葫芦 8 带 3');
    expect(ev('As Ad Kh Kc Qs Qd 2c').name).toBe('两对 A、K');
    expect(ev('9h Th Jh Qh Kh Ah 2c').name).toBe('皇家同花顺');
    expect(ev('As 2s 3s 4s 5s 6d 7d').name).toBe('同花顺 到 5');
    expect(ev('Qs Qd Qh Qc As Kd Kh').category).toBe(7);
    // best-of-7 kicker: board plays
    expect(Math.sign(compareValues(ev('2c 3d As Ks Qs Js 9h'), ev('4c 5d As Ks Qs Js 9h')))).toBe(0);
    expect(ev('As Kd 9h 7c 3s 2d 4h').key).toEqual(ev('As Kd 9h 7c 4h').key);
  });

  it('works with 6 cards', () => {
    expect(ev('As Ad Ah Kc Ks 2d').name).toBe('葫芦 A 带 K');
  });
});
