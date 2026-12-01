import { describe, it, expect } from 'vitest';
import { Hand, type HandPlayer, type HandResult } from '../../src/poker/hand.js';
import { fullDeck, isValidDeck } from '../../src/poker/cards.js';

/**
 * Build a deck so that the i-th seat in deal order (starting from SB clockwise) receives holes[i],
 * and the board is `board` (5 cards). Burns and the rest are filled with unused cards.
 */
function makeDeck(holes: string[][], board: string[]): string[] {
  const n = holes.length;
  const used = new Set<string>([...holes.flat(), ...board]);
  const rest = fullDeck().filter((c) => !used.has(c));
  const deck: string[] = new Array(52);
  holes.forEach((h, i) => { deck[i] = h[0]!; deck[n + i] = h[1]!; });
  const b = 2 * n;
  deck[b + 1] = board[0]!; deck[b + 2] = board[1]!; deck[b + 3] = board[2]!;
  deck[b + 5] = board[3]!; deck[b + 7] = board[4]!;
  for (let i = 0; i < 52; i++) if (deck[i] === undefined) deck[i] = rest.shift()!;
  expect(isValidDeck(deck)).toBe(true);
  return deck;
}

const players = (...stacks: Array<[number, number]>): HandPlayer[] => stacks.map(([seat, stack]) => ({ seat, stack }));

function sumDelta(r: HandResult | null): number {
  expect(r).not.toBeNull();
  return r!.players.reduce((s, p) => s + p.delta, 0);
}
const pr = (r: HandResult | null, seat: number) => r!.players.find((p) => p.seat === seat)!;

function ok(h: Hand, seat: number, type: 'fold' | 'check' | 'call' | 'raise' | 'allin', amount?: number) {
  const res = h.act(seat, amount === undefined ? { type } : { type, amount });
  expect(res).toEqual({ ok: true });
}

