import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PokerRoom } from '../../src/poker/table.js';
import { fakeCtx } from './fake-ctx.js';

const m = (id: number) => ({ userId: id, username: `p${id}`, score: 0, chipBalance: 1000 });

function setup(n = 2) {
  const f = fakeCtx();
  const room = new PokerRoom(f.ctx, 'room1', m(1));
  f.ctx.registry.add(room);
  for (let i = 2; i <= n; i++) {
    room.join(m(i));
    room.sit(i, i);
  }
  return { f, room };
}
const uidAtSeat = (room: PokerRoom, seat: number) => Number(room.view(1).seats[seat - 1].username!.slice(1));

describe('poker auto actions (AC16, FR-069)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('30 s timeout: must call → auto-fold; hand ends, next hand starts 5 s later', () => {
    const { room } = setup(2);
    const v = room.view(1);
    expect(v.stage).toBe('preflop');
    expect(v.actDeadline).toBe(Date.now() + 30_000);
    const toAct = v.toActSeat!;
    vi.advanceTimersByTime(30_000);
    const after = room.view(1);
    expect(after.log.some((l) => l.kind === 'auto-fold' && l.seat === toAct && l.text.startsWith('系统自动'))).toBe(true);
    expect(after.seats[toAct - 1].lastAction).toMatchObject({ type: 'fold', auto: true });
    expect(after.stage === 'between-hands' || after.stage === 'showdown').toBe(true);
    vi.advanceTimersByTime(5_000);
    expect(room.view(1).handNo).toBe(2);
  });

  it('30 s timeout: can check → auto-check and the game continues', () => {
    const { room } = setup(3);
    // 第 3 人在第 1 手进行中入座，从第 2 手开始参与：让第 1 手超时结束
    while (room.view(1).handNo < 2) vi.advanceTimersByTime(1_000);
    let v = room.view(1);
    expect(v.seats.filter((s) => s.status === 'active')).toHaveLength(3);
    // 翻牌前：依次跟注，大盲过牌 → 翻牌圈
    for (let i = 0; i < 2; i++) {
      v = room.view(1);
      room.action(uidAtSeat(room, v.toActSeat!), { type: 'call' });
    }
    v = room.view(1);
    room.action(uidAtSeat(room, v.toActSeat!), { type: 'check' });
    v = room.view(1);
    expect(v.stage).toBe('flop');
    const seat = v.toActSeat!;
    vi.advanceTimersByTime(30_000);
    v = room.view(1);
    expect(v.log.some((l) => l.kind === 'auto-check' && l.seat === seat)).toBe(true);
    expect(v.toActSeat).not.toBe(seat);
    expect(v.stage).toBe('flop');
  });

  it('disconnected players are auto-acted the same way, the table never stalls', () => {
    const { room } = setup(3);
    for (let i = 0; i < 10; i++) vi.advanceTimersByTime(30_000);
    expect(room.view(1).handNo).toBeGreaterThan(1);
  });
});
