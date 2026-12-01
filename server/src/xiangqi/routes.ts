import type { FastifyInstance } from 'fastify';
import { requireUser, type Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import { roomForMember } from '../lobby/routes.js';
import { XiangqiRoom } from './room.js';

// 象棋房间操作（编码计划 6.4）
export function xiangqiRoutes(app: FastifyInstance, ctx: Ctx) {
  async function room(req: { params: { id: string } } & Parameters<typeof requireUser>[1]) {
    const uid = await requireUser(ctx.db, req);
    const r = roomForMember(ctx, uid, req.params.id);
    if (!(r instanceof XiangqiRoom)) throw new ApiError('INVALID_STATE', '这不是象棋房间');
    return { uid, r };
  }
  type P = { Params: { id: string } };

  app.post<P>('/api/rooms/:id/xiangqi/ready', async (req, reply) => {
    const { uid, r } = await room(req);
    r.ready(uid);
    return reply.status(204).send();
  });
  app.post<P>('/api/rooms/:id/xiangqi/move', async (req) => {
    const { uid, r } = await room(req);
    const b = (req.body ?? {}) as { from?: unknown; to?: unknown };
    r.move(uid, b.from, b.to);
    return r.view(uid);
  });
  app.post<P>('/api/rooms/:id/xiangqi/resign', async (req, reply) => {
    const { uid, r } = await room(req);
    r.resign(uid);
    return reply.status(204).send();
  });
  app.post<P>('/api/rooms/:id/xiangqi/draw-offer', async (req, reply) => {
    const { uid, r } = await room(req);
    r.offerDraw(uid);
    return reply.status(204).send();
  });
  app.post<P>('/api/rooms/:id/xiangqi/draw-response', async (req, reply) => {
    const { uid, r } = await room(req);
    r.respondDraw(uid, (req.body as { accept?: unknown } | undefined)?.accept);
    return reply.status(204).send();
  });
  app.post<P>('/api/rooms/:id/xiangqi/rematch', async (req, reply) => {
    const { uid, r } = await room(req);
    r.rematch(uid);
    return reply.status(204).send();
  });
}