describe('Hand: positions and blinds', () => {
  it('three-handed 5/10: SB after dealer, BB after SB, UTG first', () => {
    const h = new Hand({ players: players([8, 1000], [2, 1000], [5, 1000]), dealerSeat: 8, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    expect([h.dealerSeat, h.sbSeat, h.bbSeat]).toEqual([8, 2, 5]);
    expect(h.stage).toBe('preflop');
    expect(h.toAct).toBe(8);
    expect(h.streetBet(2)).toBe(5);
    expect(h.streetBet(5)).toBe(10);
    expect(h.stack(2)).toBe(995);
    expect(h.stack(5)).toBe(990);
    expect(h.totalPot()).toBe(15);
    expect(h.events.slice(0, 2)).toEqual([
      { kind: 'blind', seat: 2, amount: 5, allIn: false },
      { kind: 'blind', seat: 5, amount: 10, allIn: false },
    ]);
    expect(h.options(8)).toEqual({ canCheck: false, callAmount: 10, minRaiseTo: 20, maxRaiseTo: 1000, allInAmount: 1000 });
    expect(h.options(2)).toBeNull();
    expect(h.status(3)).toBeNull();
    expect(h.holeCards(3)).toBeNull();
  });

  it('wraps around 9 -> 1', () => {
    const h = new Hand({ players: players([9, 100], [1, 100], [4, 100]), dealerSeat: 4, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    expect([h.sbSeat, h.bbSeat, h.toAct]).toEqual([9, 1, 4]);
  });

  it('heads-up: dealer posts SB and acts first preflop, BB first postflop', () => {
    const h = new Hand({ players: players([3, 1000], [7, 1000]), dealerSeat: 7, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    expect([h.sbSeat, h.bbSeat, h.toAct]).toEqual([7, 3, 7]);
    expect(h.options(7)).toMatchObject({ callAmount: 5, canCheck: false });
    ok(h, 7, 'call');
    expect(h.toAct).toBe(3);
    expect(h.options(3)).toMatchObject({ canCheck: true, callAmount: 0, minRaiseTo: 20 });
    ok(h, 3, 'check');
    expect(h.stage).toBe('flop');
    expect(h.toAct).toBe(3);
    // heads-up deal order starts at SB = dealer
    const d = fullDeck();
    expect(h.holeCards(7)).toEqual([d[0], d[2]]);
    expect(h.holeCards(3)).toEqual([d[1], d[3]]);
  });

  it('rejects bad configuration', () => {
    const base = { smallBlind: 5, bigBlind: 10, deck: fullDeck() };
    expect(() => new Hand({ ...base, players: players([1, 100]), dealerSeat: 1 })).toThrow();
    expect(() => new Hand({ ...base, players: players([1, 100], [2, 100]), dealerSeat: 3 })).toThrow();
    expect(() => new Hand({ ...base, players: players([1, 100], [1, 100]), dealerSeat: 1 })).toThrow();
    expect(() => new Hand({ ...base, players: players([1, 0], [2, 100]), dealerSeat: 1 })).toThrow();
    expect(() => new Hand({ ...base, players: players([1, 100], [2, 100]), dealerSeat: 1, deck: fullDeck().slice(1) })).toThrow();
  });
});

describe('Hand: dealing', () => {
  it('deals from SB clockwise, two rounds, then burn+flop, burn+turn, burn+river', () => {
    const d = fullDeck();
    const h = new Hand({ players: players([2, 1000], [5, 1000], [8, 1000]), dealerSeat: 8, smallBlind: 5, bigBlind: 10, deck: d });
    expect(h.holeCards(2)).toEqual([d[0], d[3]]);
    expect(h.holeCards(5)).toEqual([d[1], d[4]]);
    expect(h.holeCards(8)).toEqual([d[2], d[5]]);
    expect(h.board).toEqual([]);
    ok(h, 8, 'call'); ok(h, 2, 'call'); ok(h, 5, 'check');
    expect(h.board).toEqual([d[7], d[8], d[9]]);
    expect(h.events.at(-1)).toEqual({ kind: 'stage', stage: 'flop', board: [d[7], d[8], d[9]] });
    expect(h.toAct).toBe(2);
    ok(h, 2, 'check'); ok(h, 5, 'check'); ok(h, 8, 'check');
    expect(h.board).toEqual([d[7], d[8], d[9], d[11]]);
    ok(h, 2, 'check'); ok(h, 5, 'check'); ok(h, 8, 'check');
    expect(h.board).toEqual([d[7], d[8], d[9], d[11], d[13]]);
  });
});

describe('Hand: full hands', () => {
  it('plays four streets with check/call/raise; better hand wins at showdown', () => {
    // seats 1,2,3; dealer 1 -> SB 2, BB 3, UTG 1
    const deck = makeDeck([['Ah', 'Kh'] /*2*/, ['2c', '7d'] /*3*/, ['Qs', 'Qd'] /*1*/], ['As', '9c', '4d', '8h', '3s']);
    const h = new Hand({ players: players([1, 1000], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    expect(h.toAct).toBe(1);
    ok(h, 1, 'raise', 30);
    expect(h.events.at(-1)).toEqual({ kind: 'action', seat: 1, type: 'raise', amount: 30, toTotal: 30 });
    ok(h, 2, 'call');
    expect(h.events.at(-1)).toEqual({ kind: 'action', seat: 2, type: 'call', amount: 25, toTotal: 30 });
    ok(h, 3, 'fold');
    expect(h.stage).toBe('flop');
    expect(h.toAct).toBe(2);
    ok(h, 2, 'raise', 40); // bet
    expect(h.options(1)).toEqual({ canCheck: false, callAmount: 40, minRaiseTo: 80, maxRaiseTo: 970, allInAmount: 970 });
    ok(h, 1, 'call');
    expect(h.stage).toBe('turn');
    ok(h, 2, 'check'); ok(h, 1, 'check');
    expect(h.stage).toBe('river');
    ok(h, 2, 'raise', 100); ok(h, 1, 'call');
    expect(h.stage).toBe('complete');
    expect(h.toAct).toBeNull();
    expect(h.events.at(-1)).toEqual({ kind: 'stage', stage: 'showdown', board: ['As', '9c', '4d', '8h', '3s'] });
    const r = h.result!;
    expect(r.pots).toEqual([{ amount: 350, eligibleSeats: [1, 2], winners: [2] }]);
    expect(pr(r, 2)).toEqual({ seat: 2, invested: 170, won: 350, delta: 180, handName: '一对 A', showCards: true });
    expect(pr(r, 1)).toEqual({ seat: 1, invested: 170, won: 0, delta: -170, handName: '一对 Q', showCards: true });
    expect(pr(r, 3)).toEqual({ seat: 3, invested: 10, won: 0, delta: -10, handName: null, showCards: false });
    expect(r.winners).toEqual([{ seat: 2, amount: 350, handName: '一对 A' }]);
    expect(sumDelta(r)).toBe(0);
  });

  it('identical hands split the pot; odd chip to first winner clockwise after dealer', () => {
    // seats 1,2,3 dealer 1: SB 2 folds 5, seats 1 and 3 play the board -> 25 split 13/12
    const deck = makeDeck([['2c', '3d'], ['4c', '5d'], ['6c', '7d']], ['As', 'Ks', 'Qs', 'Js', 'Ts']);
    const h = new Hand({ players: players([1, 100], [2, 100], [3, 100]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 1, 'call'); ok(h, 2, 'fold'); ok(h, 3, 'check');
    for (let i = 0; i < 3; i++) { ok(h, 3, 'check'); ok(h, 1, 'check'); }
    const r = h.result!;
    expect(r.pots).toEqual([{ amount: 25, eligibleSeats: [1, 3], winners: [1, 3] }]);
    expect(pr(r, 3).won).toBe(13);
    expect(pr(r, 1).won).toBe(12);
    expect(pr(r, 1).handName).toBe('皇家同花顺');
    expect(r.winners).toEqual([{ seat: 1, amount: 12, handName: '皇家同花顺' }, { seat: 3, amount: 13, handName: '皇家同花顺' }]);
    expect(sumDelta(r)).toBe(0);
  });

  it('everyone else folds: winner takes pot, no showdown, uncalled bet returned', () => {
    const h = new Hand({ players: players([1, 1000], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    ok(h, 1, 'raise', 50); ok(h, 2, 'fold'); ok(h, 3, 'fold');
    expect(h.stage).toBe('complete');
    expect(h.events.some((e) => e.kind === 'stage')).toBe(false);
    const r = h.result!;
    expect(pr(r, 1)).toEqual({ seat: 1, invested: 50, won: 65, delta: 15, handName: null, showCards: false });
    expect(r.winners).toEqual([{ seat: 1, amount: 65, handName: null }]);
    expect(r.pots.reduce((s, p) => s + p.amount, 0)).toBe(65);
    expect(r.players.every((p) => !p.showCards && p.handName === null)).toBe(true);
    expect(sumDelta(r)).toBe(0);
  });

  it('uncalled all-in excess goes back to the bigger stack at showdown', () => {
    const deck = makeDeck([['2c', '7d'] /*7 SB*/, ['Ah', 'Ad'] /*3*/], ['Ks', '9c', '4d', '8h', '3s']);
    const h = new Hand({ players: players([3, 300], [7, 1000]), dealerSeat: 7, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 7, 'allin');
    expect(h.status(7)).toBe('all-in');
    expect(h.options(3)).toEqual({ canCheck: false, callAmount: 290, minRaiseTo: 0, maxRaiseTo: 0, allInAmount: 290 });
    ok(h, 3, 'call');
    expect(h.stage).toBe('complete');
    expect(h.board).toHaveLength(5);
    expect(h.events.filter((e) => e.kind === 'stage').map((e) => (e as { stage: string }).stage)).toEqual(['flop', 'turn', 'river', 'showdown']);
    const r = h.result!;
    expect(r.pots).toEqual([
      { amount: 600, eligibleSeats: [3, 7], winners: [3] },
      { amount: 700, eligibleSeats: [7], winners: [7] },
    ]);
    expect(pr(r, 7)).toMatchObject({ invested: 1000, won: 700, delta: -300 });
    expect(pr(r, 3)).toMatchObject({ invested: 300, won: 600, delta: 300 });
    expect(sumDelta(r)).toBe(0);
  });

  it('short-stacked big blind posts all-in; others still owe the full big blind', () => {
    const deck = makeDeck([['Ah', 'Kh'] /*2 SB*/, ['2c', '2d'] /*3 BB*/, ['Qs', 'Jd'] /*1*/], ['2s', '9c', '4d', '8h', '3s']);
    const h = new Hand({ players: players([1, 1000], [2, 1000], [3, 4]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    expect(h.events[1]).toEqual({ kind: 'blind', seat: 3, amount: 4, allIn: true });
    expect(h.status(3)).toBe('all-in');
    expect(h.options(1)).toMatchObject({ callAmount: 10, minRaiseTo: 20 });
    ok(h, 1, 'call'); ok(h, 2, 'call');
    expect(h.stage).toBe('flop');
    expect(h.pots()).toEqual([{ amount: 12, eligibleSeats: [1, 2, 3] }, { amount: 12, eligibleSeats: [1, 2] }]);
    for (let i = 0; i < 3; i++) { ok(h, 2, 'check'); ok(h, 1, 'check'); }
    const r = h.result!;
    expect(r.pots).toEqual([
      { amount: 12, eligibleSeats: [1, 2, 3], winners: [3] },
      { amount: 12, eligibleSeats: [1, 2], winners: [2] },
    ]);
    expect(pr(r, 3)).toMatchObject({ won: 12, delta: 8, handName: '三条 2' });
    expect(sumDelta(r)).toBe(0);
  });

  it('short small blind all-in heads-up: board runs out without further action', () => {
    const h = new Hand({ players: players([1, 3], [2, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    expect(h.events[0]).toEqual({ kind: 'blind', seat: 1, amount: 3, allIn: true });
    expect(h.stage).toBe('complete');
    expect(h.board).toHaveLength(5);
    const r = h.result!;
    expect(r.pots.reduce((s, p) => s + p.amount, 0)).toBe(13);
    expect(pr(r, 2).invested).toBe(10);
    expect(sumDelta(r)).toBe(0);
  });

  it('side pot: short all-in wins main pot, side pot to best of the other two', () => {
    // seats 1,2,3 dealer 1: SB 2, BB 3, UTG 1 (short, 100)
    const deck = makeDeck([['Kh', 'Kd'] /*2*/, ['Qh', 'Qd'] /*3*/, ['Ah', 'Ad'] /*1*/], ['2s', '7c', '9d', 'Jh', '3c']);
    const h = new Hand({ players: players([1, 100], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 1, 'allin');
    ok(h, 2, 'call'); ok(h, 3, 'call');
    expect(h.stage).toBe('flop');
    ok(h, 2, 'raise', 200); ok(h, 3, 'call');
    expect(h.pots()).toEqual([{ amount: 300, eligibleSeats: [1, 2, 3] }, { amount: 400, eligibleSeats: [2, 3] }]);
    ok(h, 2, 'check'); ok(h, 3, 'check');
    ok(h, 2, 'check'); ok(h, 3, 'check');
    const r = h.result!;
    expect(r.pots).toEqual([
      { amount: 300, eligibleSeats: [1, 2, 3], winners: [1] },
      { amount: 400, eligibleSeats: [2, 3], winners: [2] },
    ]);
    expect(pr(r, 1)).toMatchObject({ won: 300, delta: 200, handName: '一对 A', showCards: true });
    expect(pr(r, 2)).toMatchObject({ won: 400, delta: 100 });
    expect(pr(r, 3)).toMatchObject({ won: 0, delta: -300 });
    expect(r.winners).toEqual([{ seat: 1, amount: 300, handName: '一对 A' }, { seat: 2, amount: 400, handName: '一对 K' }]);
    expect(sumDelta(r)).toBe(0);
  });
});

describe('Hand: action validation', () => {
  const three = () => new Hand({ players: players([1, 1000], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });

  it('not-your-turn', () => {
    const h = three();
    expect(h.act(2, { type: 'call' })).toEqual({ ok: false, reason: 'not-your-turn' });
    expect(h.act(9, { type: 'fold' })).toEqual({ ok: false, reason: 'not-your-turn' });
  });

  it('cannot-check facing a bet; nothing-to-call when matched', () => {
    const h = three();
    expect(h.act(1, { type: 'check' })).toEqual({ ok: false, reason: 'cannot-check' });
    ok(h, 1, 'call'); ok(h, 2, 'call');
    expect(h.act(3, { type: 'call' })).toEqual({ ok: false, reason: 'nothing-to-call' });
    ok(h, 3, 'check');
    expect(h.stage).toBe('flop');
    expect(h.act(2, { type: 'call' })).toEqual({ ok: false, reason: 'nothing-to-call' });
  });

  it('min-raise: raise-too-small; re-raise must be at least the last raise increment', () => {
    const h = three();
    expect(h.act(1, { type: 'raise', amount: 15 })).toEqual({ ok: false, reason: 'raise-too-small' });
    expect(h.act(1, { type: 'raise' })).toEqual({ ok: false, reason: 'raise-too-small' });
    ok(h, 1, 'raise', 35); // increment 25
    expect(h.options(2)).toMatchObject({ minRaiseTo: 60, callAmount: 30 });
    expect(h.act(2, { type: 'raise', amount: 59 })).toEqual({ ok: false, reason: 'raise-too-small' });
    ok(h, 2, 'raise', 60);
    // BB option: after flop, min bet is the big blind
    ok(h, 3, 'fold'); ok(h, 1, 'call');
    expect(h.options(2)).toMatchObject({ canCheck: true, minRaiseTo: 10 });
    expect(h.act(2, { type: 'raise', amount: 9 })).toEqual({ ok: false, reason: 'raise-too-small' });
  });

  it('raise-exceeds-stack; raise to exactly the stack is an all-in', () => {
    const h = three();
    expect(h.act(1, { type: 'raise', amount: 1001 })).toEqual({ ok: false, reason: 'raise-exceeds-stack' });
    ok(h, 1, 'raise', 1000);
    expect(h.status(1)).toBe('all-in');
    expect(h.stack(1)).toBe(0);
  });

  it('short stack may raise all-in below min-raise', () => {
    const h = new Hand({ players: players([1, 15], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    expect(h.options(1)).toEqual({ canCheck: false, callAmount: 10, minRaiseTo: 15, maxRaiseTo: 15, allInAmount: 15 });
    ok(h, 1, 'raise', 15);
    expect(h.status(1)).toBe('all-in');
    // incomplete raise: min-raise for SB (has not acted yet) is still 15 + 10
    expect(h.options(2)).toMatchObject({ callAmount: 10, minRaiseTo: 25 });
  });

  it('incomplete all-in raise does not reopen betting for players who already acted', () => {
    // UTG 1 raises to 20, SB 2 calls, BB 3 (25 total) shoves for +5 (incomplete)
    const h = new Hand({ players: players([1, 1000], [2, 1000], [3, 25]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    ok(h, 1, 'raise', 20); ok(h, 2, 'call'); ok(h, 3, 'allin');
    expect(h.status(3)).toBe('all-in');
    expect(h.toAct).toBe(1);
    expect(h.options(1)).toEqual({ canCheck: false, callAmount: 5, minRaiseTo: 0, maxRaiseTo: 0, allInAmount: 980 });
    expect(h.act(1, { type: 'raise', amount: 100 })).toEqual({ ok: false, reason: 'betting-closed' });
    expect(h.act(1, { type: 'allin' })).toEqual({ ok: false, reason: 'betting-closed' });
    ok(h, 1, 'call');
    expect(h.act(2, { type: 'raise', amount: 100 })).toEqual({ ok: false, reason: 'betting-closed' });
    ok(h, 2, 'call');
    expect(h.stage).toBe('flop');
  });

  it('a full raise reopens betting for players who already acted', () => {
    const h = new Hand({ players: players([1, 1000], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    ok(h, 1, 'call'); ok(h, 2, 'call'); ok(h, 3, 'raise', 20);
    expect(h.options(1)).toMatchObject({ minRaiseTo: 30, maxRaiseTo: 1000 });
    ok(h, 1, 'raise', 30);
  });

  it('two incomplete all-in raises adding up to a full raise reopen betting', () => {
    // seats 1..4, dealer 1: SB 2, BB 3, UTG 4
    const h = new Hand({ players: players([1, 26], [2, 32], [3, 1000], [4, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    ok(h, 4, 'raise', 20); ok(h, 1, 'allin'); ok(h, 2, 'allin');
    expect(h.options(3)).toMatchObject({ callAmount: 22, minRaiseTo: 42 });
    ok(h, 3, 'call');
    expect(h.options(4)).toMatchObject({ callAmount: 12, minRaiseTo: 42, maxRaiseTo: 1000 });
    ok(h, 4, 'raise', 42);
  });

  it('allin acting as a call when stack <= call amount is allowed even when betting is closed', () => {
    const h = new Hand({ players: players([1, 1000], [2, 22], [3, 25]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    ok(h, 1, 'raise', 20); ok(h, 2, 'call'); ok(h, 3, 'allin');
    ok(h, 1, 'call');
    expect(h.options(2)).toEqual({ canCheck: false, callAmount: 2, minRaiseTo: 0, maxRaiseTo: 0, allInAmount: 2 });
    ok(h, 2, 'allin');
    expect(h.status(2)).toBe('all-in');
    expect(h.stage).toBe('complete');
    expect(sumDelta(h.result)).toBe(0);
  });
});

describe('Hand: forced fold and autoAct', () => {
  const three = () => new Hand({ players: players([1, 1000], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });

  it('forced fold of a player who is not to act', () => {
    const h = three();
    h.fold(2);
    expect(h.status(2)).toBe('folded');
    expect(h.toAct).toBe(1);
    expect(h.totalPot()).toBe(15);
    ok(h, 1, 'call');
    expect(h.toAct).toBe(3);
    ok(h, 3, 'check');
    expect(h.stage).toBe('flop');
    expect(h.toAct).toBe(3);
  });

  it('forced fold of the player to act passes the turn on; folding to one completes the hand', () => {
    const h = three();
    h.fold(1);
    expect(h.toAct).toBe(2);
    h.fold(3);
    expect(h.stage).toBe('complete');
    const r = h.result!;
    expect(pr(r, 2)).toMatchObject({ invested: 5, won: 15, delta: 10 });
    expect(sumDelta(r)).toBe(0);
    h.fold(2); // no-op once complete
    expect(h.result).toBe(r);
  });

  it('forced fold removing the last opponent who could act ends betting', () => {
    // seat 1 all-in, seat 2 calls, seat 3 (BB) leaves before acting
    const h = new Hand({ players: players([1, 100], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck: fullDeck() });
    ok(h, 1, 'allin'); ok(h, 2, 'call');
    expect(h.toAct).toBe(3);
    h.fold(3);
    expect(h.stage).toBe('complete');
    expect(sumDelta(h.result)).toBe(0);
  });

  it('autoAct folds when facing a bet and checks when allowed', () => {
    const h = three();
    expect(h.autoAct()).toBe('auto-fold');
    expect(h.status(1)).toBe('folded');
    ok(h, 2, 'call');
    expect(h.autoAct()).toBe('auto-check');
    expect(h.stage).toBe('flop');
    expect(h.events.at(-2)).toEqual({ kind: 'action', seat: 3, type: 'check', amount: 0, toTotal: 10 });
    ok(h, 2, 'raise', 10);
    expect(h.autoAct()).toBe('auto-fold');
    expect(h.stage).toBe('complete');
    expect(h.autoAct()).toBeNull();
    expect(sumDelta(h.result)).toBe(0);
  });
});

describe('Hand: randomized property', () => {
  it('300 random hands terminate with zero-sum deltas and no negative stacks', () => {
    let seed = 12345;
    const rnd = (m: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % m; };
    for (let iter = 0; iter < 300; iter++) {
      const n = 2 + rnd(8);
      const seats = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => rnd(3) - 1).slice(0, n);
      const ps = seats.map((seat) => ({ seat, stack: 1 + rnd(2000) }));
      const deck = fullDeck();
      for (let i = 51; i > 0; i--) { const j = rnd(i + 1); [deck[i], deck[j]] = [deck[j]!, deck[i]!]; }
      const h = new Hand({ players: ps, dealerSeat: seats[rnd(n)]!, smallBlind: 5, bigBlind: 10, deck });
      const total = ps.reduce((s, p) => s + p.stack, 0);
      let steps = 0;
      while (h.stage !== 'complete') {
        expect(++steps).toBeLessThan(500);
        for (const p of ps) expect(h.stack(p.seat)).toBeGreaterThanOrEqual(0);
        expect(ps.reduce((s, p) => s + h.stack(p.seat), 0) + h.totalPot()).toBe(total);
        const seat = h.toAct!;
        expect(seat).not.toBeNull();
        const o = h.options(seat)!;
        const roll = rnd(100);
        if (roll < 3) { h.fold(seats[rnd(n)]!); continue; }
        if (roll < 6) { h.autoAct(); continue; }
        let res;
        if (roll < 15) res = h.act(seat, { type: 'fold' });
        else if (roll < 50) res = h.act(seat, { type: o.canCheck ? 'check' : 'call' });
        else if (roll < 80 && o.maxRaiseTo > 0) res = h.act(seat, { type: 'raise', amount: o.minRaiseTo + rnd(o.maxRaiseTo - o.minRaiseTo + 1) });
        else if (roll < 90) res = h.act(seat, { type: 'allin' });
        else res = h.act(seat, { type: o.canCheck ? 'check' : 'call' });
        if (!res.ok) {
          expect(res.reason).toBe('betting-closed');
          res = h.act(seat, { type: o.canCheck ? 'check' : 'call' });
        }
        expect(res).toEqual({ ok: true });
      }
      const r = h.result!;
      expect(sumDelta(r)).toBe(0);
      expect(r.players).toHaveLength(n);
      for (const p of r.players) {
        expect(h.stack(p.seat)).toBeGreaterThanOrEqual(0);
        expect(h.stack(p.seat) + p.won).toBeGreaterThanOrEqual(0);
        expect(p.invested).toBe(h.invested(p.seat));
      }
      expect(r.pots.reduce((s, p) => s + p.amount, 0)).toBe(r.players.reduce((s, p) => s + p.invested, 0));
      expect(r.winners.reduce((s, w) => s + w.amount, 0)).toBe(r.pots.reduce((s, p) => s + p.amount, 0));
    }
  });
});

describe('Hand: leaving while all-in (FR-070)', () => {
  it('a forced fold of an all-in player forfeits their chips even with the best hand', () => {
    // 座位 1 庄家，2 小盲，3 大盲；1 号短码全下，拿 AA；2、3 继续下注
    const deck = makeDeck([['Kc', 'Kd'], ['Qc', 'Qd'], ['Ah', 'As']], ['2c', '7d', '9h', '3s', '4c']);
    const h = new Hand({ players: players([1, 100], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 1, 'allin');
    ok(h, 2, 'call');
    ok(h, 3, 'call');
    expect(h.status(1)).toBe('all-in');
    h.fold(1); // 离开牌桌
    expect(h.status(1)).toBe('folded');
    expect(h.stage).not.toBe('complete');
    ok(h, 2, 'check');
    ok(h, 3, 'check');
    for (let i = 0; i < 2; i++) {
      ok(h, 2, 'check');
      ok(h, 3, 'check');
    }
    expect(h.stage).toBe('complete');
    expect(pr(h.result, 1)).toMatchObject({ invested: 100, won: 0, delta: -100, showCards: false });
    expect(h.result!.pots.every((p) => !p.eligibleSeats.includes(1))).toBe(true);
    expect(sumDelta(h.result)).toBe(0);
  });

  it('forced fold of an all-in player leaving one contender ends the hand', () => {
    const deck = makeDeck([['Ah', 'As'], ['7c', '2d']], ['3c', '8d', '9h', 'Js', 'Kc']);
    const h = new Hand({ players: players([1, 1000], [2, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 1, 'raise', 100);
    h.fold(1);
    expect(h.stage).toBe('complete');
    expect(pr(h.result, 2).delta).toBe(100);
  });
});

describe('Hand: per-pot awards (LF-016 verify feedback)', () => {
  it('three-way all-in: main pot, side pot and an uncalled refund are reported separately', () => {
    // dealer 1: SB 2, BB 3, UTG 1. Seat 1 (990) quads A, seat 2 (1000) full house, seat 3 (1010) two pair
    const deck = makeDeck([['7h', '7d'] /*2*/, ['Kh', 'Qd'] /*3*/, ['Ah', 'Ad'] /*1*/], ['As', 'Ac', '7s', 'Kc', '2d']);
    const h = new Hand({ players: players([1, 990], [2, 1000], [3, 1010]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 1, 'allin'); ok(h, 2, 'allin'); ok(h, 3, 'allin');
    expect(h.stage).toBe('complete');
    const r = h.result!;
    expect(r.awards).toEqual([
      { amount: 2970, refund: false, shares: [{ seat: 1, amount: 2970 }] },
      { amount: 20, refund: false, shares: [{ seat: 2, amount: 20 }] },
      { amount: 10, refund: true, shares: [{ seat: 3, amount: 10 }] },
    ]);
    expect(pr(r, 1).handName).toBe('四条 A');
    expect(sumDelta(r)).toBe(0);
  });

  it('a real split reports both shares in the same pot; a folded caller makes the top layer a won pot, not a refund', () => {
    const split = new Hand({
      players: players([1, 1000], [2, 1000]),
      dealerSeat: 1, smallBlind: 5, bigBlind: 10,
      deck: makeDeck([['2c', '3d'], ['4c', '5d']], ['As', 'Ks', 'Qs', 'Js', 'Ts']),
    });
    ok(split, 1, 'call'); ok(split, 2, 'check');
    for (let i = 0; i < 3; i++) { ok(split, 2, 'check'); ok(split, 1, 'check'); }
    expect(split.result!.awards).toEqual([{ amount: 20, refund: false, shares: [{ seat: 2, amount: 10 }, { seat: 1, amount: 10 }] }]);

    // seat 1 short all-in; seat 3 calls the flop bet, then folds to the turn bet: the top layer was contested, so it is won, not refunded
    const deck = makeDeck([['Kh', 'Kd'] /*2*/, ['Qh', 'Qd'] /*3*/, ['Ah', 'Ad'] /*1*/], ['2s', '7c', '9d', 'Jh', '3c']);
    const h = new Hand({ players: players([1, 100], [2, 1000], [3, 1000]), dealerSeat: 1, smallBlind: 5, bigBlind: 10, deck });
    ok(h, 1, 'allin'); ok(h, 2, 'call'); ok(h, 3, 'call');
    ok(h, 2, 'raise', 200); ok(h, 3, 'call');
    ok(h, 2, 'raise', 300); ok(h, 3, 'fold');
    expect(h.stage).toBe('complete');
    const r = h.result!;
    expect(r.awards).toEqual([
      { amount: 300, refund: false, shares: [{ seat: 1, amount: 300 }] },
      { amount: 700, refund: false, shares: [{ seat: 2, amount: 700 }] },
    ]);
    expect(sumDelta(r)).toBe(0);
  });
});
