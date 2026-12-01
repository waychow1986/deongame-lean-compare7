import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import { deleteUser, findByUsername } from '../users/repo.js';
import { isValidLayoutSide } from '../xiangqi/setup.js';
import { isValidDeck } from '../poker/cards.js';

// 测试环境造数入口（编码计划 6.7）：只在配置了令牌摘要时注册；令牌不符一律 404。
export function testHookRoutes(app: FastifyInstance, ctx: Ctx, sha256Hex: string) {
  const expected = Buffer.from(sha256Hex, 'hex');

  function guard(req: FastifyRequest) {
    const token = req.headers['x-test-hooks-token'];
    if (typeof token !== 'string' || token.length === 0 || token.length > 512) throw new ApiError('TEST_HOOKS_DISABLED');
    const actual = createHash('sha256').update(token).digest();
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new ApiError('TEST_HOOKS_DISABLED');
  }

  app.post('/api/test/xiangqi/next-layout', async (req, reply) => {
    guard(req);
    const b = (req.body ?? {}) as { username?: unknown; red?: unknown; black?: unknown };
    if (typeof b.username !== 'string' || !isValidLayoutSide(b.red) || !isValidLayoutSide(b.black)) {
      throw new ApiError('VALIDATION_FAILED', '排列不合法');
    }
    const u = await findByUsername(ctx.db, b.username);
    if (!u) throw new ApiError('VALIDATION_FAILED', '用户不存在');
    ctx.test.pendingLayouts.set(u.id, { red: [...b.red], black: [...b.black] });
    return reply.status(204).send();
  });

  app.post('/api/test/poker/next-deck', async (req, reply) => {
    guard(req);
    const b = (req.body ?? {}) as { roomId?: unknown; cards?: unknown };
    if (typeof b.roomId !== 'string' || !isValidDeck(b.cards)) throw new ApiError('VALIDATION_FAILED', '牌序不合法');
    const room = ctx.registry.get(b.roomId);
    if (!room || room.game !== 'poker') throw new ApiError('ROOM_NOT_FOUND');
    ctx.test.pendingDecks.set(room.id, [...b.cards]);
    return reply.status(204).send();
  });

  app.delete<{ Params: { username: string } }>('/api/test/users/:username', async (req, reply) => {
    guard(req);
    const u = await findByUsername(ctx.db, req.params.username);
    if (u) {
      const room = ctx.registry.roomOf(u.id);
      if (room) {
        await room.leave(u.id);
        ctx.registry.unbind(u.id, room.id);
      }
      ctx.test.pendingLayouts.delete(u.id);
      await deleteUser(ctx.db, u.id);
    }
    return reply.status(204).send();
  });
}
