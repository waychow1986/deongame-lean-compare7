import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import type { Db } from './db/pool.js';
import type { Logger } from './log.js';
import type { Ctx } from './context.js';
import { ApiError } from './errors.js';
import { RoomRegistry } from './lobby/rooms.js';
import { Hub } from './realtime/hub.js';
import { SESSION_COOKIE, sessionUser } from './auth/sessions.js';
import { authRoutes } from './auth/routes.js';
import { buildMe, userRoutes } from './users/routes.js';
import { lobbyRoutes } from './lobby/routes.js';
import { xiangqiRoutes } from './xiangqi/routes.js';
import { pokerRoutes } from './poker/routes.js';
import { testHookRoutes } from './testhooks/routes.js';

export type AppOptions = {
  db: Db;
  log: Logger;
  testHooksSha256: string | null;
  webDir?: string | null;
  computerDelayMs?: number;
  heartbeatMs?: number;
};

export type App = { app: FastifyInstance; ctx: Ctx; hub: Hub };

const DEFAULT_WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'web');

export async function createApp(opts: AppOptions): Promise<App> {
  const app = Fastify({
    loggerInstance: opts.log as unknown as FastifyBaseLogger,
    trustProxy: true,
    disableRequestLogging: false,
    bodyLimit: 64 * 1024,
  });

  const registry = new RoomRegistry();
  const ctxPartial = {
    db: opts.db,
    log: opts.log,
    now: () => Date.now(),
    registry,
    test: { pendingLayouts: new Map(), pendingDecks: new Map() },
    computerDelayMs: opts.computerDelayMs ?? 800,
  };
  const hub = new Hub(registry, (uid) => buildMe(ctx, uid), opts.log, opts.heartbeatMs ?? 15000);
  const ctx: Ctx = { ...ctxPartial, notify: hub };

  await app.register(fastifyCookie);
  await app.register(fastifyWebsocket, { options: { maxPayload: 4096 } });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) {
      req.log.info({ code: err.code }, 'request rejected');
      return reply.status(err.status).send(err.toBody());
    }
    const e = err as { statusCode?: number; code?: string; message?: string };
    if (e.statusCode === 415) {
      return reply.status(415).send({ error: { code: 'VALIDATION_FAILED', message: '请求体必须是 JSON', details: {} } });
    }
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(400).send({ error: { code: 'VALIDATION_FAILED', message: '请求不合法', details: {} } });
    }
    req.log.error({ err, event: 'unhandled_error' }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'INTERNAL', message: '服务器开小差了，请稍后再试', details: {} } });
  });

  app.get('/healthz', async (_req, reply) => {
    try {
      await opts.db.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      return reply.status(503).send({ status: 'unavailable' });
    }
  });

  // WebSocket：同源校验 + Cookie 认证（编码计划 6.6）。
  app.get('/api/ws', { websocket: true }, async (socket, req) => {
    // 认证是异步的：期间收到的消息先缓存，认证后交给中枢，避免丢失开连即发的订阅
    const early: unknown[] = [];
    const buffer = (d: unknown) => void early.push(d);
    socket.on('message', buffer);
    const origin = req.headers.origin;
    if (origin) {
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        /* invalid */
      }
      const host = req.headers['x-forwarded-host'] ?? req.headers.host;
      if (originHost !== host) {
        socket.close(4403, 'forbidden origin');
        return;
      }
    }
    const uid = await sessionUser(opts.db, req.cookies?.[SESSION_COOKIE]).catch(() => null);
    if (uid === null) {
      socket.close(4401, 'unauthenticated');
      return;
    }
    socket.off('message', buffer);
    if (socket.readyState !== socket.OPEN) return;
    hub.attach(socket, uid, early);
  });

  authRoutes(app, ctx);
  userRoutes(app, ctx);
  lobbyRoutes(app, ctx);
  xiangqiRoutes(app, ctx);
  pokerRoutes(app, ctx);
  if (opts.testHooksSha256) testHookRoutes(app, ctx, opts.testHooksSha256);

  const webDir = opts.webDir === undefined ? DEFAULT_WEB_DIR : opts.webDir;
  const hasWeb = webDir !== null && existsSync(join(webDir, 'index.html'));
  if (hasWeb) {
    await app.register(fastifyStatic, { root: webDir, wildcard: false, index: false });
    app.get('/*', (req, reply) => {
      const p = req.url.split('?')[0];
      const file = join(webDir, p);
      if (p.startsWith('/assets/') || (p !== '/' && existsSync(file) && file.startsWith(webDir))) {
        return reply.sendFile(p.slice(1));
      }
      return reply.type('text/html').sendFile('index.html');
    });
  }
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Not Found', details: {} } });
    }
    return reply.status(404).send('Not Found');
  });

  app.addHook('onClose', async () => {
    hub.close();
    for (const r of registry.all()) r.dispose();
  });

  return { app, ctx, hub };
}
