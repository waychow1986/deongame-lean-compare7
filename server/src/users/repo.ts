import type { Db } from '../db/pool.js';
import type { LeaderRow } from '../contract.js';

export type UserRow = { id: number; username: string; password_hash: string; score: number; chip_balance: number };

const COLS = 'id, username, password_hash, score, chip_balance';

export async function insertUser(db: Db, username: string, passwordHash: string): Promise<UserRow | null> {
  const r = await db.query<UserRow>(
    `INSERT INTO users (username, password_hash) VALUES ($1, $2) ON CONFLICT (username) DO NOTHING RETURNING ${COLS}`,
    [username, passwordHash],
  );
  return r.rows[0] ?? null;
}

export async function findByUsername(db: Db, username: string): Promise<UserRow | null> {
  const r = await db.query<UserRow>(`SELECT ${COLS} FROM users WHERE username = $1`, [username]);
  return r.rows[0] ?? null;
}

export async function findById(db: Db, id: number): Promise<UserRow | null> {
  const r = await db.query<UserRow>(`SELECT ${COLS} FROM users WHERE id = $1`, [id]);
  return r.rows[0] ?? null;
}

// 并列名次：1 + 积分严格高于我的人数（编码计划 5.1）。
export async function rankOfScore(db: Db, score: number): Promise<number> {
  const r = await db.query<{ c: string }>('SELECT count(*) AS c FROM users WHERE score > $1', [score]);
  return 1 + Number(r.rows[0].c);
}

export async function leaderboard(db: Db, limit = 100): Promise<LeaderRow[]> {
  const r = await db.query<{ rank: string; username: string; score: number }>(
    'SELECT RANK() OVER (ORDER BY score DESC) AS rank, username, score FROM users ORDER BY score DESC, id ASC LIMIT $1',
    [limit],
  );
  return r.rows.map((x) => ({ rank: Number(x.rank), username: x.username, score: x.score }));
}

export async function deleteUser(db: Db, id: number): Promise<void> {
  await db.query('DELETE FROM users WHERE id = $1', [id]);
}

export type XiangqiSettlement = {
  gameId: string;
  mode: 'online' | 'computer';
  redUserId: number | null;
  blackUserId: number | null;
  winner: 'red' | 'black' | null;
  reason: string;
  moveCount: number;
};

// 象棋结算（FR-050、FR-052）：主键保证每局只结算一次。返回各玩家结算前后的积分；已结算过时返回 null。
export async function settleXiangqi(db: Db, game: XiangqiSettlement): Promise<Map<number, { before: number; after: number }> | null> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO xiangqi_games (game_id, mode, red_user_id, black_user_id, winner, reason, move_count)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
      [game.gameId, game.mode, game.redUserId, game.blackUserId, game.winner, game.reason, game.moveCount],
    );
    if (ins.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }
    const out = new Map<number, { before: number; after: number }>();
    const sides: Array<['red' | 'black', number | null]> = [
      ['red', game.redUserId],
      ['black', game.blackUserId],
    ];
    for (const [color, uid] of sides) {
      if (uid === null) continue;
      const delta = game.winner === null ? 0 : game.winner === color ? 10 : -10;
      const r = await client.query<{ score: number }>('UPDATE users SET score = score + $2 WHERE id = $1 RETURNING score', [uid, delta]);
      if (r.rows[0]) out.set(uid, { before: r.rows[0].score - delta, after: r.rows[0].score });
    }
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

// 德州每手结算（FR-065）：一个事务写每人的输赢并更新余额。返回每人结算前后的余额。
export async function settlePokerHand(
  db: Db,
  handId: string,
  deltas: Array<{ userId: number; delta: number }>,
): Promise<Map<number, { before: number; after: number }>> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const out = new Map<number, { before: number; after: number }>();
    for (const d of deltas) {
      const r = await client.query<{ chip_balance: number }>(
        'UPDATE users SET chip_balance = chip_balance + $2 WHERE id = $1 RETURNING chip_balance',
        [d.userId, d.delta],
      );
      if (!r.rows[0]) continue; // 账号已被测试清理删除
      const after = r.rows[0].chip_balance;
      await client.query('INSERT INTO poker_hand_results (hand_id, user_id, delta, balance_after) VALUES ($1,$2,$3,$4)', [
        handId,
        d.userId,
        d.delta,
        after,
      ]);
      out.set(d.userId, { before: after - d.delta, after });
    }
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
