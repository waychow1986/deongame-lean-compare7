import { randomInt, randomUUID } from 'node:crypto';
import type { PokerActionType, PokerIllegalReason, PokerLogKind, PokerView, RoomSummary } from '../contract.js';
import type { Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import type { GameRoom, Member } from '../lobby/rooms.js';
import { settlePokerHand } from '../users/repo.js';
import { cardName, shuffledDeck } from './cards.js';
import { Hand, type HandEvent } from './hand.js';

export const BUY_IN = 1000;
export const SMALL_BLIND = 5;
export const BIG_BLIND = 10;
export const ACTION_MS = 30_000;
export const BETWEEN_HANDS_MS = 5_000;
export const SEATS = 9;
const LOG_LIMIT = 50;

const ILLEGAL_TEXT: Record<PokerIllegalReason, string> = {
  'cannot-check': '现在不能过牌，需要跟注或弃牌',
  'nothing-to-call': '没有需要跟注的筹码',
  'raise-too-small': '加注额小于最小加注额',
  'raise-exceeds-stack': '加注额超过了你的桌上筹码',
  'betting-closed': '本轮不能再加注',
};

type Seat = {
  member: Member;
  stack: number; // 不在手中时的桌上筹码
  waitingNextHand: boolean; // 一手中入座：下一手开始参与（FR-062）
  lastAction: PokerView['seats'][number]['lastAction'];
};

type LastResult = {
  handNo: number;
  winners: Array<{ seat: number; username: string; amount: number; handName: string | null }>;
  pots: NonNullable<PokerView['lastResult']>['pots'];
  deltas: Map<number, { delta: number; before: number | null; after: number | null }>;
  showdown: boolean;
};

export class PokerRoom implements GameRoom {
  readonly game = 'poker' as const;
  readonly kind = 'online' as const;
  readonly createdAt: number;
  name: string;
  private hostUserId: number;
  private members = new Map<number, Member>();
  private seats: Array<Seat | null> = Array.from({ length: SEATS }, () => null);
  private dealerSeat: number | null = null;
  private handNo = 0;
  private hand: Hand | null = null;
  private handId: string | null = null;
  private handUsers = new Map<number, Member>(); // 本手参与者：座位号 → 玩家（离开后仍按投入结算）
  private eventCursor = 0;
  private actTimer: NodeJS.Timeout | null = null;
  private actDeadline: number | null = null;
  private nextHandTimer: NodeJS.Timeout | null = null;
  private nextHandAt: number | null = null;
  private log: PokerView['log'] = [];
  private lastResult: LastResult | null = null;
  private settling: Promise<void> = Promise.resolve();
  private version = 0;
  private disposed = false;

  constructor(
    private readonly ctx: Ctx,
    readonly id: string,
    host: Member,
  ) {
    this.createdAt = ctx.now();
    this.hostUserId = host.userId;
    this.name = `${host.username}的房间`;
    this.members.set(host.userId, host);
    // 开房者自动坐 1 号座并带入 1000（FR-011）
    this.seatPlayer(host, 1);
  }

  // ---------- GameRoom ----------

  memberIds(): number[] {
    return [...this.members.keys()];
  }

  private seatedCount(): number {
    return this.seats.filter(Boolean).length;
  }

  summary(): RoomSummary {
    const n = this.seatedCount();
    const host = this.members.get(this.hostUserId) ?? [...this.members.values()][0];
    const inHand = this.hand !== null;
    return {
      id: this.id,
      game: 'poker',
      kind: 'online',
      name: this.name,
      host: { username: host?.username ?? '', score: host?.score ?? 0 },
      players: n,
      capacity: 9,
      status: n >= SEATS ? 'full' : inHand ? 'poker-playing' : 'poker-waiting',
      joinable: n < SEATS,
      createdAt: this.createdAt,
    };
  }

  join(member: Member): void {
    if (this.seatedCount() >= SEATS) throw new ApiError('ROOM_FULL');
    this.members.set(member.userId, member);
    this.changed();
  }

  async leave(userId: number): Promise<void> {
    if (!this.members.has(userId)) throw new ApiError('NOT_IN_ROOM');
    const seatNo = this.seatOf(userId);
    const member = this.members.get(userId)!;
    if (seatNo !== null) {
      const h = this.hand;
      if (h && !h.result && h.status(seatNo) !== null && h.status(seatNo) !== 'folded') {
        // 一手中离开 = 本手弃牌（FR-070）
        h.fold(seatNo);
        this.seats[seatNo - 1]!.lastAction = { type: 'fold', amount: 0, auto: false };
        this.afterHandChange();
      }
      this.seats[seatNo - 1] = null;
      this.addLog('leave', seatNo, member.username, null, `${member.username} 离开牌桌`);
    }
    this.members.delete(userId);
    this.ctx.registry.unbind(userId, this.id);
    await this.settling;
    if (this.members.size === 0) {
      this.ctx.registry.remove(this.id);
      this.ctx.notify.lobby('poker');
      return;
    }
    if (this.hostUserId === userId) {
      const next = [...this.seats.filter(Boolean).map((s) => s!.member), ...this.members.values()][0];
      this.hostUserId = next.userId;
      this.name = `${next.username}的房间`;
    }
    this.changed();
  }

  presence(_userId: number, _online: boolean): void {
    // 掉线只影响显示；行动仍按 30 秒计时（FR-069、A-08）
    this.changed();
  }

  dispose(): void {
    this.disposed = true;
    if (this.actTimer) clearTimeout(this.actTimer);
    if (this.nextHandTimer) clearTimeout(this.nextHandTimer);
    this.actTimer = null;
    this.nextHandTimer = null;
  }

  settled(): Promise<void> {
    return this.settling;
  }

  // ---------- 操作 ----------

  sit(userId: number, seat: unknown): void {
    const m = this.members.get(userId);
    if (!m) throw new ApiError('NOT_IN_ROOM');
    if (typeof seat !== 'number' || !Number.isInteger(seat) || seat < 1 || seat > SEATS) {
      throw new ApiError('VALIDATION_FAILED', '座位号不合法');
    }
    if (this.seatOf(userId) !== null) throw new ApiError('ALREADY_SEATED');
    if (this.seats[seat - 1]) throw new ApiError('SEAT_TAKEN');
    if (this.seatedCount() >= SEATS) throw new ApiError('ROOM_FULL');
    this.seatPlayer(m, seat);
  }

  action(userId: number, body: unknown): void {
    const seatNo = this.seatOf(userId);
    if (seatNo === null) throw new ApiError('NOT_IN_ROOM', '你还没有入座');
    const b = (body ?? {}) as { type?: unknown; amount?: unknown };
    const types: PokerActionType[] = ['fold', 'check', 'call', 'raise', 'allin'];
    if (typeof b.type !== 'string' || !types.includes(b.type as PokerActionType)) throw new ApiError('VALIDATION_FAILED', '操作不合法');
    const type = b.type as PokerActionType;
    let amount: number | undefined;
    if (type === 'raise') {
      if (typeof b.amount !== 'number' || !Number.isInteger(b.amount) || b.amount <= 0) {
        throw new ApiError('VALIDATION_FAILED', '加注金额不合法');
      }
      amount = b.amount;
    }
    const h = this.hand;
    if (!h || h.result || h.toAct !== seatNo) throw new ApiError('NOT_YOUR_TURN');
    const r = h.act(seatNo, { type, amount });
    if (!r.ok) {
      if (r.reason === 'not-your-turn') throw new ApiError('NOT_YOUR_TURN');
      throw new ApiError('ILLEGAL_ACTION', ILLEGAL_TEXT[r.reason], { reason: r.reason });
    }
    this.afterHandChange();
  }

  // ---------- 内部 ----------

  private seatOf(userId: number): number | null {
    const i = this.seats.findIndex((s) => s?.member.userId === userId);
    return i < 0 ? null : i + 1;
  }

  private seatPlayer(m: Member, seat: number): void {
    const inHand = this.hand !== null && this.hand.result === null;
    this.seats[seat - 1] = { member: m, stack: BUY_IN, waitingNextHand: inHand, lastAction: null };
    this.addLog('join', seat, m.username, BUY_IN, `${m.username} 入座 ${seat} 号座，带入 ${BUY_IN}`);
    this.changed();
    this.maybeStartHand();
  }

  private maybeStartHand(): void {
    if (this.disposed || this.nextHandTimer || (this.hand && !this.hand.result)) return;
    if (this.seatedCount() >= 2) this.startHand();
  }

  private startHand(): void {
    this.nextHandTimer = null;
    this.nextHandAt = null;
    if (this.disposed) return;
    // 补码：桌上筹码为 0 的在座玩家补到 1000，余额不另扣（FR-068）
    for (let i = 0; i < SEATS; i++) {
      const s = this.seats[i];
      if (!s) continue;
      s.waitingNextHand = false;
      s.lastAction = null;
      if (s.stack <= 0) {
        s.stack = BUY_IN;
        this.addLog('refill', i + 1, s.member.username, BUY_IN, `${s.member.username} 桌上筹码输光，自动带入 ${BUY_IN}（余额不另扣）`);
      }
    }
    const seatNos = this.seats.map((s, i) => (s && s.stack > 0 ? i + 1 : 0)).filter((n) => n > 0);
    if (seatNos.length < 2) {
      this.hand = null;
      this.changed();
      return;
    }
    // 首手庄家随机，之后顺时针轮转（A-09）
    if (this.dealerSeat === null) this.dealerSeat = seatNos[randomInt(seatNos.length)];
    else this.dealerSeat = seatNos.find((n) => n > this.dealerSeat!) ?? seatNos[0];
    const deck = this.ctx.test.pendingDecks.get(this.id) ?? shuffledDeck();
    this.ctx.test.pendingDecks.delete(this.id);
    this.handNo += 1;
    this.handId = randomUUID();
    this.lastResult = null;
    this.handUsers = new Map(seatNos.map((n) => [n, this.seats[n - 1]!.member]));
    this.hand = new Hand({
      players: seatNos.map((n) => ({ seat: n, stack: this.seats[n - 1]!.stack })),
      dealerSeat: this.dealerSeat,
      smallBlind: SMALL_BLIND,
      bigBlind: BIG_BLIND,
      deck,
    });
    this.eventCursor = 0;
    this.addLog('stage', null, null, null, `第 ${this.handNo} 手开始，庄家 ${this.dealerSeat} 号座`);
    this.afterHandChange();
  }

  /** 处理牌局事件、计时与结束。 */
  private afterHandChange(): void {
    const h = this.hand!;
    this.consumeEvents(h);
    if (h.result) {
      this.finishHand(h);
      return;
    }
    this.armActTimer();
    this.changed();
  }

  private armActTimer(): void {
    if (this.actTimer) clearTimeout(this.actTimer);
    this.actTimer = null;
    const h = this.hand;
    if (!h || h.result || h.toAct === null) {
      this.actDeadline = null;
      return;
    }
    const seat = h.toAct;
    this.actDeadline = this.ctx.now() + ACTION_MS;
    this.actTimer = setTimeout(() => {
      this.actTimer = null;
      if (this.disposed || this.hand !== h || h.result || h.toAct !== seat) return;
      const name = this.handUsers.get(seat)?.username ?? '';
      const kind = h.autoAct();
      if (!kind) return;
      this.consumeEvents(h, true);
      const s = this.seats[seat - 1];
      if (s) s.lastAction = { type: kind === 'auto-check' ? 'check' : 'fold', amount: 0, auto: true };
      this.addLog(kind, seat, name, null, `系统自动：${name} 超时，自动${kind === 'auto-check' ? '过牌' : '弃牌'}`);
      if (h.result) this.finishHand(h);
      else {
        this.armActTimer();
        this.changed();
      }
    }, ACTION_MS);
  }

  private consumeEvents(h: Hand, skipActions = false): void {
    for (; this.eventCursor < h.events.length; this.eventCursor++) {
      const e: HandEvent = h.events[this.eventCursor];
      if (e.kind === 'stage') {
        for (const s of this.seats) if (s && s.lastAction && s.lastAction.type !== 'fold') s.lastAction = null;
        const names = { flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌' } as const;
        const cards = e.stage === 'showdown' ? '' : `：${e.board.slice(e.stage === 'flop' ? 0 : -1).map(cardName).join(' ')}`;
        this.addLog('stage', null, null, null, `${names[e.stage]}${cards}`);
        continue;
      }
      const name = this.handUsers.get(e.seat)?.username ?? '';
      const s = this.seats[e.seat - 1];
      if (e.kind === 'blind') {
        const which = e.seat === h.sbSeat ? '小盲' : '大盲';
        if (s) s.lastAction = { type: 'blind', amount: e.amount, auto: false };
        this.addLog('blind', e.seat, name, e.amount, `${name} 下${which} ${e.amount}${e.allIn ? '（全下）' : ''}`);
        continue;
      }
      // 自动操作由计时器单独记录
      if (skipActions) continue;
      if (s) s.lastAction = { type: e.type, amount: e.type === 'raise' || e.type === 'allin' ? e.toTotal : e.amount, auto: false };
      const text =
        e.type === 'fold'
          ? `${name} 弃牌`
          : e.type === 'check'
            ? `${name} 过牌`
            : e.type === 'call'
              ? `${name} 跟注 ${e.amount}`
              : e.type === 'raise'
                ? `${name} 加注到 ${e.toTotal}`
                : `${name} 全下 ${e.toTotal}`;
      this.addLog('action', e.seat, name, e.amount, text);
    }
  }

  private finishHand(h: Hand): void {
    if (this.actTimer) clearTimeout(this.actTimer);
    this.actTimer = null;
    this.actDeadline = null;
    const r = h.result!;
    // 回写桌上筹码
    for (const [seat, m] of this.handUsers) {
      const s = this.seats[seat - 1];
      const won = r.players.find((p) => p.seat === seat)?.won ?? 0;
      if (s && s.member.userId === m.userId) s.stack = h.stack(seat) + won;
    }
    const uname = (seat: number) => this.handUsers.get(seat)?.username ?? '';
    const handNameOf = (seat: number) => r.players.find((p) => p.seat === seat)?.handName ?? null;
    const winners = r.winners.map((w) => ({ seat: w.seat, username: uname(w.seat), amount: w.amount, handName: w.handName }));
    // 逐个底池的归属；无人跟注而退回的部分单独标为 refund（LF-016）
    let potNo = 0;
    const pots: LastResult['pots'] = r.awards.map((a) => ({
      kind: a.refund ? 'refund' : potNo++ === 0 ? 'main' : 'side',
      amount: a.amount,
      winners: a.shares.map((x) => ({ seat: x.seat, username: uname(x.seat), amount: x.amount, handName: handNameOf(x.seat) })),
    }));
    // 牌局记录：赢得的部分按玩家合计，退回的部分单独记一条
    const wonBySeat = new Map<number, number>();
    for (const p of pots) if (p.kind !== 'refund') for (const x of p.winners) wonBySeat.set(x.seat, (wonBySeat.get(x.seat) ?? 0) + x.amount);
    for (const w of winners) {
      const amt = wonBySeat.get(w.seat);
      if (!amt) continue;
      this.addLog(
        'win',
        w.seat,
        w.username,
        amt,
        w.handName ? `${w.username} 以「${w.handName}」赢得 ${amt}` : `${w.username} 赢得底池 ${amt}（其他人都已弃牌）`,
      );
    }
    for (const p of pots) {
      if (p.kind !== 'refund') continue;
      for (const x of p.winners) this.addLog('win', x.seat, x.username, x.amount, `退回 ${x.username} 未被跟注的 ${x.amount}`);
    }
    const deltas = new Map<number, { delta: number; before: number | null; after: number | null }>();
    const toSettle: Array<{ userId: number; delta: number }> = [];
    for (const p of r.players) {
      const m = this.handUsers.get(p.seat);
      if (!m) continue;
      deltas.set(m.userId, { delta: p.delta, before: null, after: null });
      toSettle.push({ userId: m.userId, delta: p.delta });
    }
    const showdown = r.players.some((p) => p.showCards);
    this.lastResult = { handNo: this.handNo, winners, pots, deltas, showdown };
    this.nextHandAt = this.ctx.now() + BETWEEN_HANDS_MS;
    this.nextHandTimer = setTimeout(() => this.startHand(), BETWEEN_HANDS_MS);
    const handId = this.handId!;
    const lr = this.lastResult;
    const members = [...this.handUsers.values()];
    this.settling = this.settling.then(async () => {
      try {
        const res = await settlePokerHand(this.ctx.db, handId, toSettle);
        for (const m of members) {
          const c = res.get(m.userId);
          const d = lr.deltas.get(m.userId);
          if (!c || !d) continue;
          d.before = c.before;
          d.after = c.after;
          m.chipBalance = c.after;
          const live = this.members.get(m.userId);
          if (live) live.chipBalance = c.after;
        }
        this.changed();
        for (const m of members) this.ctx.notify.me(m.userId);
      } catch (e) {
        this.ctx.log.error({ event: 'settlement_failed', game: 'poker', handId, err: (e as Error).message }, 'poker settlement failed');
      }
    });
    this.changed();
  }

  private addLog(kind: PokerLogKind, seat: number | null, username: string | null, amount: number | null, text: string): void {
    this.log.push({ at: this.ctx.now(), handNo: this.handNo, kind, seat, username, amount, text });
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
  }

  private changed(): void {
    this.version += 1;
    if (!this.disposed) this.ctx.notify.room(this);
  }

  view(userId: number): PokerView {
    const h = this.hand;
    const live = h !== null && h.result === null;
    const r = h?.result ?? null;
    const mySeat = this.seatOf(userId);
    const member = this.members.get(userId);
    const stage: PokerView['stage'] = !h ? 'waiting' : live ? (h.stage as PokerView['stage']) : this.lastResult?.showdown ? 'showdown' : 'between-hands';
    const seats: PokerView['seats'] = [];
    for (let i = 0; i < SEATS; i++) {
      const n = i + 1;
      const s = this.seats[i];
      const inHand = h !== null && h.status(n) !== null && this.handUsers.get(n)?.userId === s?.member.userId;
      let status: PokerView['seats'][number]['status'] = 'empty';
      if (s) {
        if (s.waitingNextHand) status = 'sitting-out-until-next-hand';
        else if (inHand && live) status = h!.status(n) as 'active' | 'folded' | 'all-in';
        else if (inHand && h!.status(n) === 'folded') status = 'folded';
        else status = 'waiting';
      }
      const rp = r?.players.find((p) => p.seat === n);
      let hole: [string, string] | null = null;
      if (s && inHand) {
        // 底牌只对本人可见；摊牌时公开仍争夺底池者（SEC-001）
        if (s.member.userId === userId && h!.status(n) !== 'folded') hole = h!.holeCards(n);
        else if (s.member.userId === userId && live) hole = h!.holeCards(n);
        else if (rp?.showCards) hole = h!.holeCards(n);
      }
      seats.push({
        seat: n,
        username: s?.member.username ?? null,
        stack: s ? (inHand && live ? h!.stack(n) : s.stack) : 0,
        bet: s && inHand && live ? h!.streetBet(n) : 0,
        status,
        connected: s ? this.ctx.notify.isOnline(s.member.userId, this.id) : false,
        isDealer: h !== null && h.dealerSeat === n,
        isSmallBlind: h !== null && h.sbSeat === n,
        isBigBlind: h !== null && h.bbSeat === n,
        holeCards: hole,
        handName: rp?.showCards ? rp.handName : null,
        lastAction: s?.lastAction ?? null,
      });
    }
    const pots = live ? h!.pots() : r ? r.pots.map((p) => ({ amount: p.amount, eligibleSeats: p.eligibleSeats })) : [];
    const opts = live && mySeat !== null ? h!.options(mySeat) : null;
    const lr = this.lastResult;
    const myD = lr ? lr.deltas.get(userId) : undefined;
    return {
      roomId: this.id,
      game: 'poker',
      name: this.name,
      version: this.version,
      serverNow: this.ctx.now(),
      smallBlind: SMALL_BLIND,
      bigBlind: BIG_BLIND,
      actionSeconds: 30,
      handNo: this.handNo,
      stage,
      seats,
      board: h ? [...h.board] : [],
      pots,
      totalPot: pots.reduce((a, p) => a + p.amount, 0),
      toActSeat: live ? h!.toAct : null,
      actDeadline: live ? this.actDeadline : null,
      me: {
        seat: mySeat,
        stack: mySeat !== null ? seats[mySeat - 1].stack : null,
        chipBalance: member?.chipBalance ?? 0,
        options: opts,
      },
      log: [...this.log],
      lastResult: lr
        ? {
            handNo: lr.handNo,
            winners: lr.winners,
            pots: lr.pots,
            myDelta: myD ? myD.delta : null,
            balanceBefore: myD ? myD.before : null,
            balanceAfter: myD ? myD.after : null,
            refillNextHand: mySeat !== null && seats[mySeat - 1].stack <= 0,
            nextHandAt: this.nextHandAt,
          }
        : null,
    };
  }
}
