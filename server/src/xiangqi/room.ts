import { randomInt, randomUUID } from 'node:crypto';
import type { CapturedPiece, Color, IllegalMoveReason, PieceType, RoomSummary, XiangqiResultReason, XiangqiView } from '../contract.js';
import type { Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import type { GameRoom, Member } from '../lobby/rooms.js';
import { settleXiangqi } from '../users/repo.js';
import { boardToView, isValidSquare, moveType, publicBoard, sqIndex, type XBoard } from './board.js';
import { applyMove, checkMove, isInCheck, legalMoves, outcomeFor } from './rules.js';
import { initialBoard, randomLayout } from './setup.js';
import { chooseMove } from './ai.js';

export const TURN_MS = 60_000;
export const DISCONNECT_MS = 60_000;
export const DRAW_MS = 30_000;
export const DRAW_OFFERS_PER_GAME = 3;

const REASON_TEXT: Record<IllegalMoveReason, string> = {
  'not-own-piece': '这不是你的棋子',
  'no-piece': '起点没有棋子',
  pattern: '不符合这枚棋子的走法',
  blocked: '路线被挡住了',
  'self-check': '走后己方会被将军',
  'kings-facing': '将帅不能对脸',
  'own-piece-at-target': '落点有自己的棋子',
};

type Player = {
  member: Member | null; // null = 电脑
  ready: boolean;
  color: Color | null;
  disconnectDeadline: number | null;
};

type GameState = {
  id: string;
  board: XBoard;
  turn: Color;
  turnDeadline: number | null;
  moves: XiangqiView['moves'];
  captured: { red: CapturedPiece[]; black: CapturedPiece[] };
  drawOffer: { from: Color; deadline: number } | null;
  drawOffersLeft: { red: number; black: number };
  lastDrawRejectedBy: Color | null;
  result: XiangqiView['result'];
};

export class XiangqiRoom implements GameRoom {
  readonly game = 'xiangqi' as const;
  readonly createdAt: number;
  name: string;
  status: XiangqiView['status'] = 'waiting';
  players: Player[] = [];
  g: GameState | null = null;
  private version = 0;
  private turnTimer: NodeJS.Timeout | null = null;
  private drawTimer: NodeJS.Timeout | null = null;
  private computerTimer: NodeJS.Timeout | null = null;
  private disconnectTimers = new Map<number, NodeJS.Timeout>();
  private settling: Promise<void> = Promise.resolve();
  private disposed = false;

  constructor(
    private readonly ctx: Ctx,
    readonly id: string,
    readonly kind: 'online' | 'computer',
    host: Member,
  ) {
    this.createdAt = ctx.now();
    this.name = kind === 'computer' ? `${host.username}和电脑的对局` : `${host.username}的房间`;
    this.players.push({ member: host, ready: false, color: null, disconnectDeadline: null });
    if (kind === 'computer') {
      this.players.push({ member: null, ready: true, color: null, disconnectDeadline: null });
    }
  }

  // ---------- GameRoom ----------

  memberIds(): number[] {
    return this.players.filter((p) => p.member).map((p) => p.member!.userId);
  }

  private host(): Member {
    return this.players[0].member!;
  }

  summary(): RoomSummary {
    const n = this.players.length;
    const joinable = this.kind === 'online' && this.status === 'waiting' && n < 2;
    return {
      id: this.id,
      game: 'xiangqi',
      kind: this.kind,
      name: this.name,
      host: { username: this.host().username, score: this.host().score },
      players: n,
      capacity: 2,
      status: this.status,
      joinable,
      createdAt: this.createdAt,
    };
  }

  view(userId: number): XiangqiView {
    const me = this.players.find((p) => p.member?.userId === userId);
    const g = this.g;
    const myColor = me?.color ?? null;
    const playing = this.status === 'playing' && g !== null;
    return {
      roomId: this.id,
      game: 'xiangqi',
      kind: this.kind,
      name: this.name,
      version: this.version,
      serverNow: this.ctx.now(),
      status: this.status,
      me: { color: myColor, drawOffersLeft: g && myColor ? g.drawOffersLeft[myColor] : DRAW_OFFERS_PER_GAME },
      players: this.players.map((p) => ({
        username: p.member ? p.member.username : '电脑',
        isComputer: p.member === null,
        score: p.member ? p.member.score : null,
        color: p.color,
        ready: p.ready,
        connected: p.member ? this.ctx.notify.isOnline(p.member.userId, this.id) : true,
        disconnectDeadline: p.disconnectDeadline,
      })),
      board: g ? boardToView(g.board) : [],
      turn: playing ? g.turn : null,
      turnDeadline: playing ? g.turnDeadline : null,
      inCheck: playing && isInCheck(publicBoard(g.board), g.turn) ? g.turn : null,
      legalMoves: playing && myColor === g.turn ? legalMoves(publicBoard(g.board), g.turn) : [],
      captured: g ? { red: [...g.captured.red], black: [...g.captured.black] } : { red: [], black: [] },
      moves: g ? [...g.moves] : [],
      drawOffer: playing && g.drawOffer ? { ...g.drawOffer } : null,
      lastDrawRejectedBy: g ? g.lastDrawRejectedBy : null,
      result: g?.result ?? null,
    };
  }

  join(member: Member): void {
    if (this.kind !== 'online' || this.status !== 'waiting' || this.players.length >= 2) throw new ApiError('ROOM_FULL');
    this.players.push({ member, ready: false, color: null, disconnectDeadline: null });
    this.status = 'ready';
    for (const p of this.players) p.ready = false;
    this.changed();
  }

  async leave(userId: number): Promise<void> {
    let idx = this.players.findIndex((p) => p.member?.userId === userId);
    if (idx < 0) throw new ApiError('NOT_IN_ROOM');
    if (this.status === 'playing') {
      this.finish(this.colorOf(userId) === 'red' ? 'black' : 'red', 'resign');
    }
    await this.settling;
    // 等待结算期间其他人可能已离开、列表已变化：重新查找自己的位置，已不在房间中就直接返回
    idx = this.players.findIndex((p) => p.member?.userId === userId);
    if (idx < 0 || this.ctx.registry.get(this.id) !== this) return;
    const reg = this.ctx.registry;
    if (this.kind === 'computer') {
      reg.remove(this.id);
      this.ctx.notify.lobby('xiangqi');
      return;
    }
    if (idx === 0 && (this.status === 'waiting' || this.status === 'ready')) {
      // 等待中 / 准备中开房者离开 → 解散（FR-015、A-02）
      const others = this.memberIds().filter((u) => u !== userId);
      this.ctx.notify.roomClosed(this.id, others, 'dissolved');
      reg.remove(this.id);
      this.ctx.notify.lobby('xiangqi');
      return;
    }
    this.players.splice(idx, 1);
    reg.unbind(userId, this.id);
    this.clearDisconnect(userId);
    if (this.players.length === 0) {
      reg.remove(this.id);
      this.ctx.notify.lobby('xiangqi');
      return;
    }
    // 留下的玩家成为房主，房间回到等待对手（A-02、A-03）
    this.status = 'waiting';
    for (const p of this.players) {
      p.ready = false;
      p.disconnectDeadline = null;
    }
    this.name = `${this.host().username}的房间`;
    this.changed();
  }

  presence(userId: number, online: boolean): void {
    const p = this.players.find((x) => x.member?.userId === userId);
    if (!p) return;
    if (online) {
      this.clearDisconnect(userId);
      p.disconnectDeadline = null;
    } else if (this.status === 'playing' && !this.disconnectTimers.has(userId)) {
      this.startDisconnect(p);
    }
    this.changed();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
  }

  // ---------- 操作 ----------

  ready(userId: number): void {
    const p = this.requirePlayer(userId);
    if (this.kind !== 'online' || this.status !== 'ready') throw new ApiError('INVALID_STATE', '现在不能准备');
    p.ready = true;
    if (this.players.every((x) => x.ready)) this.start();
    else this.changed();
  }

  move(userId: number, from: unknown, to: unknown): void {
    const p = this.requirePlayer(userId);
    if (this.status !== 'playing' || !this.g) throw new ApiError('INVALID_STATE', '对局尚未开始或已结束');
    if (typeof from !== 'string' || typeof to !== 'string' || !isValidSquare(from) || !isValidSquare(to)) {
      throw new ApiError('VALIDATION_FAILED', '坐标不合法');
    }
    if (p.color !== this.g.turn) throw new ApiError('NOT_YOUR_TURN');
    this.doMove(p.color, from, to);
  }

  resign(userId: number): void {
    const p = this.requirePlayer(userId);
    if (this.status !== 'playing') throw new ApiError('INVALID_STATE', '对局尚未开始或已结束');
    this.finish(p.color === 'red' ? 'black' : 'red', 'resign');
  }

  offerDraw(userId: number): void {
    const p = this.requirePlayer(userId);
    if (this.kind === 'computer') throw new ApiError('NOT_ALLOWED_VS_COMPUTER');
    const g = this.g;
    if (this.status !== 'playing' || !g || !p.color) throw new ApiError('INVALID_STATE', '对局尚未开始或已结束');
    if (g.drawOffer) throw new ApiError('INVALID_STATE', '已有一个提和等待回应');
    if (g.drawOffersLeft[p.color] <= 0) throw new ApiError('DRAW_LIMIT');
    g.drawOffersLeft[p.color] -= 1;
    g.lastDrawRejectedBy = null;
    g.drawOffer = { from: p.color, deadline: this.ctx.now() + DRAW_MS };
    this.drawTimer = setTimeout(() => this.expireDraw(), DRAW_MS);
    this.changed();
  }

  respondDraw(userId: number, accept: unknown): void {
    const p = this.requirePlayer(userId);
    if (typeof accept !== 'boolean') throw new ApiError('VALIDATION_FAILED', '请求不合法');
    const g = this.g;
    if (this.status !== 'playing' || !g || !g.drawOffer || g.drawOffer.from === p.color) {
      throw new ApiError('INVALID_STATE', '没有需要你回应的提和');
    }
    this.clearDraw();
    if (accept) {
      this.finish(null, 'draw-agreed');
    } else {
      g.lastDrawRejectedBy = p.color;
      this.changed();
    }
  }

  rematch(userId: number): void {
    this.requirePlayer(userId);
    if (this.status !== 'ended') throw new ApiError('INVALID_STATE', '对局尚未结束');
    if (this.kind === 'computer') {
      this.start();
      return;
    }
    if (this.players.length < 2) throw new ApiError('INVALID_STATE', '对手已离开');
    this.status = 'ready';
    for (const p of this.players) p.ready = false;
    this.changed();
  }

  startComputerGame(): void {
    if (this.kind === 'computer' && this.status === 'waiting') this.start();
  }

  /** 等待结算完成（测试与离开时使用）。 */
  settled(): Promise<void> {
    return this.settling;
  }

  // ---------- 内部 ----------

  private requirePlayer(userId: number): Player {
    const p = this.players.find((x) => x.member?.userId === userId);
    if (!p) throw new ApiError('NOT_IN_ROOM');
    return p;
  }

  private colorOf(userId: number): Color | null {
    return this.players.find((x) => x.member?.userId === userId)?.color ?? null;
  }

  private start(): void {
    this.clearTimers();
    // 随机红黑（FR-030、FR-042）
    const redIdx = randomInt(2);
    this.players[redIdx].color = 'red';
    this.players[1 - redIdx].color = 'black';
    // 造数排列：任一真人玩家的待用排列，用一次即失效（编码计划 6.7）
    let layout = null;
    for (const p of this.players) {
      if (!p.member) continue;
      const l = this.ctx.test.pendingLayouts.get(p.member.userId);
      if (l) {
        layout = l;
        this.ctx.test.pendingLayouts.delete(p.member.userId);
        break;
      }
    }
    this.g = {
      id: randomUUID(),
      board: initialBoard(layout ?? randomLayout()),
      turn: 'red',
      turnDeadline: null,
      moves: [],
      captured: { red: [], black: [] },
      drawOffer: null,
      drawOffersLeft: { red: DRAW_OFFERS_PER_GAME, black: DRAW_OFFERS_PER_GAME },
      lastDrawRejectedBy: null,
      result: null,
    };
    this.status = 'playing';
    for (const p of this.players) {
      p.ready = false;
      p.disconnectDeadline = null;
      if (p.member && !this.ctx.notify.isOnline(p.member.userId, this.id)) this.startDisconnect(p);
    }
    this.beginTurn();
    this.changed();
  }

  private beginTurn(): void {
    const g = this.g!;
    if (this.turnTimer) clearTimeout(this.turnTimer);
    g.turnDeadline = this.ctx.now() + TURN_MS;
    const deadline = g.turnDeadline;
    const turn = g.turn;
    this.turnTimer = setTimeout(() => {
      if (this.status === 'playing' && this.g === g && g.turn === turn && g.turnDeadline === deadline) {
        this.finish(turn === 'red' ? 'black' : 'red', 'timeout');
      }
    }, TURN_MS);
    const mover = this.players.find((p) => p.color === turn);
    if (mover && mover.member === null) this.scheduleComputer();
  }

  private scheduleComputer(): void {
    const g = this.g!;
    this.computerTimer = setTimeout(() => {
      this.computerTimer = null;
      if (this.disposed || this.status !== 'playing' || this.g !== g) return;
      const color = g.turn;
      // 电脑只读公开快照（FR-041）
      const mv = chooseMove({ board: publicBoard(g.board), color, captured: g.captured }, { maxDepth: 3, timeMs: 1000 });
      if (!mv) return; // 理论上不会发生：无合法走法时已终局
      this.doMove(color, mv.from, mv.to);
    }, this.ctx.computerDelayMs);
  }

  private doMove(color: Color, from: string, to: string): void {
    const g = this.g!;
    const check = checkMove(g.board, color, from, to);
    if (!check.ok) {
      throw new ApiError('ILLEGAL_MOVE', `不能这样走：${REASON_TEXT[check.reason]}`, { reason: check.reason });
    }
    const piece = g.board[sqIndex(from)]!;
    const usedType: PieceType = moveType(piece);
    const res = applyMove(g.board, from, to);
    g.board = res.board;
    if (res.captured) g.captured[color === 'red' ? 'black' : 'red'].push(res.captured);
    g.moves.push({ n: g.moves.length + 1, color, from, to, piece: usedType, revealed: res.revealed, captured: res.captured });
    const next: Color = color === 'red' ? 'black' : 'red';
    g.turn = next;
    const outcome = outcomeFor(g.board, next);
    if (outcome) {
      this.finish(color, outcome);
      return;
    }
    this.beginTurn();
    this.changed();
  }

  private expireDraw(): void {
    const g = this.g;
    this.drawTimer = null;
    if (!g || !g.drawOffer || this.status !== 'playing') return;
    g.lastDrawRejectedBy = g.drawOffer.from === 'red' ? 'black' : 'red';
    g.drawOffer = null;
    this.changed();
  }

  private startDisconnect(p: Player): void {
    const uid = p.member!.userId;
    p.disconnectDeadline = this.ctx.now() + DISCONNECT_MS;
    const t = setTimeout(() => {
      this.disconnectTimers.delete(uid);
      if (this.status !== 'playing' || !p.color) return;
      if (this.ctx.notify.isOnline(uid, this.id)) return;
      this.finish(p.color === 'red' ? 'black' : 'red', 'disconnect');
    }, DISCONNECT_MS);
    this.disconnectTimers.set(uid, t);
  }

  private clearDisconnect(uid: number): void {
    const t = this.disconnectTimers.get(uid);
    if (t) clearTimeout(t);
    this.disconnectTimers.delete(uid);
  }

  private clearDraw(): void {
    if (this.drawTimer) clearTimeout(this.drawTimer);
    this.drawTimer = null;
    if (this.g) this.g.drawOffer = null;
  }

  private clearTimers(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.computerTimer) clearTimeout(this.computerTimer);
    this.turnTimer = null;
    this.computerTimer = null;
    this.clearDraw();
    for (const t of this.disconnectTimers.values()) clearTimeout(t);
    this.disconnectTimers.clear();
  }

  /** 终局只发生一次（FR-052）；之后异步结算积分。 */
  private finish(winner: Color | null, reason: XiangqiResultReason): void {
    const g = this.g;
    if (!g || this.status !== 'playing') return;
    this.status = 'ended';
    this.clearTimers();
    g.turnDeadline = null;
    for (const p of this.players) p.disconnectDeadline = null;
    g.result = { winner, reason, scoreChanges: [] };
    this.changed();
    const red = this.players.find((p) => p.color === 'red')!;
    const black = this.players.find((p) => p.color === 'black')!;
    const prev = this.settling;
    this.settling = prev.then(() => this.settle(g, red.member, black.member));
  }

  private async settle(g: GameState, red: Member | null, black: Member | null): Promise<void> {
    const r = g.result!;
    try {
      const changes = await settleXiangqi(this.ctx.db, {
        gameId: g.id,
        mode: this.kind,
        redUserId: red?.userId ?? null,
        blackUserId: black?.userId ?? null,
        winner: r.winner,
        reason: r.reason,
        moveCount: g.moves.length,
      });
      if (!changes) return;
      for (const m of [red, black]) {
        if (!m) continue;
        const c = changes.get(m.userId);
        if (!c) continue;
        m.score = c.after;
        r.scoreChanges.push({ username: m.username, before: c.before, after: c.after });
      }
      if (!this.disposed) this.changed();
      for (const m of [red, black]) if (m) this.ctx.notify.me(m.userId);
    } catch (e) {
      this.ctx.log.error({ event: 'settlement_failed', game: 'xiangqi', gameId: g.id, err: (e as Error).message }, 'xiangqi settlement failed');
    }
  }

  private changed(): void {
    this.version += 1;
    if (!this.disposed) this.ctx.notify.room(this);
  }
}
