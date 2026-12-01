import { test as base, expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { Card, Me, PieceType, PokerView, RoomSummary, XiangqiView } from '../server/src/contract';

export const BASE_URL = process.env.AIDH_SERVICE_WEB_URL || 'http://localhost:8080';
const TOKEN = process.env.AIDH_SECRET_E2E_HOOKS_TOKEN || '';

/** 需要造数入口的用例：令牌缺失时失败并说明（编码计划 8.6）。 */
export function hookToken(): string {
  if (!TOKEN) throw new Error('缺少测试身份 AIDH_SECRET_E2E_HOOKS_TOKEN（造数入口令牌），本用例需要它指定盖子排列 / 牌序或清理账号');
  return TOKEN;
}

export function randomName(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = 'e2e';
  for (let i = 0; i < 9; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export class Player {
  constructor(
    readonly ctx: BrowserContext,
    readonly page: Page,
    readonly username: string,
    readonly password: string,
  ) {}
  get request(): APIRequestContext {
    return this.ctx.request;
  }
  async api<T = unknown>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<{ status: number; body: T }> {
    const res = await this.ctx.request.fetch(path, { method, data: body === undefined ? undefined : body });
    const text = await res.text();
    return { status: res.status(), body: (text ? JSON.parse(text) : null) as T };
  }
  me() {
    return this.api<Me>('GET', '/api/me').then((r) => r.body);
  }
  xq(roomId: string) {
    return this.api<XiangqiView>('GET', `/api/rooms/${roomId}/state`).then((r) => r.body);
  }
  pk(roomId: string) {
    return this.api<PokerView>('GET', `/api/rooms/${roomId}/state`).then((r) => r.body);
  }
  createRoom(game: 'xiangqi' | 'poker') {
    return this.api<RoomSummary>('POST', '/api/rooms', { game }).then((r) => r.body);
  }
}

type Fixtures = { makePlayer: (opts?: { login?: boolean; viewport?: { width: number; height: number } }) => Promise<Player> };

/** 每个用例自造自清：注册的账号在用例结束后经造数入口删除（编码计划 8.3）。 */
export const test = base.extend<Fixtures>({
  makePlayer: async ({ browser }, use) => {
    const made: Player[] = [];
    await use(async (opts) => {
      const p = await newPlayer(browser, opts?.viewport);
      made.push(p);
      if (opts?.login !== false) {
        const r = await p.api('POST', '/api/auth/register', { username: p.username, password: p.password, confirmPassword: p.password });
        expect(r.status, `注册 ${p.username}`).toBe(201);
      }
      return p;
    });
    for (const p of made) {
      if (TOKEN) {
        await p.request.delete(`/api/test/users/${encodeURIComponent(p.username)}`, { headers: { 'x-test-hooks-token': TOKEN } }).catch(() => undefined);
      }
      await p.ctx.close().catch(() => undefined);
    }
  },
});
export { expect };

async function newPlayer(browser: Browser, viewport?: { width: number; height: number }): Promise<Player> {
  const ctx = await browser.newContext({ baseURL: BASE_URL, viewport: viewport ?? { width: 1366, height: 900 }, locale: 'zh-CN' });
  const page = await ctx.newPage();
  return new Player(ctx, page, randomName(), 'pw' + Math.random().toString(36).slice(2, 10));
}

export async function setLayout(p: Player, red: PieceType[], black: PieceType[]) {
  const r = await p.request.post('/api/test/xiangqi/next-layout', { headers: { 'x-test-hooks-token': hookToken() }, data: { username: p.username, red, black } });
  expect(r.status()).toBe(204);
}

export async function setDeck(p: Player, roomId: string, cards: Card[]) {
  const r = await p.request.post('/api/test/poker/next-deck', { headers: { 'x-test-hooks-token': hookToken() }, data: { roomId, cards } });
  expect(r.status()).toBe(204);
}

// 按 6.7 的位置顺序：a0 b0 c0 d0 f0 g0 h0 i0 b2 h2 a3 c3 e3 g3 i3
export const STANDARD: PieceType[] = ['rook', 'horse', 'elephant', 'advisor', 'advisor', 'elephant', 'horse', 'rook', 'cannon', 'cannon', 'pawn', 'pawn', 'pawn', 'pawn', 'pawn'];
export function layoutWith(changes: Record<number, PieceType>): PieceType[] {
  // 交换以保持每方棋子构成不变
  const out = [...STANDARD];
  for (const [k, t] of Object.entries(changes)) {
    const i = Number(k);
    if (out[i] === t) continue;
    const j = out.findIndex((x, idx) => x === t && !(idx in changes));
    [out[i], out[j]] = [t, out[i]];
  }
  return out;
}

const RANKS = '23456789TJQKA';
export function deck(first: Card[]): Card[] {
  const all: Card[] = [];
  for (const r of RANKS) for (const s of 'shdc') all.push(r + s);
  return [...first, ...all.filter((c) => !first.includes(c))];
}

/** 两名玩家在各自浏览器打开同一个象棋房间并都准备（经界面）。返回红、黑方。 */
export async function startOnlineGame(a: Player, b: Player, opts: { layout?: { red: PieceType[]; black: PieceType[] } } = {}) {
  if (opts.layout) await setLayout(a, opts.layout.red, opts.layout.black);
  const room = await a.createRoom('xiangqi');
  await b.api('POST', `/api/rooms/${room.id}/join`);
  await a.page.goto(`/xiangqi/${room.id}`);
  await b.page.goto(`/xiangqi/${room.id}`);
  await a.page.getByRole('button', { name: '准备', exact: true }).click();
  await b.page.getByRole('button', { name: '准备', exact: true }).click();
  await expect(a.page.getByRole('status', { name: '对局提示' })).not.toHaveText(/等待双方准备/);
  const v = await a.xq(room.id);
  expect(v.status).toBe('playing');
  const red = v.me.color === 'red' ? a : b;
  const black = red === a ? b : a;
  return { roomId: room.id, red, black };
}

export function point(page: Page, at: string) {
  return page.getByRole('group', { name: '棋盘' }).getByRole('button', { name: new RegExp(`^${at} `) });
}

export async function clickMove(page: Page, from: string, to: string) {
  await point(page, from).click();
  await point(page, to).click();
}
