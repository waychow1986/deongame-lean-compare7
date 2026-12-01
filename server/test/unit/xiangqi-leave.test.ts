import { describe, expect, it } from 'vitest';
import { XiangqiRoom } from '../../src/xiangqi/room.js';
import { fakeCtx } from './fake-ctx.js';

const A = { userId: 1, username: 'alice', score: 0, chipBalance: 1000 };
const B = { userId: 2, username: 'bob', score: 0, chipBalance: 1000 };

function playingRoom() {
  const f = fakeCtx();
  const room = new XiangqiRoom(f.ctx, 'room1', 'online', { ...A });
  f.ctx.registry.add(room);
  f.ctx.registry.bind(1, 'room1');
  room.join({ ...B });
  f.ctx.registry.bind(2, 'room1');
  room.ready(1);
  room.ready(2);
  return { f, room };
}

describe('xiangqi leave while settlement is pending (ai-review: concurrent leave)', () => {
  it('host and opponent leave concurrently during a game → room is gone, nobody bound to it', async () => {
    const { f, room } = playingRoom();
    expect(room.status).toBe('playing');
    // 开房者认输离开，结算写库尚未完成时对手也离开
    const p1 = room.leave(1);
    const p2 = room.leave(2);
    await Promise.all([p1, p2]);
    expect(f.ctx.registry.get('room1')).toBeUndefined();
    expect(f.ctx.registry.roomOf(1)).toBeUndefined();
    expect(f.ctx.registry.roomOf(2)).toBeUndefined();
    expect(f.ctx.registry.list('xiangqi')).toHaveLength(0);
  });

  it('opponent leaves first, then host, concurrently → room is gone', async () => {
    const { f, room } = playingRoom();
    await Promise.all([room.leave(2), room.leave(1)]);
    expect(f.ctx.registry.get('room1')).toBeUndefined();
    expect(f.ctx.registry.list('xiangqi')).toHaveLength(0);
  });

  it('same user leaving twice concurrently does not remove the other player', async () => {
    const { f, room } = playingRoom();
    await Promise.all([room.leave(2), room.leave(2)]);
    expect(f.ctx.registry.get('room1')).toBe(room);
    expect(room.players.map((p) => p.member?.userId)).toEqual([1]);
    expect(f.ctx.registry.roomOf(1)).toBe(room);
    expect(room.status).toBe('waiting');
  });
});
