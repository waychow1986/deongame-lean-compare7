import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, HOOK_TOKEN, startHarness, type Harness } from './harness.js';
import type { Card, ErrorBody, Me, PokerView, RoomSummary } from '../../src/contract.js';
import { fullDeck } from '../../src/poker/cards.js';
import { PokerRoom } from '../../src/poker/table.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

type P = Client & { username: string };
async function player(): Promise<P> {
  const c = new Client(h.base);
  const u = await c.register();
  return Object.assign(c, { username: u.username });
}

/** 前 n 张按给定顺序，其余补齐成 52 张。 */
function deck(first: Card[]): Card[] {
  return [...first, ...fullDeck().filter((c) => !first.includes(c))];
}
async function setDeck(roomId: string, cards: Card[]) {
  const r = await new Client(h.base).req('POST', '/api/test/poker/next-deck', { roomId, cards }, { 'x-test-hooks-token': HOOK_TOKEN });
  expect(r.status).toBe(204);
}
const state = async (c: P, id: string) => (await c.req<PokerView>('GET', `/api/rooms/${id}/state`)).body;
const act = (c: P, id: string, type: string, amount?: number) => c.req<PokerView | ErrorBody>('POST', `/api/rooms/${id}/poker/action`, { type, amount });

/** 两人桌：A 开房（1 号座），B 入 2 号座，开局前设好牌序。返回 sb / bb 玩家。 */
async function headsUp(cards?: Card[]) {
  const a = await player();
  const b = await player();
  const room = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'poker' });
  if (cards) await setDeck(room.body.id, cards);
  await b.req('POST', `/api/rooms/${room.body.id}/join`);
  const sat = await b.req<PokerView>('POST', `/api/rooms/${room.body.id}/poker/sit`, { seat: 2 });
  expect(sat.status).toBe(200);
  const v = await state(a, room.body.id);
  const sbSeat = v.seats.find((s) => s.isSmallBlind)!.seat;
  const sb = sbSeat === 1 ? a : b;
  const bb = sb === a ? b : a;
  return { id: room.body.id, a, b, sb, bb };
}

// SB（庄家）拿 AA，BB 拿 72；公共牌无关
const AA_VS_72 = deck(['Ah', '7c', 'Ad', '2d', '3s', '9h', 'Jc', '4d', '5s', 'Kc', '6h', 'Qs']);

