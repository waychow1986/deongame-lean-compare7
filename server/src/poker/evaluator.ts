import type { Card } from '../contract.js';
import { RANKS, rankWord } from './cards.js';

export type HandValue = {
  /** 0 high card .. 8 straight flush (royal included) */
  category: number;
  /** lexicographic compare key (ranks 2..14) incl. kickers; compared after category */
  key: number[];
  /** Chinese name */
  name: string;
};

const rankValue = (c: Card): number => RANKS.indexOf(c[0]!) + 2;
const word = (v: number): string => rankWord(RANKS[v - 2]!);

function evaluate5(cards: Card[]): HandValue {
  const values = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((c) => c[1] === cards[0]![1]);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  // groups sorted by count desc, then rank desc
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let straightTop = 0;
  if (groups.length === 5) {
    if (values[0]! - values[4]! === 4) straightTop = values[0]!;
    else if (values[0] === 14 && values[1] === 5 && values[4] === 2) straightTop = 5; // wheel
  }
  const g = groups.map((x) => x[0]);
  if (straightTop && flush) {
    return { category: 8, key: [straightTop], name: straightTop === 14 ? '皇家同花顺' : `同花顺 到 ${word(straightTop)}` };
  }
  if (groups[0]![1] === 4) return { category: 7, key: g, name: `四条 ${word(g[0]!)}` };
  if (groups[0]![1] === 3 && groups[1]![1] === 2) return { category: 6, key: g, name: `葫芦 ${word(g[0]!)} 带 ${word(g[1]!)}` };
  if (flush) return { category: 5, key: values, name: `同花 ${word(values[0]!)} 高` };
  if (straightTop) return { category: 4, key: [straightTop], name: `顺子 到 ${word(straightTop)}` };
  if (groups[0]![1] === 3) return { category: 3, key: g, name: `三条 ${word(g[0]!)}` };
  if (groups[0]![1] === 2 && groups[1]![1] === 2) return { category: 2, key: g, name: `两对 ${word(g[0]!)}、${word(g[1]!)}` };
  if (groups[0]![1] === 2) return { category: 1, key: g, name: `一对 ${word(g[0]!)}` };
  return { category: 0, key: values, name: `高牌 ${word(values[0]!)}` };
}

/** Positive if `a` is better than `b`, negative if worse, 0 on exact tie. */
export function compareValues(a: HandValue, b: HandValue): number {
  if (a.category !== b.category) return a.category - b.category;
  const n = Math.max(a.key.length, b.key.length);
  for (let i = 0; i < n; i++) {
    const d = (a.key[i] ?? 0) - (b.key[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Best 5-card hand out of 5..7 cards (enumerates all 5-card combinations). */
export function evaluate(cards: Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new Error(`evaluate needs 5..7 cards, got ${cards.length}`);
  let best: HandValue | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const v = evaluate5([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]);
            if (!best || compareValues(v, best) > 0) best = v;
          }
  return best!;
}
