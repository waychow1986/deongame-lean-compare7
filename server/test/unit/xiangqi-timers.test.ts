import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XiangqiRoom } from '../../src/xiangqi/room.js';
import { fakeCtx } from './fake-ctx.js';

const A = { userId: 1, username: 'alice', score: 0, chipBalance: 1000 };
const B = { userId: 2, username: 'bob', score: 0, chipBalance: 1000 };

function setup() {
  const f = fakeCtx();
  const room = new XiangqiRoom(f.ctx, 'room1', 'online', { ...A });
  f.ctx.registry.add(room);
  room.join({ ...B });
  f.setOnline(1, 'room1', true);
  f.setOnline(2, 'room1', true);
  room.ready(1);
  room.ready(2);
  const red = room.view(1).me.color === 'red' ? 1 : 2;
  return { f, room, red, black: red === 1 ? 2 : 1 };
}

describe('xiangqi timers (AC15, FR-034, FR-053, FR-054)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('60 s without moving → side to move loses by timeout', async () => {
    const { room, red } = setup();
    expect(room.view(red).turnDeadline).toBe(Date.now() + 60_000);
    vi.advanceTimersByTime(59_999);
    expect(room.status).toBe('playing');
    vi.advanceTimersByTime(1);
    expect(room.status).toBe('ended');
    expect(room.view(red).result).toMatchObject({ winner: 'black', reason: 'timeout' });
    await vi.runAllTimersAsync();
    await room.settled();
    expect(room.view(red).result!.scoreChanges).toHaveLength(2);
  });

  it('timer restarts after each move', () => {
    const { room, red, black } = setup();
    vi.advanceTimersByTime(50_000);
    const mv = room.view(red).legalMoves.find((m) => m.from === 'a3')!;
    room.move(red, mv.from, mv.to);
    vi.advanceTimersByTime(50_000);
    expect(room.status).toBe('playing');
    expect(room.view(black).turn).toBe('black');
    vi.advanceTimersByTime(10_000);
    expect(room.view(black).result).toMatchObject({ winner: 'red', reason: 'timeout' });
  });

  it('disconnect for 60 s → loses by disconnect; deadline visible to opponent', () => {
    const { f, room, red, black } = setup();
    vi.advanceTimersByTime(1000);
    f.setOnline(black, 'room1', false);
    room.presence(black, false);
    const pv = room.view(red).players.find((p) => p.color === 'black')!;
    expect(pv.connected).toBe(false);
    expect(pv.disconnectDeadline).toBe(Date.now() + 60_000);
    // 红方在此期间走棋，步时重置不影响掉线计时
    const mv = room.view(red).legalMoves[0];
    room.move(red, mv.from, mv.to);
    vi.advanceTimersByTime(60_000);
    expect(room.view(red).result).toMatchObject({ winner: 'red', reason: 'disconnect' });
  });

  it('coming back within 60 s cancels the disconnect loss', () => {
    const { f, room, black } = setup();
    f.setOnline(black, 'room1', false);
    room.presence(black, false);
    vi.advanceTimersByTime(30_000);
    f.setOnline(black, 'room1', true);
    room.presence(black, true);
    expect(room.view(black).players.find((p) => p.color === 'black')!.disconnectDeadline).toBeNull();
    vi.advanceTimersByTime(29_000);
    expect(room.status).toBe('playing');
  });

  it('turn timeout and disconnect: whichever expires first wins', () => {
    const { f, room, red } = setup();
    vi.advanceTimersByTime(20_000); // 红方步时剩 40 秒
    f.setOnline(red, 'room1', false);
    room.presence(red, false); // 掉线截止在 60 秒后
    vi.advanceTimersByTime(40_000);
    expect(room.view(red).result).toMatchObject({ winner: 'black', reason: 'timeout' });
  });

  it('unanswered draw offer is treated as rejected after 30 s', () => {
    const { room, red } = setup();
    room.offerDraw(red);
    expect(room.view(red).drawOffer).toMatchObject({ from: 'red', deadline: Date.now() + 30_000 });
    vi.advanceTimersByTime(30_000);
    const v = room.view(red);
    expect(v.drawOffer).toBeNull();
    expect(v.lastDrawRejectedBy).toBe('black');
    expect(room.status).toBe('playing');
  });
});
