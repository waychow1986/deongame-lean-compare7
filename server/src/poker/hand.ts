import type { Card, PokerActionType, PokerIllegalReason } from '../contract.js';
import { isValidDeck } from './cards.js';
import { compareValues, evaluate, type HandValue } from './evaluator.js';

export type HandPlayer = { seat: number /* 1..9 */; stack: number /* >0 */ };
export type HandAction = { type: PokerActionType; amount?: number /* for raise: "raise TO" total of this street */ };
export type HandStage = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'complete';
export type HandEvent =
  | { kind: 'blind'; seat: number; amount: number; allIn: boolean }
  | { kind: 'action'; seat: number; type: PokerActionType; amount: number /* chips put in by this action */; toTotal: number /* street total after */ }
  | { kind: 'stage'; stage: 'flop' | 'turn' | 'river' | 'showdown'; board: Card[] };
export type HandResult = {
  pots: Array<{ amount: number; eligibleSeats: number[]; winners: number[] }>;
  players: Array<{ seat: number; invested: number; won: number; delta: number; handName: string | null; showCards: boolean }>;
  winners: Array<{ seat: number; amount: number; handName: string | null }>;
  /** per pot, in the same order as `pots`: who got how much; `refund` = only the receiver put chips into it (uncalled excess returned) */
  awards: Array<{ amount: number; refund: boolean; shares: Array<{ seat: number; amount: number }> }>;
};
export type HandOptions = { canCheck: boolean; callAmount: number; minRaiseTo: number; maxRaiseTo: number; allInAmount: number };

type PlayerState = {
  seat: number;
  stack: number;
  streetBet: number;
  invested: number;
  status: 'active' | 'folded' | 'all-in';
  hole: [Card, Card];
  /** has taken a voluntary action on the current street */
  acted: boolean;
  /** betting level right after this player's last voluntary action on this street */
  actedLevel: number;
};

/**
 * A single No-Limit Hold'em hand. Mutable state machine: no timers, no I/O.
 * `stack(seat)` is always the starting stack minus chips put in; winnings are reported only in `result`.
 */
export class Hand {
  readonly dealerSeat: number;
  readonly sbSeat: number;
  readonly bbSeat: number;
  stage: HandStage = 'preflop';
  board: Card[] = [];
  toAct: number | null = null;
  events: HandEvent[] = [];
  result: HandResult | null = null;

  private readonly ps: PlayerState[]; // sorted by seat
  private readonly deck: Card[];
  private readonly bigBlind: number;
  private level = 0;
  private lastFullRaise: number;

