import type { FastifyInstance } from 'fastify';
import { requireUser, type Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import { findById } from '../users/repo.js';
import { newRoomId, type GameRoom, type Member } from './rooms.js';
import { XiangqiRoom } from '../xiangqi/room.js';
import { PokerRoom } from '../poker/table.js';

const GAME_NAME = { xiangqi: '中国象棋 · 盲棋', poker: '德州扑克' } as const;

export async function loadMember(ctx: Ctx, userId: number): Promise<Member> {
  const u = await findById(ctx.db, userId);
  if (!u) throw new ApiError('UNAUTHENTICATED');
  return { userId: u.id, username: u.username, score: u.score, chipBalance: u.chip_balance };
}

export function ensureNotInRoom(ctx: Ctx, userId: number, except?: string): void {
  const cur = ctx.registry.roomOf(userId);
  if (cur && cur.id !== except) {
    const label = cur.kind === 'computer' ? '中国象棋 · 和电脑' : GAME_NAME[cur.game];
    throw new ApiError('ALREADY_IN_ROOM', `你正在「${cur.name}」（${label}）中，同一时间只能在一个房间`, {
      currentRoom: { id: cur.id, game: cur.game, kind: cur.kind, name: cur.name },
    });
  }
}

export function roomForMember(ctx: Ctx, userId: number, roomId: string): GameRoom {
  const room = ctx.registry.get(roomId);
  if (!room) throw new ApiError('ROOM_NOT_FOUND');
  if (!room.memberIds().includes(userId)) throw new ApiError('NOT_IN_ROOM');
  return room;
}

export function lobbyRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get<{ Querystring: { game?: string } }>('/api/rooms', async (req) => {
    await requireUser(ctx.db, req);
    const game = req.query.game;
    if (game !== 'xiangqi' && game !== 'poker') throw new ApiError('VALIDATION_FAILED', '游戏不合法');
    return { rooms: ctx.registry.list(game) };
  });

  app.post('/api/rooms', async (req, reply) => {
    const uid = await requireUser(ctx.db, req);
    const game = (req.body as { game?: unknown } | undefined)?.game;
    if (game !== 'xiangqi' && game !== 'poker') throw new ApiError('VALIDATION_FAILED', '请选择游戏');
    ensureNotInRoom(ctx, uid);
    const member = await loadMember(ctx, uid);
    ensureNotInRoom(ctx, uid); // 期间可能并发开了别的房间
    const id = newRoomId();
    const room = game === 'xiangqi' ? new XiangqiRoom(ctx, id, 'online', member) : new PokerRoom(ctx, id, member);
    ctx.registry.add(room);
    ctx.registry.bind(uid, id);
    ctx.notify.room(room);
    req.log.info({ event: 'room_created', roomId: id, game }, 'room created');
    return reply.status(201).send(room.summary());
  });

  app.post<{ Params: { roomId: string } }>('/api/rooms/:roomId/join', async (req) => {
    const uid = await requireUser(ctx.db, req);
    const room = ctx.registry.get(req.params.roomId);
    if (!room || room.kind !== 'online') throw new ApiError('ROOM_NOT_FOUND');
    if (room.memberIds().includes(uid)) return room.summary();
    ensureNotInRoom(ctx, uid);
    const member = await loadMember(ctx, uid);
    ensureNotInRoom(ctx, uid);
    if (!ctx.registry.get(room.id)) throw new ApiError('ROOM_NOT_FOUND');
    if (room instanceof XiangqiRoom || room instanceof PokerRoom) room.join(member);
    ctx.registry.bind(uid, room.id);
    return room.summary();
  });

  app.post('/api/computer-games', async (req, reply) => {
    const uid = await requireUser(ctx.db, req);
    ensureNotInRoom(ctx, uid);
    const member = await loadMember(ctx, uid);
    ensureNotInRoom(ctx, uid);
    const id = newRoomId();
    const room = new XiangqiRoom(ctx, id, 'computer', member);
    ctx.registry.add(room);
    ctx.registry.bind(uid, id);
    room.startComputerGame();
    return reply.status(201).send(room.summary());
  });

  app.post<{ Params: { roomId: string } }>('/api/rooms/:roomId/leave', async (req, reply) => {
    const uid = await requireUser(ctx.db, req);
    const room = ctx.registry.roomOf(uid);
    if (!room || room.id !== req.params.roomId) throw new ApiError('NOT_IN_ROOM');
    await room.leave(uid);
    ctx.registry.unbind(uid, room.id);
    return reply.status(204).send();
  });

  app.get<{ Params: { roomId: string } }>('/api/rooms/:roomId/state', async (req) => {
    const uid = await requireUser(ctx.db, req);
    return roomForMember(ctx, uid, req.params.roomId).view(uid);
  });
}
