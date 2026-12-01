import { randomInt } from 'node:crypto';
import type { Game, Me, RoomKind, RoomSummary, RoomView } from '../contract.js';

// 房间注册表与用户 → 房间映射（FR-014：一人一房）。房间只在进程内存中（编码计划 5.2）。

export type Member = { userId: number; username: string; score: number; chipBalance: number };

export interface GameRoom {
  readonly id: string;
  readonly game: Game;
  readonly kind: RoomKind;
  readonly createdAt: number;
  name: string;
  /** 当前算作“在这个房间中”的用户（FR-014）。 */
  memberIds(): number[];
  summary(): RoomSummary;
  view(userId: number): RoomView;
  /** 用户离开房间（leave 语义见编码计划 6.3）。 */
  leave(userId: number): Promise<void>;
  /** 用户对本房间的在线状态变化（订阅连接数 0 ↔ 非 0）。 */
  presence(userId: number, online: boolean): void;
  /** 清除计时器。 */
  dispose(): void;
}

/** 房间对外通知（由实时中枢实现）。 */
export interface Notifier {
  room(room: GameRoom): void;
  lobby(game: Game): void;
  me(userId: number): void;
  roomClosed(roomId: string, userIds: number[], reason: 'dissolved' | 'closed'): void;
  isOnline(userId: number, roomId: string): boolean;
}

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export function newRoomId(): string {
  let s = '';
  for (let i = 0; i < 10; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

export class RoomRegistry {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly userRoom = new Map<number, string>();

  add(room: GameRoom): void {
    this.rooms.set(room.id, room);
  }

  get(id: string): GameRoom | undefined {
    return this.rooms.get(id);
  }

  roomOf(userId: number): GameRoom | undefined {
    const id = this.userRoom.get(userId);
    return id ? this.rooms.get(id) : undefined;
  }

  bind(userId: number, roomId: string): void {
    this.userRoom.set(userId, roomId);
  }

  unbind(userId: number, roomId: string): void {
    if (this.userRoom.get(userId) === roomId) this.userRoom.delete(userId);
  }

  remove(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.dispose();
    this.rooms.delete(roomId);
    for (const [uid, rid] of this.userRoom) if (rid === roomId) this.userRoom.delete(uid);
  }

  list(game: Game): RoomSummary[] {
    return [...this.rooms.values()]
      .filter((r) => r.game === game && r.kind === 'online')
      .map((r) => r.summary())
      .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
  }

  currentRoom(userId: number): Me['currentRoom'] {
    const r = this.roomOf(userId);
    return r ? { id: r.id, game: r.game, kind: r.kind, name: r.name } : null;
  }

  all(): GameRoom[] {
    return [...this.rooms.values()];
  }
}