  constructor(opts: { players: HandPlayer[]; dealerSeat: number; smallBlind: number; bigBlind: number; deck: Card[] }) {
    const { players, dealerSeat, smallBlind, bigBlind, deck } = opts;
    if (players.length < 2 || players.length > 9) throw new Error('Hand needs 2..9 players');
    const sorted = [...players].sort((a, b) => a.seat - b.seat);
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i]!;
      if (!Number.isInteger(p.seat) || p.seat < 1 || p.seat > 9) throw new Error(`invalid seat ${p.seat}`);
      if (i > 0 && sorted[i - 1]!.seat === p.seat) throw new Error(`duplicate seat ${p.seat}`);
      if (!Number.isInteger(p.stack) || p.stack <= 0) throw new Error(`invalid stack for seat ${p.seat}`);
    }
    if (!sorted.some((p) => p.seat === dealerSeat)) throw new Error('dealer must be a participant');
    if (!Number.isInteger(smallBlind) || !Number.isInteger(bigBlind) || smallBlind <= 0 || bigBlind < smallBlind) {
      throw new Error('invalid blinds');
    }
    if (!isValidDeck(deck)) throw new Error('invalid deck');

    this.deck = [...deck];
    this.bigBlind = bigBlind;
    this.lastFullRaise = bigBlind;
    this.dealerSeat = dealerSeat;
    this.ps = sorted.map((p) => ({
      seat: p.seat, stack: p.stack, streetBet: 0, invested: 0, status: 'active', hole: ['', ''], acted: false, actedLevel: 0,
    }));
    const n = this.ps.length;
    const dealerIdx = this.ps.findIndex((p) => p.seat === dealerSeat);
    const sbIdx = n === 2 ? dealerIdx : (dealerIdx + 1) % n;
    const bbIdx = (sbIdx + 1) % n;
    this.sbSeat = this.ps[sbIdx]!.seat;
    this.bbSeat = this.ps[bbIdx]!.seat;

    // Deal: one card each starting from SB clockwise, then a second round.
    for (let r = 0; r < 2; r++) {
      for (let j = 0; j < n; j++) this.ps[(sbIdx + j) % n]!.hole[r] = this.deck[r * n + j]!;
    }

    this.postBlind(this.ps[sbIdx]!, smallBlind);
    this.postBlind(this.ps[bbIdx]!, bigBlind);
    this.level = Math.max(bigBlind, ...this.ps.map((p) => p.streetBet));
    this.advance(this.bbSeat, false);
  }

  // ---------- queries ----------

  holeCards(seat: number): [Card, Card] | null {
    const p = this.find(seat);
    return p ? [p.hole[0], p.hole[1]] : null;
  }
  stack(seat: number): number {
    return this.find(seat)?.stack ?? 0;
  }
  streetBet(seat: number): number {
    return this.find(seat)?.streetBet ?? 0;
  }
  invested(seat: number): number {
    return this.find(seat)?.invested ?? 0;
  }
  status(seat: number): 'active' | 'folded' | 'all-in' | null {
    return this.find(seat)?.status ?? null;
  }
  totalPot(): number {
    return this.ps.reduce((s, p) => s + p.invested, 0);
  }
  pots(): Array<{ amount: number; eligibleSeats: number[] }> {
    return this.layerPots().map(({ amount, eligibleSeats }) => ({ amount, eligibleSeats }));
  }

  options(seat: number): HandOptions | null {
    if (this.toAct !== seat || this.stage === 'complete') return null;
    const p = this.find(seat)!;
    const toCall = this.level - p.streetBet;
    const callAmount = Math.min(toCall, p.stack);
    const allInTo = p.streetBet + p.stack;
    let minRaiseTo = 0;
    let maxRaiseTo = 0;
    if (this.mayRaise(p) && allInTo > this.level) {
      maxRaiseTo = allInTo;
      minRaiseTo = Math.min(this.level + this.lastFullRaise, allInTo);
    }
    return { canCheck: toCall === 0, callAmount, minRaiseTo, maxRaiseTo, allInAmount: p.stack };
  }

  // ---------- actions ----------

  act(seat: number, action: HandAction): { ok: true } | { ok: false; reason: 'not-your-turn' | PokerIllegalReason } {
    if (this.stage === 'complete' || this.toAct !== seat) return { ok: false, reason: 'not-your-turn' };
    const p = this.find(seat)!;
    const toCall = this.level - p.streetBet;
    switch (action.type) {
      case 'fold':
        p.status = 'folded';
        this.log(p, 'fold', 0);
        break;
      case 'check':
        if (toCall > 0) return { ok: false, reason: 'cannot-check' };
        this.log(p, 'check', 0);
        break;
      case 'call': {
        if (toCall <= 0) return { ok: false, reason: 'nothing-to-call' };
        const amt = Math.min(toCall, p.stack);
        this.put(p, amt);
        this.log(p, 'call', amt);
        break;
      }
      case 'raise': {
        const o = this.options(seat)!;
        const to = action.amount;
        if (!this.mayRaise(p)) return { ok: false, reason: 'betting-closed' };
        if (typeof to !== 'number' || !Number.isInteger(to)) return { ok: false, reason: 'raise-too-small' };
        if (o.maxRaiseTo === 0 || to > o.maxRaiseTo) return { ok: false, reason: 'raise-exceeds-stack' };
        if (to < o.minRaiseTo) return { ok: false, reason: 'raise-too-small' };
        const amt = to - p.streetBet;
        this.put(p, amt);
        this.raiseTo(to);
        this.log(p, 'raise', amt);
        break;
      }
      case 'allin': {
        if (p.stack > toCall && !this.mayRaise(p)) return { ok: false, reason: 'betting-closed' };
        const amt = p.stack;
        this.put(p, amt);
        if (p.streetBet > this.level) this.raiseTo(p.streetBet);
        this.log(p, 'allin', amt);
        break;
      }
      default:
        return { ok: false, reason: 'not-your-turn' };
    }
    if (p.status !== 'folded') {
      p.acted = true;
      p.actedLevel = this.level;
    }
    this.advance(seat, false);
    return { ok: true };
  }

  /** Forced fold (player left; all-in players forfeit too). No-op if not in hand, already folded, or hand complete. */
  fold(seat: number): void {
    const p = this.find(seat);
    // 离开牌桌视为本手弃牌（FR-070）：全下的玩家同样放弃底池
    if (!p || (p.status !== 'active' && p.status !== 'all-in') || this.stage === 'complete') return;
    p.status = 'folded';
    this.log(p, 'fold', 0);
    const wasTurn = this.toAct === seat;
    this.advance(wasTurn ? seat : (this.toAct ?? seat), !wasTurn);
  }

  /** Timeout for the player to act: check if allowed, else fold. */
  autoAct(): 'auto-check' | 'auto-fold' | null {
    if (this.toAct === null || this.stage === 'complete') return null;
    const seat = this.toAct;
    const p = this.find(seat)!;
    if (p.streetBet >= this.level) {
      this.act(seat, { type: 'check' });
      return 'auto-check';
    }
    this.act(seat, { type: 'fold' });
    return 'auto-fold';
  }

  // ---------- internals ----------

  private find(seat: number): PlayerState | undefined {
    return this.ps.find((p) => p.seat === seat);
  }

  private postBlind(p: PlayerState, blind: number): void {
    const amt = Math.min(blind, p.stack);
    this.put(p, amt);
    this.events.push({ kind: 'blind', seat: p.seat, amount: amt, allIn: p.status === 'all-in' });
  }

  private put(p: PlayerState, amt: number): void {
    p.stack -= amt;
    p.streetBet += amt;
    p.invested += amt;
    if (p.stack === 0) p.status = 'all-in';
  }

  private raiseTo(to: number): void {
    const inc = to - this.level;
    if (inc >= this.lastFullRaise) this.lastFullRaise = inc;
    this.level = to;
  }

  private log(p: PlayerState, type: PokerActionType, amount: number): void {
    this.events.push({ kind: 'action', seat: p.seat, type, amount, toTotal: p.streetBet });
  }

  /** Betting is open for a player who has not acted yet, or who has since faced a cumulative full raise. */
  private mayRaise(p: PlayerState): boolean {
    return !p.acted || this.level - p.actedLevel >= this.lastFullRaise;
  }

  private needsToAct(p: PlayerState, activeCount: number): boolean {
    if (p.status !== 'active') return false;
    if (activeCount >= 2) return !p.acted || p.streetBet < this.level;
    // sole player able to act: only if someone else has put in more on this street
    const maxOther = Math.max(0, ...this.ps.filter((q) => q !== p && q.status !== 'folded').map((q) => q.streetBet));
    return p.streetBet < maxOther;
  }

  /** Choose next player to act clockwise from `fromSeat` (inclusive or not); end street / hand as needed. */
  private advance(fromSeat: number, inclusive: boolean): void {
    if (this.ps.filter((p) => p.status !== 'folded').length === 1) {
      this.finish(false);
      return;
    }
    const activeCount = this.ps.filter((p) => p.status === 'active').length;
    const n = this.ps.length;
    let idx = this.ps.findIndex((p) => p.seat === fromSeat);
    for (let k = inclusive ? 0 : 1; k <= n; k++) {
      const p = this.ps[(idx + k) % n]!;
      if (this.needsToAct(p, activeCount)) {
        this.toAct = p.seat;
        return;
      }
    }
    // betting round over
    this.toAct = null;
    while (this.stage !== 'river') {
      this.nextStreet();
      if (activeCount >= 2) {
        idx = this.ps.findIndex((p) => p.seat === this.dealerSeat);
        for (let k = 1; k <= n; k++) {
          const p = this.ps[(idx + k) % n]!;
          if (p.status === 'active') {
            this.toAct = p.seat;
            return;
          }
        }
      }
    }
    this.finish(true);
  }

  private nextStreet(): void {
    const n = this.ps.length;
    const b = 2 * n;
    let stage: 'flop' | 'turn' | 'river';
    if (this.stage === 'preflop') {
      stage = 'flop';
      this.board = [this.deck[b + 1]!, this.deck[b + 2]!, this.deck[b + 3]!];
    } else if (this.stage === 'flop') {
      stage = 'turn';
      this.board = [...this.board, this.deck[b + 5]!];
    } else {
      stage = 'river';
      this.board = [...this.board, this.deck[b + 7]!];
    }
    this.stage = stage;
    for (const p of this.ps) {
      p.streetBet = 0;
      p.acted = false;
      p.actedLevel = 0;
    }
    this.level = 0;
    this.lastFullRaise = this.bigBlind;
    this.events.push({ kind: 'stage', stage, board: [...this.board] });
  }

  /**
   * Pot layering by total investment. Non-folded all-in players cap a layer at their investment;
   * active players are uncapped. Folded chips are included but folded players are never eligible.
   */
  private layerPots(): Array<{ amount: number; eligibleSeats: number[]; contributors: number[] }> {
    const live = this.ps.filter((p) => p.status !== 'folded');
    const cap = (p: PlayerState) => (p.status === 'all-in' ? p.invested : Infinity);
    const levels = [...new Set(live.map(cap))].sort((a, b) => a - b);
    const pots: Array<{ amount: number; eligibleSeats: number[]; contributors: number[] }> = [];
    let prev = 0;
    for (const L of levels) {
      const amount = this.ps.reduce((s, p) => s + Math.min(p.invested, L) - Math.min(p.invested, prev), 0);
      const eligibleSeats = live.filter((p) => cap(p) >= L).map((p) => p.seat);
      const contributors = this.ps.filter((p) => p.invested > prev).map((p) => p.seat);
      if (amount > 0) pots.push({ amount, eligibleSeats, contributors });
      prev = L;
    }
    // chips above the highest live cap (only possible from folded players when no live player is uncapped)
    const leftover = this.totalPot() - pots.reduce((s, p) => s + p.amount, 0);
    if (leftover > 0) {
      const top = levels.length > 0 ? levels[levels.length - 1]! : 0;
      const extra = this.ps.filter((p) => p.invested > top).map((p) => p.seat);
      const last = pots[pots.length - 1];
      if (last) {
        last.amount += leftover;
        last.contributors = [...new Set([...last.contributors, ...extra])];
      } else pots.push({ amount: leftover, eligibleSeats: live.map((p) => p.seat), contributors: extra });
    }
    return pots;
  }

  private finish(showdown: boolean): void {
    this.toAct = null;
    const live = this.ps.filter((p) => p.status !== 'folded');
    const values = new Map<number, HandValue>();
    if (showdown) {
      this.stage = 'showdown';
      this.events.push({ kind: 'stage', stage: 'showdown', board: [...this.board] });
      for (const p of live) values.set(p.seat, evaluate([...p.hole, ...this.board]));
    }
    // odd-chip order: seats clockwise starting after the dealer
    const n = this.ps.length;
    const dIdx = this.ps.findIndex((p) => p.seat === this.dealerSeat);
    const order = new Map<number, number>();
    for (let k = 1; k <= n; k++) order.set(this.ps[(dIdx + k) % n]!.seat, k);

    const won = new Map<number, number>(this.ps.map((p) => [p.seat, 0]));
    const awards: HandResult['awards'] = [];
    const pots = this.layerPots().map((pot) => {
      let winners: number[];
      if (!showdown) {
        winners = [...pot.eligibleSeats];
      } else {
        winners = [];
        let best: HandValue | null = null;
        for (const s of pot.eligibleSeats) {
          const v = values.get(s)!;
          const c = best ? compareValues(v, best) : 1;
          if (c > 0) {
            best = v;
            winners = [s];
          } else if (c === 0) winners.push(s);
        }
      }
      const share = Math.floor(pot.amount / winners.length);
      let odd = pot.amount - share * winners.length;
      const shares: Array<{ seat: number; amount: number }> = [];
      for (const s of [...winners].sort((a, b) => order.get(a)! - order.get(b)!)) {
        const amt = share + (odd > 0 ? 1 : 0);
        won.set(s, won.get(s)! + amt);
        shares.push({ seat: s, amount: amt });
        if (odd > 0) odd--;
      }
      const refund = winners.length === 1 && pot.contributors.length === 1 && pot.contributors[0] === winners[0];
      awards.push({ amount: pot.amount, refund, shares });
      return { amount: pot.amount, eligibleSeats: pot.eligibleSeats, winners };
    });

    const handName = (seat: number) => values.get(seat)?.name ?? null;
    this.result = {
      pots,
      players: this.ps.map((p) => ({
        seat: p.seat,
        invested: p.invested,
        won: won.get(p.seat)!,
        delta: won.get(p.seat)! - p.invested,
        handName: handName(p.seat),
        showCards: values.has(p.seat),
      })),
      winners: this.ps
        .filter((p) => won.get(p.seat)! > 0)
        .map((p) => ({ seat: p.seat, amount: won.get(p.seat)!, handName: handName(p.seat) })),
      awards,
    };
    this.stage = 'complete';
  }
}
