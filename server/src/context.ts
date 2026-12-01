import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db/pool.js';
import type { Logger } from './log.js';
import type { Notifier, RoomRegistry } from './lobby/rooms.js';
import type { Card, PieceType } from './contract.js';
import { ApiError } from './errors.js';
import { SESSION_COOKIE, sessionUser } from './auth/sessions.js';

/** 测试造数队列（编码计划 5.2；只在启用造数入口时写入）。 */
export type TestQueues = {
  pendingLayouts: Map<number, { red: PieceType[]; black: PieceType[] }>;
  pendingDecks: Map<string, Card[]>;
};

export type Ctx = {
  db: Db;
  log: Logger;
  now: () => number;
  registry: RoomRegistry;
  notify: Notifier;
  test: TestQueues;
  /** 电脑落子前的最短等待（毫秒）。 */
  computerDelayMs: number;
};

export async function requireUser(db: Db, req: FastifyRequest): Promise<number> {
  const uid = await sessionUser(db, req.cookies?.[SESSION_COOKIE]);
  if (uid === null) throw new ApiError('UNAUTHENTICATED');
  return uid;
}

export function sendError(reply: FastifyReply, e: ApiError) {
  return reply.status(e.status).send(e.toBody());
}