describe('poker hand (AC10, AC11, AC-022, AC-025)', () => {
  it('blinds 5/10, private hole cards, four betting rounds to showdown, winner takes pot, balances settled', async () => {
    const t = await headsUp(AA_VS_72);
    const v0 = await state(t.sb, t.id);
    expect(v0.stage).toBe('preflop');
    expect(v0.handNo).toBe(1);
    const sbSeat = v0.seats.find((s) => s.isSmallBlind)!;
    const bbSeat = v0.seats.find((s) => s.isBigBlind)!;
    expect(sbSeat.isDealer).toBe(true);
    expect([sbSeat.bet, bbSeat.bet]).toEqual([5, 10]);
    expect(sbSeat.holeCards).toEqual(['Ah', 'Ad']);
    expect(bbSeat.holeCards).toBeNull(); // 看不到别人的底牌
    const vb = await state(t.bb, t.id);
    expect(vb.seats.find((s) => s.isBigBlind)!.holeCards).toEqual(['7c', '2d']);
    expect(vb.seats.find((s) => s.isSmallBlind)!.holeCards).toBeNull();
    expect(JSON.stringify(vb)).not.toContain('"Ah"');
    expect(v0.me.options).toMatchObject({ canCheck: false, callAmount: 5, minRaiseTo: 20, allInAmount: 995 });
    const nt = await act(t.bb, t.id, 'check');
    expect((nt.body as ErrorBody).error.code).toBe('NOT_YOUR_TURN');
    const cc = await act(t.sb, t.id, 'check');
    expect((cc.body as ErrorBody).error).toMatchObject({ code: 'ILLEGAL_ACTION', details: { reason: 'cannot-check' } });
    expect((await act(t.sb, t.id, 'raise', 15)).body).toMatchObject({ error: { details: { reason: 'raise-too-small' } } });
    expect((await act(t.sb, t.id, 'call')).status).toBe(200);
    expect((await act(t.bb, t.id, 'raise', 30)).status).toBe(200);
    expect((await act(t.sb, t.id, 'call')).status).toBe(200);
    let v = await state(t.sb, t.id);
    expect(v.stage).toBe('flop');
    expect(v.board).toEqual(['9h', 'Jc', '4d']);
    expect(v.totalPot).toBe(60);
    for (const stage of ['flop', 'turn', 'river']) {
      v = await state(t.sb, t.id);
      expect(v.stage).toBe(stage);
      expect((await act(t.bb, t.id, 'check')).status).toBe(200);
      expect((await act(t.sb, t.id, 'check')).status).toBe(200);
    }
    await (h.app.ctx.registry.get(t.id) as PokerRoom).settled();
    v = await state(t.bb, t.id);
    expect(v.stage).toBe('showdown');
    expect(v.seats.find((s) => s.username === t.sb.username)!.holeCards).toEqual(['Ah', 'Ad']); // 摊牌公开
    expect(v.lastResult).toMatchObject({ myDelta: -30, balanceBefore: 1000, balanceAfter: 970, winners: [{ username: t.sb.username, amount: 60 }] });
    expect(v.lastResult!.winners[0].handName).toContain('一对 A');
    expect((await t.sb.req<Me>('GET', '/api/me')).body.chipBalance).toBe(1030);
    expect((await t.bb.req<Me>('GET', '/api/me')).body).toMatchObject({ chipBalance: 970, score: 0 });
    const sum = await h.db.query("SELECT sum(delta)::int AS s FROM poker_hand_results r JOIN users u ON u.id=r.user_id WHERE u.username = ANY($1)", [[t.a.username, t.b.username]]);
    expect(sum.rows[0].s).toBe(0);
    expect(v.log.some((l) => l.kind === 'win')).toBe(true);
  });

  it('identical hands split the pot (board plays)', async () => {
    const t = await headsUp(deck(['2c', '3d', '4c', '5d', '8h', 'As', 'Ks', 'Qs', '9h', 'Js', '9d', 'Ts']));
    await act(t.sb, t.id, 'call');
    await act(t.bb, t.id, 'check');
    for (let i = 0; i < 3; i++) {
      await act(t.bb, t.id, 'check');
      await act(t.sb, t.id, 'check');
    }
    await (h.app.ctx.registry.get(t.id) as PokerRoom).settled();
    const v = await state(t.sb, t.id);
    expect(v.lastResult!.winners).toHaveLength(2);
    expect(v.lastResult!.myDelta).toBe(0);
    expect(v.lastResult!.winners[0].handName).toBe('皇家同花顺');
  });

  it('all-in capped by table stack; busted player refilled next hand without touching balance; balance can go negative; can sit again', async () => {
    const t = await headsUp(AA_VS_72);
    const room = h.app.ctx.registry.get(t.id) as PokerRoom;
    expect((await act(t.sb, t.id, 'allin')).status).toBe(200);
    expect((await act(t.bb, t.id, 'call')).status).toBe(200);
    await room.settled();
    let v = await state(t.bb, t.id);
    expect(v.lastResult).toMatchObject({ myDelta: -1000, balanceAfter: 0, refillNextHand: true });
    expect((await t.bb.req<Me>('GET', '/api/me')).body.chipBalance).toBe(0);
    // 下一手（5 秒后）：输家补到 1000，余额不变；庄家轮换后 bb 成为小盲 → 设牌序让新的小盲（bb）再输
    await setDeck(t.id, deck(['7c', 'Ah', '2d', 'Ad', '3s', '9h', 'Jc', '4d', '5s', 'Kc', '6h', 'Qs']));
    await new Promise((r) => setTimeout(r, 5300));
    v = await state(t.bb, t.id);
    expect(v.handNo).toBe(2);
    expect(v.log.some((l) => l.kind === 'refill' && l.username === t.bb.username)).toBe(true);
    expect((await t.bb.req<Me>('GET', '/api/me')).body.chipBalance).toBe(0);
    const sb2 = v.seats.find((s) => s.isSmallBlind)!.username === t.bb.username ? t.bb : t.sb;
    expect(sb2).toBe(t.bb);
    expect(v.seats.find((s) => s.username === t.bb.username)!.stack).toBe(995);
    await act(t.bb, t.id, 'allin');
    await act(t.sb, t.id, 'call');
    await room.settled();
    expect((await t.bb.req<Me>('GET', '/api/me')).body.chipBalance).toBe(-1000);
    // 余额为负：离开再入座仍带入 1000
    await t.bb.req('POST', `/api/rooms/${t.id}/leave`);
    expect((await t.bb.req('POST', `/api/rooms/${t.id}/join`)).status).toBe(200);
    const sat = await t.bb.req<PokerView>('POST', `/api/rooms/${t.id}/poker/sit`, { seat: 5 });
    expect(sat.status).toBe(200);
    expect(sat.body.me).toMatchObject({ seat: 5, stack: 1000, chipBalance: -1000 });
  });

  it('leaving mid-hand folds and settles invested chips; spectators see no hole cards; seat errors', async () => {
    const t = await headsUp();
    const c = await player();
    await c.req('POST', `/api/rooms/${t.id}/join`);
    const spec = await state(c, t.id);
    expect(spec.seats.every((s) => s.holeCards === null)).toBe(true);
    expect(spec.me.seat).toBeNull();
    expect((await c.req<ErrorBody>('POST', `/api/rooms/${t.id}/poker/sit`, { seat: 1 })).body.error.code).toBe('SEAT_TAKEN');
    const sat = await c.req<PokerView>('POST', `/api/rooms/${t.id}/poker/sit`, { seat: 3 });
    expect(sat.body.seats[2].status).toBe('sitting-out-until-next-hand');
    expect((await c.req<ErrorBody>('POST', `/api/rooms/${t.id}/poker/sit`, { seat: 4 })).body.error.code).toBe('ALREADY_SEATED');
    await act(t.sb, t.id, 'raise', 40);
    await t.sb.req('POST', `/api/rooms/${t.id}/leave`);
    await (h.app.ctx.registry.get(t.id) as PokerRoom).settled();
    expect((await t.sb.req<Me>('GET', '/api/me')).body.chipBalance).toBe(960);
    expect((await t.bb.req<Me>('GET', '/api/me')).body.chipBalance).toBe(1040);
    // c 未参与本手，余额不变
    expect((await c.req<Me>('GET', '/api/me')).body.chipBalance).toBe(1000);
  });
});

