import { describe, it, expect } from 'vitest';
import { fullDeck, isValidDeck, shuffledDeck, cardName, RANKS, SUITS } from '../../src/poker/cards.js';

describe('poker cards', () => {
  it('fullDeck has 52 distinct valid cards', () => {
    const d = fullDeck();
    expect(d).toHaveLength(52);
    expect(new Set(d).size).toBe(52);
    for (const c of d) {
      expect(RANKS).toContain(c[0]);
      expect(SUITS).toContain(c[1]);
    }
    expect(isValidDeck(d)).toBe(true);
  });

  it('isValidDeck rejects duplicates, invalid cards, wrong lengths and non-arrays', () => {
    const d = fullDeck();
    expect(isValidDeck([...d.slice(0, 51), d[0]])).toBe(false);
    expect(isValidDeck([...d.slice(0, 51), 'Xs'])).toBe(false);
    expect(isValidDeck([...d.slice(0, 51), 'Ax'])).toBe(false);
    expect(isValidDeck([...d.slice(0, 51), 'as'])).toBe(false);
    expect(isValidDeck([...d.slice(0, 51), 5])).toBe(false);
    expect(isValidDeck(d.slice(0, 51))).toBe(false);
    expect(isValidDeck([...d, '2s'])).toBe(false);
    expect(isValidDeck('As')).toBe(false);
    expect(isValidDeck(null)).toBe(false);
  });

  it('shuffledDeck is a valid permutation and uses the given RNG', () => {
    const d = shuffledDeck();
    expect(isValidDeck(d)).toBe(true);
    // RNG always returning 0 is deterministic
    const a = shuffledDeck(() => 0);
    const b = shuffledDeck(() => 0);
    expect(a).toEqual(b);
    expect(isValidDeck(a)).toBe(true);
    // identity RNG (j = i) keeps the order
    const calls: number[] = [];
    const id = shuffledDeck((m) => { calls.push(m); return m - 1; });
    expect(id).toEqual(fullDeck());
    expect(calls[0]).toBe(52);
  });

  it('cardName gives Chinese names', () => {
    expect(cardName('As')).toBe('黑桃A');
    expect(cardName('Td')).toBe('方块10');
    expect(cardName('Kh')).toBe('红桃K');
    expect(cardName('2c')).toBe('梅花2');
    expect(cardName('9s')).toBe('黑桃9');
  });
});
