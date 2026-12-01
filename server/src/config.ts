// 只从环境变量读取配置（编码计划 9.2）。
export type DbConfig = { host: string; port: number; database: string; user: string; password: string; ssl: boolean };
export type Config = { port: number; db: DbConfig; testHooksSha256: string | null; logLevel: string };

export function readDbConfig(env: NodeJS.ProcessEnv = process.env): DbConfig {
  const authMode = env.AIDH_DEP_GAME_DB_AUTH_MODE ?? 'credential';
  if (authMode !== 'credential') {
    throw new Error(`AIDH_DEP_GAME_DB_AUTH_MODE=${authMode} 不受支持：只实现了 credential（用户名与口令）`);
  }
  const address = required(env, 'AIDH_DEP_GAME_DB_ADDRESS');
  const idx = address.lastIndexOf(':');
  const host = idx > 0 ? address.slice(0, idx) : address;
  const port = idx > 0 ? Number(address.slice(idx + 1)) : 5432;
  if (!Number.isInteger(port) || port <= 0) throw new Error('AIDH_DEP_GAME_DB_ADDRESS 的端口不合法');
  const sslmode = (env.AIDH_DEP_GAME_DB_SSLMODE ?? 'disable').toLowerCase();
  return {
    host,
    port,
    database: required(env, 'AIDH_DEP_GAME_DB_DATABASE'),
    user: required(env, 'AIDH_DEP_GAME_DB_USER'),
    password: env.AIDH_DEP_GAME_DB_PASSWORD ?? '',
    ssl: sslmode !== 'disable',
  };
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const digest = env.AIDH_SECRET_TEST_HOOKS_TOKEN_SHA256?.trim().toLowerCase() || null;
  if (digest !== null && !/^[0-9a-f]{64}$/.test(digest)) {
    throw new Error('AIDH_SECRET_TEST_HOOKS_TOKEN_SHA256 必须是 64 位十六进制');
  }
  return {
    port: Number(env.PORT ?? 8080),
    db: readDbConfig(env),
    testHooksSha256: digest,
    logLevel: env.LOG_LEVEL ?? 'info',
  };
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`缺少环境变量 ${name}`);
  return v;
}
