import type { FastifyInstance } from 'fastify';
import { requireUser, type Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import { roomForMember } from '../lobby/routes.js';
import { PokerRoom } from './table.js';

// 德州房间操作（编码计划 6.5）
export function pokerRoutes(app: FastifyInstance, ctx: Ctx) {
  type P = { Params: { id: string } };
  async function table(req: Parameters<typeof requireUser>[1] & { params: { id: string } }) {
    const uid = await requireUser(ctx.db, req);
    const r = roomForMember(ctx, uid, req.params.id);
    if (!(r instanceof PokerRoom)) throw new ApiError('INVALID_STATE', '这不是德州扑克房间');
    return { uid, r };
  }
  app.post<P>('/api/rooms/:id/poker/sit', async (req) => {
    const { uid, r } = await table(req);
    r.sit(uid, (req.body as { seat?: unknown } | undefined)?.seat);
    return r.view(uid);
  });
  app.post<P>('/api/rooms/:id/poker/action', async (req) => {
    const { uid, r } = await table(req);
    r.action(uid, req.body);
    return r.view(uid);
  });
}
