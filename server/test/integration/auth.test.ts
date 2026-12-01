import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, startHarness, uname, type Harness } from './harness.js';
import type { ErrorBody, Me } from '../../src/contract.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

describe('accounts (AC1, AC-017)', () => {
  it('register → 201 + cookie, score 0 / chips 1000, then /api/me works', async () => {
    const c = new Client(h.base);
    const name = uname();
    const r = await c.req<Me>('POST', '/api/auth/register', { username: name, password: 'secret1', confirmPassword: 'secret1' });
    expect(r.status).toBe(201);
    expect(c.cookie).toMatch(/^sid=/);
    expect(r.body).toMatchObject({ username: name, score: 0, chipBalance: 1000, currentRoom: null });
    const me = await c.req<Me>('GET', '/api/me');
    expect(me.status).toBe(200);
    expect(me.body.username).toBe(name);
  });

  it('accepts Chinese usernames and 2/16 char boundaries; rejects 1/17, symbols, short/long password, mismatch', async () => {
    const c = new Client(h.base);
    const ok = ['张三' + Math.random().toString(36).slice(2, 6), 'a' + Math.random().toString(36).slice(2, 3), 'x'.repeat(10) + Math.random().toString(36).slice(2, 8)];
    for (const u of ok) {
      const r = await new Client(h.base).req('POST', '/api/auth/register', { username: u, password: '123456', confirmPassword: '123456' });
      expect(r.status, u).toBe(201);
    }
    const bad: Array<[Record<string, string>, string]> = [
      [{ username: 'a', password: '123456', confirmPassword: '123456' }, 'username'],
      [{ username: 'a'.repeat(17), password: '123456', confirmPassword: '123456' }, 'username'],
      [{ username: 'ab-c', password: '123456', confirmPassword: '123456' }, 'username'],
      [{ username: uname(), password: '12345', confirmPassword: '12345' }, 'password'],
      [{ username: uname(), password: '1'.repeat(21), confirmPassword: '1'.repeat(21) }, 'password'],
      [{ username: uname(), password: '123456', confirmPassword: '1234567' }, 'confirmPassword'],
    ];
    for (const [body, field] of bad) {
      const r = await c.req<ErrorBody>('POST', '/api/auth/register', body);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION_FAILED');
      expect((r.body.error.details.fields as Record<string, string>)[field]).toBeTruthy();
    }
  });

  it('duplicate username → 409 USERNAME_TAKEN; case differs → allowed', async () => {
    const name = 'Dup' + Math.random().toString(36).slice(2, 8);
    await new Client(h.base).register(name);
    const r = await new Client(h.base).req<ErrorBody>('POST', '/api/auth/register', { username: name, password: 'secret1', confirmPassword: 'secret1' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('USERNAME_TAKEN');
    expect(r.body.error.message).toBe('该用户名已被注册');
    const r2 = await new Client(h.base).req('POST', '/api/auth/register', { username: name.toLowerCase(), password: 'secret1', confirmPassword: 'secret1' });
    expect(r2.status).toBe(201);
  });

  it('login ok; wrong password and unknown user both 401 with the same message', async () => {
    const name = uname();
    await new Client(h.base).register(name, 'rightpw1');
    const c = new Client(h.base);
    const ok = await c.req<Me>('POST', '/api/auth/login', { username: name, password: 'rightpw1' });
    expect(ok.status).toBe(200);
    expect(ok.body.username).toBe(name);
    const wrong = await new Client(h.base).req<ErrorBody>('POST', '/api/auth/login', { username: name, password: 'wrongpw1' });
    const unknown = await new Client(h.base).req<ErrorBody>('POST', '/api/auth/login', { username: uname(), password: 'rightpw1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toEqual(unknown.body.error);
    expect(wrong.body.error).toMatchObject({ code: 'INVALID_CREDENTIALS', message: '用户名或密码错误' });
  });

  it('unauthenticated requests → 401; logout invalidates the session', async () => {
    const anon = new Client(h.base);
    for (const p of ['/api/me', '/api/leaderboard', '/api/rooms?game=xiangqi']) {
      const r = await anon.req<ErrorBody>('GET', p);
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('UNAUTHENTICATED');
    }
    const c = new Client(h.base);
    await c.register();
    const saved = c.cookie;
    expect((await c.req('POST', '/api/auth/logout')).status).toBe(204);
    c.cookie = saved;
    expect((await c.req('GET', '/api/me')).status).toBe(401);
  });

  it('password hash is never plain text', async () => {
    const name = uname();
    await new Client(h.base).register(name, 'plainpw1');
    const r = await h.db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE username=$1', [name]);
    expect(r.rows[0].password_hash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(r.rows[0].password_hash).not.toContain('plainpw1');
  });

  it('healthz is ok', async () => {
    const r = await new Client(h.base).req<{ status: string }>('GET', '/healthz');
    expect(r).toEqual({ status: 200, body: { status: 'ok' } });
  });
});
