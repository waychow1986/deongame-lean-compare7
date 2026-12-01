import type { FastifyInstance } from 'fastify';
import type { Me } from '../contract.js';
import { requireUser, type Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import { findById, leaderboard, rankOfScore } from './repo.js';

export async function buildMe(ctx: Ctx, userId: number): Promise<Me | null> {
  const u = await findById(ctx.db, userId);
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    score: u.score,
    chipBalance: u.chip_balance,
    rank: await rankOfScore(ctx.db, u.score),
    currentRoom: ctx.registry.currentRoom(u.id),
  };
}

export function userRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/me', async (req) => {
    const uid = await requireUser(ctx.db, req);
    const me = await buildMe(ctx, uid);
    if (!me) throw new ApiError('UNAUTHENTICATED');
    return me;
  });

  app.get('/api/leaderboard', async (req) => {
    const uid = await requireUser(ctx.db, req);
    const me = await buildMe(ctx, uid);
    if (!me) throw new ApiError('UNAUTHENTICATED');
    const top = await leaderboard(ctx.db, 100);
    return { top, me: { rank: me.rank, username: me.username, score: me.score } };
  });
}
