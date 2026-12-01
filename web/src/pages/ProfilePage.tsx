import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import { fmt } from '../api';
import { useAuth } from '../auth';

export function ProfilePage() {
  const { me, logout, refresh } = useAuth();
  const nav = useNavigate();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  if (!me) return null;
  return (
    <main className="page" style={{ maxWidth: 720 }}>
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ display: 'inline-flex' }}>
            <span className="avatar" style={{ width: 64, height: 64, fontSize: 28 }} aria-hidden="true">{[...me.username][0]}</span>
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, overflowWrap: 'anywhere' }}>{me.username}</h2>
          </div>
          <span className="spacer" />
          <button className="btn" onClick={async () => { await logout(); nav('/login'); }}>退出登录</button>
        </div>
        <div className="stats">
          <section className="stat-card" aria-label="象棋积分">
            <div className="muted">象棋积分</div>
            <div className={`big ${me.score < 0 ? 'neg' : ''}`}>{me.score}</div>
            <div className="small muted">
              排行榜第 <b>{me.rank}</b> 名 · <Link to="/leaderboard">查看排行榜</Link>
            </div>
            <div className="small muted" style={{ marginTop: 8 }}>赢 +10 · 输 −10 · 和棋 0；和电脑对局同样计分；积分可以为负。</div>
          </section>
          <section className="stat-card" aria-label="德州扑克筹码余额">
            <div className="muted">德州扑克筹码余额</div>
            <div className={`big ${me.chipBalance < 0 ? 'neg' : ''}`}>{fmt(me.chipBalance)}</div>
            <div className="small muted" style={{ marginTop: 8 }}>与象棋积分相互独立。每次入座带入 1000，每手输赢计入余额；余额为负也可以继续玩。</div>
          </section>
        </div>
      </div>
    </main>
  );
}
