import { randomInt as cryptoRandomInt } from 'node:crypto';
import type { Card } from '../contract.js';

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';

const SUIT_NAMES: Record<string, string> = { s: '黑桃', h: '红桃', d: '方块', c: '梅花' };

/** All 52 cards in rank-major order (2s 2h 2d 2c 3s ...). */
export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(r + s);
  return deck;
}

function isValidCard(c: unknown): c is Card {
  return typeof c === 'string' && c.length === 2 && RANKS.includes(c[0]!) && SUITS.includes(c[1]!);
}

/** True when `cards` is an array of exactly 52 distinct valid cards. */
export function isValidDeck(cards: unknown): cards is Card[] {
  if (!Array.isArray(cards) || cards.length !== 52) return false;
  const seen = new Set<string>();
  for (const c of cards) {
    if (!isValidCard(c) || seen.has(c)) return false;
    seen.add(c);
  }
  return true;
}

/** Fisher–Yates shuffle of a fresh deck. `randomInt(m)` must return an integer in [0, m). */
export function shuffledDeck(randomInt: (maxExclusive: number) => number = (m) => cryptoRandomInt(m)): Card[] {
  const deck = fullDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const t = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = t;
  }
  return deck;
}

/** Chinese rank word: digits for 2-9, T -> 10, J/Q/K/A unchanged. */
export function rankWord(r: string): string {
  return r === 'T' ? '10' : r;
}

/** Chinese card name, e.g. 'As' -> '黑桃A', 'Td' -> '方块10'. */
export function cardName(c: Card): string {
  return (SUIT_NAMES[c[1]!] ?? '') + rankWord(c[0]!);
}
