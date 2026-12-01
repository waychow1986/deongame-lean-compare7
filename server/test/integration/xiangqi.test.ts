import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, HOOK_TOKEN, startHarness, type Harness } from './harness.js';
import type { ErrorBody, Me, PieceType, RoomSummary, XiangqiView, Leaderboard } from '../../src/contract.js';
import { POSITION_TYPES } from '../../src/xiangqi/setup.js';
import { XiangqiRoom } from '../../src/xiangqi/room.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness({ computerDelayMs: 0 });
});
afterAll(async () => {
  await h?.close();
});

async function player() {
  const c = new Client(h.base);
  const u = await c.register();
  return Object.assign(c, { username: u.username });
}

async function setLayout(username: string, red: PieceType[] = POSITION_TYPES, black: PieceType[] = POSITION_TYPES) {
  const r = await new Client(h.base).req('POST', '/api/test/xiangqi/next-layout', { username, red, black }, { 'x-test-hooks-token': HOOK_TOKEN });
  expect(r.status).toBe(204);
}

async function startOnline(layout?: { red: PieceType[]; black: PieceType[] }) {
  const a = await player();
  const b = await player();
  if (layout) await setLayout(a.username, layout.red, layout.black);
  const room = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
  await b.req('POST', `/api/rooms/${room.body.id}/join`);
  expect((await a.req('POST', `/api/rooms/${room.body.id}/xiangqi/ready`)).status).toBe(204);
  const mid = await b.req<XiangqiView>('GET', `/api/rooms/${room.body.id}/state`);
  expect(mid.body.status).toBe('ready');
  expect(mid.body.players.find((p) => p.username === a.username)?.ready).toBe(true);
  await b.req('POST', `/api/rooms/${room.body.id}/xiangqi/ready`);
  const st = await a.req<XiangqiView>('GET', `/api/rooms/${room.body.id}/state`);
  expect(st.body.status).toBe('playing');
  const red = st.body.me.color === 'red' ? a : b;
  const black = red === a ? b : a;
  return { id: room.body.id, red, black, a, b };
}

const swap = (arr: PieceType[], i: number, j: number) => {
  const x = [...arr];
  [x[i], x[j]] = [x[j], x[i]];
  return x;
};

