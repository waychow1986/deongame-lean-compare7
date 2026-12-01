import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, startHarness, type Harness } from './harness.js';
import type { ErrorBody, Me, RoomSummary } from '../../src/contract.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

async function player() {
  const c = new Client(h.base);
  await c.register();
  return c;
}

describe('lobby and rooms (AC2, AC-018, AC-019)', () => {
  it('open xiangqi room; another player sees it via push, joins; third gets ROOM_FULL', async () => {
    const a = await player();
    const b = await player();
    const c = await player();
    const wsB = await b.ws();
    wsB.send({ type: 'subscribe', channel: 'lobby', game: 'xiangqi' });
    await wsB.next((m) => m.type === 'lobby');
    const created = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ game: 'xiangqi', kind: 'online', players: 1, capacity: 2, status: 'waiting', joinable: true });
    const pushed = await wsB.next((m) => m.type === 'lobby' && m.rooms.some((r) => r.id === created.body.id));
    expect(pushed.type).toBe('lobby');
    const joined = await b.req<RoomSummary>('POST', `/api/rooms/${created.body.id}/join`);
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({ players: 2, status: 'ready', joinable: false });
    const full = await c.req<ErrorBody>('POST', `/api/rooms/${created.body.id}/join`);
    expect(full.status).toBe(409);
    expect(full.body.error).toMatchObject({ code: 'ROOM_FULL', message: '该房间刚刚满员，无法加入' });
    const list = await c.req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=xiangqi');
    expect(list.body.rooms.find((r) => r.id === created.body.id)).toMatchObject({ joinable: false, players: 2 });
    wsB.close();
  });

  it('rooms list is newest first and excludes computer games', async () => {
    const a = await player();
    const b = await player();
    const c = await player();
    const r1 = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
    await new Promise((r) => setTimeout(r, 5));
    const r2 = await b.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
    const comp = await c.req<RoomSummary>('POST', '/api/computer-games');
    expect(comp.status).toBe(201);
    const list = await a.req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=xiangqi');
    const ids = list.body.rooms.map((r) => r.id);
    expect(ids.indexOf(r2.body.id)).toBeLessThan(ids.indexOf(r1.body.id));
    expect(ids).not.toContain(comp.body.id);
    expect((await a.req('GET', '/api/rooms?game=chess')).status).toBe(400);
  });

  it('one room per player: create / join / computer rejected with ALREADY_IN_ROOM + currentRoom', async () => {
    const a = await player();
    const b = await player();
    const room = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'poker' });
    const other = await b.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
    for (const [m, p] of [
      ['POST', '/api/rooms'],
      ['POST', `/api/rooms/${other.body.id}/join`],
      ['POST', '/api/computer-games'],
    ] as const) {
      const r = await a.req<ErrorBody>(m, p, p === '/api/rooms' ? { game: 'xiangqi' } : undefined);
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('ALREADY_IN_ROOM');
      expect(r.body.error.details.currentRoom).toMatchObject({ id: room.body.id, game: 'poker' });
      expect(r.body.error.message).toContain('同一时间只能在一个房间');
    }
    const me = await a.req<Me>('GET', '/api/me');
    expect(me.body.currentRoom).toMatchObject({ id: room.body.id, game: 'poker', kind: 'online' });
  });

  it('host leaving a waiting xiangqi room dissolves it; guest gets room-closed; leave then allowed elsewhere', async () => {
    const a = await player();
    const b = await player();
    const room = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
    await b.req('POST', `/api/rooms/${room.body.id}/join`);
    const wsB = await b.ws();
    wsB.send({ type: 'subscribe', channel: 'room', roomId: room.body.id });
    await wsB.next((m) => m.type === 'room');
    expect((await a.req('POST', `/api/rooms/${room.body.id}/leave`)).status).toBe(204);
    const closed = await wsB.next((m) => m.type === 'room-closed');
    expect(closed).toMatchObject({ type: 'room-closed', reason: 'dissolved' });
    const list = await a.req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=xiangqi');
    expect(list.body.rooms.map((r) => r.id)).not.toContain(room.body.id);
    expect((await b.req<Me>('GET', '/api/me')).body.currentRoom).toBeNull();
    expect((await a.req('POST', '/api/rooms', { game: 'xiangqi' })).status).toBe(201);
    expect((await a.req<ErrorBody>('POST', `/api/rooms/nope/leave`)).status).toBe(403);
    wsB.close();
  });

  it('guest leaving returns room to waiting', async () => {
    const a = await player();
    const b = await player();
    const room = await a.req<RoomSummary>('POST', '/api/rooms', { game: 'xiangqi' });
    await b.req('POST', `/api/rooms/${room.body.id}/join`);
    await b.req('POST', `/api/rooms/${room.body.id}/leave`);
    const list = await a.req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=xiangqi');
    expect(list.body.rooms.find((r) => r.id === room.body.id)).toMatchObject({ status: 'waiting', players: 1, joinable: true });
  });

  it('poker room: host auto-seated, others can join while playing, full at 9 seated', async () => {
    const players = await Promise.all(Array.from({ length: 10 }, () => player()));
    const room = await players[0].req<RoomSummary>('POST', '/api/rooms', { game: 'poker' });
    expect(room.body).toMatchObject({ players: 1, capacity: 9, status: 'poker-waiting', joinable: true });
    for (let i = 1; i < 9; i++) {
      expect((await players[i].req('POST', `/api/rooms/${room.body.id}/join`)).status).toBe(200);
      expect((await players[i].req('POST', `/api/rooms/${room.body.id}/poker/sit`, { seat: i + 1 })).status).toBe(200);
      if (i === 1) {
        const s = await players[0].req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=poker');
        expect(s.body.rooms.find((r) => r.id === room.body.id)?.status).toBe('poker-playing');
      }
    }
    const list = await players[0].req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=poker');
    expect(list.body.rooms.find((r) => r.id === room.body.id)).toMatchObject({ players: 9, status: 'full', joinable: false });
    const r = await players[9].req<ErrorBody>('POST', `/api/rooms/${room.body.id}/join`);
    expect(r.body.error.code).toBe('ROOM_FULL');
    for (const p of players.slice(0, 9)) await p.req('POST', `/api/rooms/${room.body.id}/leave`);
    const after = await players[9].req<{ rooms: RoomSummary[] }>('GET', '/api/rooms?game=poker');
    expect(after.body.rooms.map((x) => x.id)).not.toContain(room.body.id);
  });

  it('a subscribe sent immediately on open is not lost (subscribe arrives before auth completes)', async () => {
    const a = await player();
    const b = await player();
    for (let i = 0; i < 5; i++) {
      const ws = await new Promise<import('ws').WebSocket>((resolve, reject) => {
        import('ws').then(({ default: WebSocket }) => {
          const w = new WebSocket(h.base.replace('http', 'ws') + '/api/ws', { headers: { cookie: b.cookie } });
          w.once('open', () => {
            w.send(JSON.stringify({ type: 'subscribe', channel: 'lobby', game: 'xiangqi' }));
            resolve(w);
          });
          w.once('error', reject);
        });
      });
      const got = await new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(false), 1500);
        ws.on('message', (d) => {
          if (JSON.parse(String(d)).type === 'lobby') {
            clearTimeout(t);
            resolve(true);
          }
        });
      });
      expect(got).toBe(true);
      ws.close();
    }
    void a;
  });

  it('websocket rejects foreign origin and unauthenticated', async () => {
    const a = await player();
    const { WsClient } = await import('./harness.js');
    const url = h.base.replace('http', 'ws') + '/api/ws';
    const codeOf = (c: InstanceType<typeof WsClient>) => new Promise<number>((res) => c.ws.once('close', (code) => res(code)));
    const foreign = await WsClient.open(url, a.cookie, 'http://evil.example');
    expect(await codeOf(foreign)).toBe(4403);
    const anon = await WsClient.open(url, '');
    expect(await codeOf(anon)).toBe(4401);
  });
});