describe('poker per-pot result (LF-016 verify feedback)', () => {
  it('a split pot lists both winners under the one main pot', async () => {
    const t = await headsUp(deck(['2c', '3d', '4c', '5d', '8h', 'As', 'Ks', 'Qs', '9h', 'Js', '9d', 'Ts']));
    await act(t.sb, t.id, 'call');
    await act(t.bb, t.id, 'check');
    for (let i = 0; i < 3; i++) {
      await act(t.bb, t.id, 'check');
      await act(t.sb, t.id, 'check');
    }
    await (h.app.ctx.registry.get(t.id) as PokerRoom).settled();
    const v = await state(t.sb, t.id);
    expect(v.lastResult!.pots).toHaveLength(1);
    expect(v.lastResult!.pots[0]).toMatchObject({ kind: 'main', amount: 20 });
    expect(v.lastResult!.pots[0].winners.map((w) => w.amount)).toEqual([10, 10]);
  });

  it('all-in with unequal table stacks: the uncalled excess is reported as a refund, not as a share of the pot', async () => {
    const t = await headsUp();
    await act(t.sb, t.id, 'fold'); // 第 1 手：sb 995，bb 1005
    await new Promise((r) => setTimeout(r, 5300));
    let v = await state(t.a, t.id);
    expect(v.handNo).toBe(2);
    const toAct = () => state(t.a, t.id).then((x) => x.toActSeat);
    for (let i = 0; i < 2; i++) {
      const seat = await toAct();
      if (!seat) break;
      const who = (await state(t.a, t.id)).seats[seat - 1].username === t.a.username ? t.a : t.b;
      expect((await act(who, t.id, 'allin')).status).toBe(200);
    }
    await (h.app.ctx.registry.get(t.id) as PokerRoom).settled();
    v = await state(t.a, t.id);
    const pots = v.lastResult!.pots;
    expect(pots.map((p) => [p.kind, p.amount])).toEqual([['main', 1990], ['refund', 10]]);
    expect(pots[1].winners).toEqual([expect.objectContaining({ username: t.bb.username, amount: 10 })]);
    expect(v.log.some((l) => l.kind === 'win' && l.text.includes(`退回 ${t.bb.username} 未被跟注的 10`))).toBe(true);
  });
});