describe('xiangqi online (AC3, AC5-AC9, AC13, AC-019, AC-025)', () => {
  it('opening: kings open, 15 covered per side, no identities leak anywhere', async () => {
    const g = await startOnline();
    const v = (await g.red.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
    expect(v.turn).toBe('red');
    expect(v.board.filter((p) => p.covered)).toHaveLength(30);
    expect(v.board.filter((p) => p.covered && p.type !== null)).toHaveLength(0);
    expect(v.board.find((p) => p.at === 'e0')).toMatchObject({ type: 'king', covered: false });
    expect(v.board.find((p) => p.at === 'b0')).toMatchObject({ covered: true, positionType: 'horse', type: null });
    expect(v.legalMoves.length).toBe(44);
    const bv = (await g.black.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
    expect(bv.legalMoves).toEqual([]);
    expect(JSON.stringify(bv.board)).not.toMatch(/"type":"(rook|horse|elephant|advisor|cannon|pawn)"/);
  });

  it('move is pushed to the other player without refresh; reveal is public; turn enforced', async () => {
    const g = await startOnline({ red: swap(POSITION_TYPES, 8, 0), black: POSITION_TYPES }); // b2 是车，a0 是炮
    const ws = await g.black.ws();
    ws.send({ type: 'subscribe', channel: 'room', roomId: g.id });
    await ws.next((m) => m.type === 'room');
    const notTurn = await g.black.req<ErrorBody>('POST', `/api/rooms/${g.id}/xiangqi/move`, { from: 'a6', to: 'a5' });
    expect(notTurn.status).toBe(409);
    expect(notTurn.body.error.code).toBe('NOT_YOUR_TURN');
    // AC6：炮位按炮走，竖走一格合法；按马走被拒
    const bad = await g.red.req<ErrorBody>('POST', `/api/rooms/${g.id}/xiangqi/move`, { from: 'b2', to: 'c4' });
    expect(bad.status).toBe(422);
    expect(bad.body.error).toMatchObject({ code: 'ILLEGAL_MOVE', details: { reason: 'pattern' } });
    expect(bad.body.error.message).toMatch(/^不能这样走：/);
    const ok = await g.red.req<XiangqiView>('POST', `/api/rooms/${g.id}/xiangqi/move`, { from: 'b2', to: 'b4' });
    expect(ok.status).toBe(200);
    const pushed = await ws.next((m) => m.type === 'room' && m.state.game === 'xiangqi' && m.state.moves.length === 1);
    if (pushed.type !== 'room' || pushed.state.game !== 'xiangqi') throw new Error('unexpected');
    expect(pushed.state.moves[0]).toMatchObject({ color: 'red', from: 'b2', to: 'b4', piece: 'cannon', revealed: 'rook' });
    expect(pushed.state.board.find((p) => p.at === 'b4')).toMatchObject({ covered: false, type: 'rook' });
    expect(pushed.state.turn).toBe('black');
    ws.close();
    // AC7：翻开后按真实身份（车）走：横走多格
    await g.black.req('POST', `/api/rooms/${g.id}/xiangqi/move`, { from: 'a6', to: 'a5' });
    const rook = await g.red.req<XiangqiView>('POST', `/api/rooms/${g.id}/xiangqi/move`, { from: 'b4', to: 'f4' });
    expect(rook.status).toBe(200);
  });

  it('AC13: captured covered piece shows its true identity to both players', async () => {
    const blackLayout = swap(POSITION_TYPES, 1, 0); // b9（马位）实为车
    const g = await startOnline({ red: POSITION_TYPES, black: blackLayout });
    const r = await g.red.req<XiangqiView>('POST', `/api/rooms/${g.id}/xiangqi/move`, { from: 'b2', to: 'b9' });
    expect(r.status).toBe(200);
    for (const c of [g.red, g.black]) {
      const v = (await c.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
      expect(v.captured.black).toEqual([{ type: 'rook', wasCovered: true }]);
      expect(v.moves[0].captured).toEqual({ type: 'rook', wasCovered: true });
    }
  });

  it('resign → +10 / −10, settled once, me + leaderboard updated; can go negative', async () => {
    const g = await startOnline();
    await g.red.req('POST', `/api/rooms/${g.id}/xiangqi/resign`);
    const room = h.app.ctx.registry.get(g.id) as XiangqiRoom;
    await room.settled();
    const v = (await g.red.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
    expect(v.status).toBe('ended');
    expect(v.result).toMatchObject({ winner: 'black', reason: 'resign' });
    expect(v.result?.scoreChanges).toEqual(
      expect.arrayContaining([
        { username: g.red.username, before: 0, after: -10 },
        { username: g.black.username, before: 0, after: 10 },
      ]),
    );
    expect((await g.red.req<Me>('GET', '/api/me')).body.score).toBe(-10);
    expect((await g.black.req<Me>('GET', '/api/me')).body.score).toBe(10);
    expect((await g.red.req<ErrorBody>('POST', `/api/rooms/${g.id}/xiangqi/resign`)).status).toBe(409);
    const n = await h.db.query('SELECT count(*)::int AS c FROM xiangqi_games');
    expect(n.rows[0].c).toBeGreaterThan(0);
    const lb = (await g.black.req<Leaderboard>('GET', '/api/leaderboard')).body;
    expect(lb.me).toMatchObject({ username: g.black.username, score: 10 });
    expect(lb.top.findIndex((r) => r.username === g.black.username)).toBeLessThan(lb.top.findIndex((r) => r.username === g.red.username));
    // 再来一局：回到准备阶段
    expect((await g.red.req('POST', `/api/rooms/${g.id}/xiangqi/rematch`)).status).toBe(204);
    expect((await g.red.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body.status).toBe('ready');
  });

  it('draw: accept → no score change; 3 offers max; reject recorded', async () => {
    const g = await startOnline();
    const base = `/api/rooms/${g.id}/xiangqi`;
    for (let i = 0; i < 3; i++) {
      expect((await g.red.req('POST', `${base}/draw-offer`)).status).toBe(204);
      expect((await g.red.req<ErrorBody>('POST', `${base}/draw-response`, { accept: false })).status).toBe(409);
      expect((await g.black.req('POST', `${base}/draw-response`, { accept: false })).status).toBe(204);
      const v = (await g.red.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
      expect(v.lastDrawRejectedBy).toBe('black');
      expect(v.me.drawOffersLeft).toBe(2 - i);
    }
    const limit = await g.red.req<ErrorBody>('POST', `${base}/draw-offer`);
    expect(limit.body.error).toMatchObject({ code: 'DRAW_LIMIT', message: '本局提和次数已用完' });
    await g.black.req('POST', `${base}/draw-offer`);
    await g.red.req('POST', `${base}/draw-response`, { accept: true });
    await (h.app.ctx.registry.get(g.id) as XiangqiRoom).settled();
    const v = (await g.red.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
    expect(v.result).toMatchObject({ winner: null, reason: 'draw-agreed' });
    expect((await g.red.req<Me>('GET', '/api/me')).body.score).toBe(0);
  });

  it('leaving during a game = resign; remaining player becomes host, room back to waiting', async () => {
    const g = await startOnline();
    await g.black.req('POST', `/api/rooms/${g.id}/leave`);
    const v = (await g.red.req<XiangqiView>('GET', `/api/rooms/${g.id}/state`)).body;
    expect(v.status).toBe('waiting');
    expect(v.result).toMatchObject({ winner: 'red', reason: 'resign' });
    expect((await g.black.req<Me>('GET', '/api/me')).body).toMatchObject({ score: -10, currentRoom: null });
    const list = await g.red.req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=xiangqi');
    expect(list.body.rooms.find((r) => r.id === g.id)).toMatchObject({ status: 'waiting', joinable: true, host: { username: g.red.username } });
  });
});

describe('xiangqi vs computer (AC4, AC-020)', () => {
  it('starts immediately, computer moves automatically and legally, no draw offers, resign counts', async () => {
    const p = await player();
    const room = await p.req<RoomSummary>('POST', '/api/computer-games');
    expect(room.body.kind).toBe('computer');
    let v = (await p.req<XiangqiView>('GET', `/api/rooms/${room.body.id}/state`)).body;
    expect(v.status).toBe('playing');
    expect(v.players.some((x) => x.isComputer)).toBe(true);
    const deadline = Date.now() + 10000;
    for (let moves = 0; moves < 3 && Date.now() < deadline; ) {
      v = (await p.req<XiangqiView>('GET', `/api/rooms/${room.body.id}/state`)).body;
      if (v.status !== 'playing') break;
      if (v.turn === v.me.color) {
        const mv = v.legalMoves[0];
        expect((await p.req('POST', `/api/rooms/${room.body.id}/xiangqi/move`, mv)).status).toBe(200);
        moves++;
      } else await new Promise((r) => setTimeout(r, 50));
    }
    v = (await p.req<XiangqiView>('GET', `/api/rooms/${room.body.id}/state`)).body;
    expect(v.moves.filter((m) => m.color !== v.me.color).length).toBeGreaterThanOrEqual(2);
    const draw = await p.req<ErrorBody>('POST', `/api/rooms/${room.body.id}/xiangqi/draw-offer`);
    expect(draw.body.error.code).toBe('NOT_ALLOWED_VS_COMPUTER');
    await p.req('POST', `/api/rooms/${room.body.id}/xiangqi/resign`);
    await (h.app.ctx.registry.get(room.body.id) as XiangqiRoom).settled();
    expect((await p.req<Me>('GET', '/api/me')).body.score).toBe(-10);
    // 再来一局直接开新局
    await p.req('POST', `/api/rooms/${room.body.id}/xiangqi/rematch`);
    expect((await p.req<XiangqiView>('GET', `/api/rooms/${room.body.id}/state`)).body.status).toBe('playing');
    await p.req('POST', `/api/rooms/${room.body.id}/leave`);
    await new Promise((r) => setTimeout(r, 50));
    expect((await p.req<Me>('GET', '/api/me')).body).toMatchObject({ score: -20, currentRoom: null });
  });
});

describe('test hooks', () => {
  it('reject wrong token with 404; validate layouts; delete user', async () => {
    const p = await player();
    const bad = await new Client(h.base).req('POST', '/api/test/xiangqi/next-layout', { username: p.username, red: POSITION_TYPES, black: POSITION_TYPES }, { 'x-test-hooks-token': 'nope' });
    expect(bad.status).toBe(404);
    const invalid = await new Client(h.base).req('POST', '/api/test/xiangqi/next-layout', { username: p.username, red: ['rook'], black: POSITION_TYPES }, { 'x-test-hooks-token': HOOK_TOKEN });
    expect(invalid.status).toBe(400);
    await p.req('POST', '/api/computer-games');
    const del = await new Client(h.base).req('DELETE', `/api/test/users/${p.username}`, undefined, { 'x-test-hooks-token': HOOK_TOKEN });
    expect(del.status).toBe(204);
    expect((await p.req('GET', '/api/me')).status).toBe(401);
  });
});
