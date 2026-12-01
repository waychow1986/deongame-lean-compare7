import type { Ctx } from '../../src/context.js';
import type { GameRoom } from '../../src/lobby/rooms.js';
import { RoomRegistry } from '../../src/lobby/rooms.js';
import { createLogger } from '../../src/log.js';

/** 不连库的上下文：结算写库被替换为固定返回。 */
export function fakeCtx() {
  const online = new Set<string>();
  const pushes: GameRoom[] = [];
  const client = {
    query: async (sql: string, params?: unknown[]) => {
      if (/^UPDATE users SET score/.test(sql)) return { rowCount: 1, rows: [{ score: Number(params?.[1] ?? 0) }] };
      if (/^UPDATE users SET chip_balance/.test(sql)) return { rowCount: 1, rows: [{ chip_balance: 1000 + Number(params?.[1] ?? 0) }] };
      return { rowCount: 1, rows: [] };
    },
    release: () => undefined,
  };
  const ctx: Ctx = {
    db: { connect: async () => client, query: client.query } as unknown as Ctx['db'],
    log: createLogger('silent'),
    now: () => Date.now(),
    registry: new RoomRegistry(),
    test: { pendingLayouts: new Map(), pendingDecks: new Map() },
    computerDelayMs: 0,
    notify: {
      room: (r) => void pushes.push(r),
      lobby: () => undefined,
      me: () => undefined,
      roomClosed: () => undefined,
      isOnline: (uid, rid) => online.has(`${uid}:${rid}`),
    },
  };
  return {
    ctx,
    pushes,
    setOnline(uid: number, rid: string, on: boolean) {
      if (on) online.add(`${uid}:${rid}`);
      else online.delete(`${uid}:${rid}`);
    },
  };
}
