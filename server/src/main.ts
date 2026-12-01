import { readConfig } from './config.js';
import { createLogger } from './log.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';

async function main() {
  const cfg = readConfig();
  const log = createLogger(cfg.logLevel);
  const db = createPool(cfg.db);
  const applied = await migrate(db);
  log.info({ event: 'migrated', applied }, 'database migrations done');
  const { app } = await createApp({ db, log, testHooksSha256: cfg.testHooksSha256 });
  await app.listen({ host: '0.0.0.0', port: cfg.port });
  log.info({ event: 'started', port: cfg.port, testHooks: cfg.testHooksSha256 !== null }, 'server started');

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    log.info({ event: 'shutdown', signal }, 'shutting down');
    await app.close().catch(() => undefined);
    await db.end().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((e) => {
  // 启动失败：以 fatal 记录（不含配置取值）后退出
  createLogger().fatal({ event: 'startup_failed', err: (e as Error).message }, 'startup failed');
  process.exit(1);
});
