import pg from 'pg';
import type { DbConfig } from '../config.js';

// bigint 列（chip_balance 等）按 JS number 读取：数值远小于 2^53。
pg.types.setTypeParser(20, (v) => Number(v));

export type Db = pg.Pool;

export function createPool(cfg: DbConfig, schema?: string): Db {
  return new pg.Pool({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    options: schema ? `-c search_path=${schema}` : undefined,
  });
}
