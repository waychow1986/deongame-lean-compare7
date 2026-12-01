import { randomBytes, createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { readDbConfig } from '../../src/config.js';
import { createPool, type Db } from '../../src/db/pool.js';
import { migrate } from '../../src/db/migrate.js';
import { createApp, type App } from '../../src/app.js';
import { createLogger } from '../../src/log.js';
import type { WsServerMessage } from '../../src/contract.js';

export const HOOK_TOKEN = randomBytes(16).toString('hex');

export type Harness = { app: App; base: string; db: Db; close: () => Promise<void> };

// 进程内启动应用（随机端口），在临时 schema it_<随机> 中迁移与运行，结束时删除该 schema（编码计划第 10 节）。
export async function startHarness(opts: { computerDelayMs?: number } = {}): Promise<Harness> {
  const cfg = readDbConfig();
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool(cfg);
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPool(cfg, schema);
  await migrate(db);
  const app = await createApp({
    db,
    log: createLogger(process.env.IT_LOG_LEVEL ?? 'silent'),
    testHooksSha256: createHash('sha256').update(HOOK_TOKEN).digest('hex'),
    webDir: null,
    computerDelayMs: opts.computerDelayMs ?? 0,
    heartbeatMs: 0,
  });
  await app.app.listen({ host: '127.0.0.1', port: 0 });
  const port = (app.app.server.address() as AddressInfo).port;
  return {
    app,
    db,
    base: `http://127.0.0.1:${port}`,
    close: async () => {
      await app.app.close();
      await db.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

export class Client {
  cookie = '';
  constructor(readonly base: string) {}

  async req<T = unknown>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
    const h: Record<string, string> = { ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (body !== undefined) h['content-type'] = 'application/json';
    const res = await fetch(this.base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie');
    if (sc) {
      const m = /sid=([^;]*)/.exec(sc);
      if (m) this.cookie = m[1] ? `sid=${m[1]}` : '';
    }
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
  }

  async register(username = uname(), password = 'secret123') {
    const r = await this.req<{ id: number; username: string }>('POST', '/api/auth/register', { username, password, confirmPassword: password });
    if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }

  ws(): Promise<WsClient> {
    return WsClient.open(this.base.replace('http', 'ws') + '/api/ws', this.cookie);
  }
}

export class WsClient {
  messages: WsServerMessage[] = [];
  private waiters: Array<{ pred: (m: WsServerMessage) => boolean; resolve: (m: WsServerMessage) => void }> = [];
  constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as WsServerMessage;
      this.messages.push(m);
      this.waiters = this.waiters.filter((w) => {
        if (w.pred(m)) {
          w.resolve(m);
          return false;
        }
        return true;
      });
    });
  }
  static open(url: string, cookie: string, origin?: string): Promise<WsClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, { headers: { cookie, ...(origin ? { origin } : {}) } });
      ws.once('open', () => resolve(new WsClient(ws)));
      ws.once('error', reject);
    });
  }
  send(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }
  next(pred: (m: WsServerMessage) => boolean, timeoutMs = 5000): Promise<WsServerMessage> {
    const found = this.messages.find(pred);
    if (found) {
      this.messages = this.messages.filter((m) => m !== found);
      return Promise.resolve(found);
    }
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('ws wait timeout')), timeoutMs);
      this.waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(t);
          this.messages = this.messages.filter((x) => x !== m);
          resolve(m);
        },
      });
    });
  }
  close() {
    this.ws.close();
  }
}

export function uname(): string {
  return 'it' + randomBytes(5).toString('hex');
}
