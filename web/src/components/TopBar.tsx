import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useAuth } from '../auth';
import { fmt } from '../api';
import { useSocketUp } from '../ws';

export function Avatar({ name, size, color }: { name: string; size?: 'sm'; color?: string }) {
  return (
    <span className={`avatar ${size ?? ''}`} style={color ? { background: color } : undefined} aria-hidden="true">
      {[...name][0] ?? '?'}
    </span>
  );
}

export function TopBar() {
  const { me, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const up = useSocketUp();
  const [showLost, setShowLost] = useState(false);
  useEffect(() => {
    if (up) {
      setShowLost(false);
      return;
    }
    const t = window.setTimeout(() => setShowLost(true), 1500);
    return () => window.clearTimeout(t);
  }, [up]);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  if (!me) return null;
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : '');
  return (
    <header className="topbar">
      <div className="logo">
        DeonGame<small>对战游戏大厅</small>
      </div>
      <nav className="nav" aria-label="主导航">
        <NavLink to="/lobby" className={cls}>大厅</NavLink>
        <NavLink to="/leaderboard" className={cls}>排行榜</NavLink>
        <NavLink to="/me" className={cls}>我的</NavLink>
      </nav>
      <div className="spacer" />
      <div className="me" ref={ref}>
        <span className="stat">
          象棋积分
          <b role="status" aria-label="象棋积分" className={me.score < 0 ? 'neg' : ''}>{me.score}</b>
        </span>
        <span className="stat">
          德州筹码
          <b role="status" aria-label="德州筹码余额" className={me.chipBalance < 0 ? 'neg' : ''}>{fmt(me.chipBalance)}</b>
        </span>
        <button className="me-menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Avatar name={me.username} />
          <span className="me-name">{me.username}</span> ▾
        </button>
        <div className={`dropdown ${open ? 'open' : ''}`} role="menu">
          <div className="row">
            <b>{me.username}</b>
            <div className="small muted">象棋积分 {me.score} · 第 {me.rank} 名</div>
            <div className="small muted">德州筹码余额 {fmt(me.chipBalance)}</div>
          </div>
          <button role="menuitem" className="item" onClick={() => { setOpen(false); nav('/me'); }}>我的信息</button>
          <button role="menuitem" className="item" onClick={() => { setOpen(false); nav('/leaderboard'); }}>积分排行榜</button>
          <button role="menuitem" className="item" onClick={async () => { setOpen(false); await logout(); nav('/login'); }}>退出登录</button>
        </div>
      </div>
      {showLost && <div className="conn-lost" role="status">连接已断开，正在重新连接…</div>}
    </header>
  );
}
