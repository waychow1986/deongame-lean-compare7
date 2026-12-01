import { useEffect, useState } from 'react';
import type { Leaderboard } from '../../../server/src/contract';
import { api } from '../api';
import { readSettlement, useAuth } from '../auth';
import { Avatar } from '../components/TopBar';

export function LeaderboardPage() {
  const { me } = useAuth();
  const [data, setData] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const score = me?.score;
  useEffect(() => {
    api<Leaderboard>('GET', '/api/leaderboard').then(setData, (e: Error) => setError(e.message));
  }, [score]);
  // 刚结算后：积分 原 → 新，名次 原 → 新（LF-017；10 分钟内的结算）
  const s = readSettlement();
  const recent = s && Date.now() - s.at < 10 * 60_000 && data ? s : null;
  const rankAfter = data?.me.rank ?? recent?.rankAfter ?? 0;
  const rankDiff = recent ? recent.rankBefore - rankAfter : 0;
  const podium = data ? [data.top[1], data.top[0], data.top[2]] : [];
  const inTop = data?.top.some((r) => r.username === data.me.username);
  return (
    <main className="page" style={{ maxWidth: 820 }}>
      <h2 style={{ margin: '0 0 4px' }}>积分排行榜 · 中国象棋（盲棋）</h2>
      <p className="muted small" style={{ margin: '0 0 20px' }}>按象棋积分从高到低排列，每局结算后实时更新。显示前 100 名；积分相同名次并列。</p>
      {recent && (
        <div className="alert ok" role="status">
          {recent.scoreAfter > recent.scoreBefore ? '你刚赢了一局' : recent.scoreAfter < recent.scoreBefore ? '你刚输了一局' : '你刚下完一局'}：积分 {recent.scoreBefore} → <b>{recent.scoreAfter}</b>，名次 第 {recent.rankBefore} 名 → <b>第 {rankAfter} 名</b>{' '}
          {rankDiff > 0 ? <span className="up">↑{rankDiff}</span> : rankDiff < 0 ? <span className="down">↓{-rankDiff}</span> : null}
        </div>
      )}
      {error && <div className="alert error" role="alert">{error}</div>}
      {!data ? (
        !error && <div className="loading"><span className="spinner" />加载中…</div>
      ) : (
        <>
          <div className="podium" aria-label="前三名">
            {podium.map((r, i) =>
              r ? (
                <div className={`p ${i === 1 ? 'first' : ''}`} key={r.username}>
                  <div className="medal" aria-hidden="true">{['🥈', '🥇', '🥉'][i]}</div>
                  <Avatar name={r.username} color={['#2f5d50', '#b3412b', '#6b4fa0'][i]} />
                  <b>{r.username}</b>
                  <div className={`muted ${r.score < 0 ? 'neg' : ''}`}>{r.score}</div>
                  <div className="small muted">第 {r.rank} 名</div>
                </div>
              ) : null,
            )}
          </div>
          {/* 列表在卡片内滚动；“我的名次”在滚动区域之外，固定显示在列表可见区域底部（FR-080、LF-017） */}
          <div className="card lb-card" data-testid="leaderboard-card">
            <div className="lb-scroll" data-testid="leaderboard-scroll">
              <table className="list lb-table" aria-label="积分排行榜">
                <LbCols />
                <thead>
                  <tr>
                    <th className="rank">名次</th>
                    <th>玩家</th>
                    <th className="score">象棋积分</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top.map((r) => {
                    const mine = r.username === data.me.username;
                    return (
                      <tr key={r.username} className={mine ? 'mine' : ''} aria-current={mine ? 'true' : undefined}>
                        <td className="rank">{r.rank}</td>
                        <td className="name"><b>{r.username}{mine ? '（我）' : ''}</b></td>
                        <td className={`score ${r.score < 0 ? 'neg' : ''}`}><b>{r.score}</b></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="lb-me" role="region" aria-label="我的名次">
              <table className="list lb-table">
                <LbCols />
                <tbody>
                  <tr className="mine">
                    <td className="rank">{data.me.rank}</td>
                    <td className="name">
                      <b>{data.me.username}（我）</b>
                      {!inTop && <span className="small muted"> · 未进入前 100 名</span>}
                      {recent && rankDiff !== 0 && <span className={rankDiff > 0 ? 'up' : 'down'}> {rankDiff > 0 ? `↑${rankDiff}` : `↓${-rankDiff}`}</span>}
                    </td>
                    <td className={`score ${data.me.score < 0 ? 'neg' : ''}`}><b>{data.me.score}</b></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </main>
  );
}

/** 两张表共用列宽，使“我的名次”行与列表对齐。 */
function LbCols() {
  return (
    <colgroup>
      <col style={{ width: 60 }} />
      <col />
      <col style={{ width: 120 }} />
    </colgroup>
  );
}
