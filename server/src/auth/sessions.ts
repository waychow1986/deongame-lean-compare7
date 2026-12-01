import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/pool.js';

export const SESSION_DAYS = 30;
export const SESSION_COOKIE = 'sid';

const digest = (token: string) => createHash('sha256').update(token).digest();

// 库中只存令牌的 SHA-256（编码计划第 1 节）。
export async function createSession(db: Db, userId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query(`INSERT INTO sessions (token_sha256, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [
    digest(token),
    userId,
    SESSION_DAYS,
  ]);
  return token;
}

export async function sessionUser(db: Db, token: string | undefined): Promise<number | null> {
  if (!token || token.length > 100) return null;
  const r = await db.query<{ user_id: number }>('SELECT user_id FROM sessions WHERE token_sha256 = $1 AND expires_at > now()', [digest(token)]);
  return r.rows[0]?.user_id ?? null;
}

export async function deleteSession(db: Db, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.query('DELETE FROM sessions WHERE token_sha256 = $1', [digest(token)]);
}
