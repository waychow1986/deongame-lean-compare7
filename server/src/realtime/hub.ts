import type { WebSocket } from 'ws';
import type { Game, Me, WsServerMessage } from '../contract.js';
import type { GameRoom, Notifier, RoomRegistry } from '../lobby/rooms.js';
import type { Logger } from '../log.js';

// 实时推送中枢（编码计划 6.6）：每条连接同时只订阅一个频道；房间变化后推送按观看者裁剪的完整快照。

type Channel = { kind: 'lobby'; game: Game } | { kind: 'room'; roomId: string } | null;
type Conn = { ws: WebSocket; userId: number; channel: Channel; alive: boolean };

export class Hub implements Notifier {
  private readonly conns = new Set<Conn>();
  private readonly presenceCount = new Map<string, number>();
  private heartbeat: NodeJS.Timeout | null = null;

  constructor(
    private readonly registry: RoomRegistry,
    private readonly buildMe: (userId: number) => Promise<Me | null>,
    private readonly log: Logger,
    heartbeatMs = 15000,
  ) {
    if (heartbeatMs > 0) {
      // 每 15 秒 ping，上一轮没有 pong 的连接（约 30 秒无响应）视为断开。
      this.heartbeat = setInterval(() => this.sweep(), heartbeatMs);
      this.heartbeat.unref();
    }
  }

  close(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const c of this.conns) c.ws.terminate();
  }

  attach(ws: WebSocket, userId: number, early: unknown[] = []): void {
    const conn: Conn = { ws, userId, channel: null, alive: true };
    this.conns.add(conn);
    ws.on('pong', () => {
      conn.alive = true;
    });
    const handle = (data: unknown) => {
      conn.alive = true;
      let msg: unknown;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      this.onMessage(conn, msg);
    };
    ws.on('message', handle);
    for (const d of early) handle(d);
    ws.on('close', () => {
      this.conns.delete(conn);
      this.setChannel(conn, null);
    });
    ws.on('error', () => undefined);
  }

  private sweep(): void {
    for (const c of this.conns) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        /* ignore */
      }
    }
  }

  private onMessage(conn: Conn, msg: unknown): void {
    const m = msg as Record<string, unknown>;
    if (!m || m.type !== 'subscribe') return;
    if (m.channel === 'lobby' && (m.game === 'xiangqi' || m.game === 'poker')) {
      this.setChannel(conn, { kind: 'lobby', game: m.game });
      this.send(conn, { type: 'lobby', game: m.game, rooms: this.registry.list(m.game) });
    } else if (m.channel === 'room' && typeof m.roomId === 'string') {
      const room = this.registry.get(m.roomId);
      if (!room || !room.memberIds().includes(conn.userId)) {
        this.setChannel(conn, null);
        this.send(conn, { type: 'room-closed', roomId: m.roomId, reason: 'closed' });
        return;
      }
      this.setChannel(conn, { kind: 'room', roomId: room.id });
      this.send(conn, { type: 'room', state: room.view(conn.userId) });
    }
  }

  private setChannel(conn: Conn, ch: Channel): void {
    const prev = conn.channel;
    if (prev?.kind === 'room' && ch?.kind === 'room' && prev.roomId === ch.roomId) return;
    conn.channel = ch;
    if (prev?.kind === 'room') this.bumpPresence(conn.userId, prev.roomId, -1);
    if (ch?.kind === 'room') this.bumpPresence(conn.userId, ch.roomId, +1);
  }

  private bumpPresence(userId: number, roomId: string, d: number): void {
    const key = `${userId}:${roomId}`;
    const before = this.presenceCount.get(key) ?? 0;
    const after = Math.max(0, before + d);
    if (after === 0) this.presenceCount.delete(key);
    else this.presenceCount.set(key, after);
    if ((before === 0) !== (after === 0)) {
      const room = this.registry.get(roomId);
      if (room && room.memberIds().includes(userId)) {
        try {
          room.presence(userId, after > 0);
        } catch (e) {
          this.log.error({ err: e, event: 'presence_failed' }, 'presence handler failed');
        }
      }
    }
  }

  isOnline(userId: number, roomId: string): boolean {
    return (this.presenceCount.get(`${userId}:${roomId}`) ?? 0) > 0;
  }

  private send(conn: Conn, msg: WsServerMessage): void {
    if (conn.ws.readyState === conn.ws.OPEN) conn.ws.send(JSON.stringify(msg));
  }

  // ---- Notifier ----

  room(room: GameRoom): void {
    for (const c of this.conns) {
      if (c.channel?.kind === 'room' && c.channel.roomId === room.id) {
        if (!room.memberIds().includes(c.userId)) continue;
        this.send(c, { type: 'room', state: room.view(c.userId) });
      }
    }
    if (room.kind === 'online') this.lobby(room.game);
  }

  lobby(game: Game): void {
    let rooms: ReturnType<RoomRegistry['list']> | null = null;
    for (const c of this.conns) {
      if (c.channel?.kind === 'lobby' && c.channel.game === game) {
        rooms ??= this.registry.list(game);
        this.send(c, { type: 'lobby', game, rooms });
      }
    }
  }

  me(userId: number): void {
    const targets = [...this.conns].filter((c) => c.userId === userId);
    if (targets.length === 0) return;
    this.buildMe(userId)
      .then((me) => {
        if (!me) return;
        for (const c of targets) this.send(c, { type: 'me', me });
      })
      .catch((e) => this.log.warn({ err: e }, 'push me failed'));
  }

  roomClosed(roomId: string, userIds: number[], reason: 'dissolved' | 'closed'): void {
    for (const c of this.conns) {
      if (c.channel?.kind === 'room' && c.channel.roomId === roomId && userIds.includes(c.userId)) {
        this.send(c, { type: 'room-closed', roomId, reason });
        this.setChannel(c, null);
      }
    }
  }

  /** 用户离开房间后，断开其对该房间的订阅（不触发掉线处理）。 */
  detachUserFromRoom(userId: number, roomId: string): void {
    for (const c of this.conns) {
      if (c.userId === userId && c.channel?.kind === 'room' && c.channel.roomId === roomId) {
        c.channel = null;
      }
    }
    this.presenceCount.delete(`${userId}:${roomId}`);
  }
}
