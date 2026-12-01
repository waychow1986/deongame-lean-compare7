import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { CurrentRoom, Game, Leaderboard, RoomStatus, RoomSummary } from '../../../server/src/contract';
import { api, ApiFailure, fmt } from '../api';
import { useAuth } from '../auth';
import { useChannel } from '../ws';
import { Dialog } from '../components/Dialog';
import { Avatar } from '../components/TopBar';

export const GAME_LABEL: Record<Game, string> = { xiangqi: '中国象棋 · 盲棋', poker: '德州扑克' };
const AVATAR_COLORS = ['#b3412b', '#2f5d50', '#6b4fa0', '#888', '#888'];

export function roomPath(r: { id: string; game: Game }) {
  return r.game === 'xiangqi' ? `/xiangqi/${r.id}` : `/poker/${r.id}`;
}

const STATUS_TAG: Record<RoomStatus, { text: string; cls: string }> = {
  waiting: { text: '等待对手', cls: 'green' },
  ready: { text: '已满', cls: 'gray' },
  playing: { text: '对局中', cls: 'gray' },
  ended: { text: '已满', cls: 'gray' },
  'poker-waiting': { text: '等待开局', cls: 'green' },
  'poker-playing': { text: '进行中 · 下一手可加入', cls: 'blue' },
  full: { text: '已满', cls: 'gray' },
};

function inProgress(rooms: RoomSummary[]) {
  return rooms.filter((r) => r.status === 'playing' || r.status === 'poker-playing' || (r.status === 'full' && r.game === 'poker')).length;
}

export function LobbyPage() {
  const { me, refresh } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [game, setGame] = useState<Game>(() => (sessionStorage.getItem('deongame:lobbyGame') as Game) || 'xiangqi');
  const [rooms, setRooms] = useState<Record<Game, RoomSummary[] | null>>({ xiangqi: null, poker: null });
  const [onlyJoinable, setOnlyJoinable] = useState(false);
  const [creating, setCreating] = useState<Game | null>(null);
  const [toast, setToast] = useState<string | null>(() => (loc.state as { notice?: string } | null)?.notice ?? null);
  const [inRoom, setInRoom] = useState<{ message: string; room: CurrentRoom } | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sessionStorage.setItem('deongame:lobbyGame', game);
  }, [game]);

  const loadOther = useCallback(async (g: Game) => {
    try {
      const r = await api<{ rooms: RoomSummary[] }>('GET', `/api/rooms?game=${g}`);
      setRooms((x) => ({ ...x, [g]: r.rooms }));
    } catch {
      /* 列表加载失败时保留旧数据 */
    }
  }, []);

  useChannel({ type: 'subscribe', channel: 'lobby', game }, (m) => {
    if (m.type === 'lobby') {
      setRooms((x) => ({ ...x, [m.game]: m.rooms }));
      void loadOther(m.game === 'xiangqi' ? 'poker' : 'xiangqi');
    }
  });

  useEffect(() => {
    void loadOther('xiangqi');
    void loadOther('poker');
    void refresh();
    api<Leaderboard>('GET', '/api/leaderboard').then(setBoard, () => undefined);
  }, [loadOther, refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  function handleError(e: unknown) {
    if (e instanceof ApiFailure && e.code === 'ALREADY_IN_ROOM') {
      setInRoom({ message: e.message, room: e.details.currentRoom as CurrentRoom });
      void refresh();
    } else if (e instanceof ApiFailure && (e.code === 'ROOM_FULL' || e.code === 'ROOM_NOT_FOUND')) {
      setToast(e.code === 'ROOM_FULL' ? '该房间刚刚满员，无法加入。请选择其他房间或自己开一个。' : '房间不存在或已解散。');
      void loadOther(game);
    } else {
      setToast(e instanceof Error ? e.message : '操作失败');
    }
  }

  async function run(fn: () => Promise<RoomSummary>) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      nav(roomPath(r));
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  const openCreate = (g: Game) => {
    if (me?.currentRoom) {
      setInRoom({ message: `你正在「${me.currentRoom.name}」中，同一时间只能在一个房间。`, room: me.currentRoom });
      return;
    }
    setCreating(g);
  };

  if (!me) return null;
  const current = me.currentRoom;
  const banner = inRoom ?? (current ? { message: `你正在「${current.name}」（${current.kind === 'computer' ? '和电脑对局' : GAME_LABEL[current.game]}）中，同一时间只能在一个房间。`, room: current } : null);
  const list = rooms[game];
  const shown = list ? (onlyJoinable ? list.filter((r) => r.joinable) : list) : null;
  const cap = game === 'xiangqi' ? 2 : 9;
  const top5 = board?.top.slice(0, 5) ?? [];
  const meInTop = top5.some((r) => r.username === me.username);

  return (
    <main className="page">
      {toast && (
        <div className="toast" role="alert">
          {toast}
        </div>
      )}
      {banner && (
        <div className="alert warn" role="alert">
          {banner.message}
          <Link to={roomPath(banner.room)} style={{ marginLeft: 8 }}>回到对局</Link>
        </div>
      )}
      <div className="layout">
        <div>
          <div className="games">
            {(['xiangqi', 'poker'] as const).map((g) => (
              <section
                key={g}
                className={`game ${g === 'xiangqi' ? 'xq' : 'pk'} ${game === g ? 'on' : ''}`}
                aria-label={GAME_LABEL[g]}
                onClick={() => setGame(g)}
              >
                <span className="online">{rooms[g] ? `${inProgress(rooms[g]!)} 桌${g === 'xiangqi' ? '对局中' : '进行中'}` : ''}</span>
                <h2>
                  <button
                    role="tab"
                    aria-selected={game === g}
                    style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit', padding: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setGame(g);
                    }}
                  >
                    {g === 'xiangqi' ? '♜ ' : '♠ '}
                    {GAME_LABEL[g]}
                  </button>
                </h2>
                {g === 'xiangqi' ? (
                  <p>除将帅外棋子随机盖上，走一步翻一枚；翻开的象、士可以过河。每步限时 60 秒。</p>
                ) : (
                  <p>无限注，2～9 人一桌。每次入座带入 1000 筹码，余额可以为负，随时可继续玩。每次行动限时 30 秒。</p>
                )}
                <button className="btn" disabled={busy} onClick={(e) => { e.stopPropagation(); openCreate(g); }}>开房间</button>
                {g === 'xiangqi' && (
                  <button className="btn ghost" disabled={busy} onClick={(e) => { e.stopPropagation(); void run(() => api('POST', '/api/computer-games')); }}>
                    和电脑下一局
                  </button>
                )}
              </section>
            ))}
          </div>
          <div className="card">
            <div className="head">
              <h3>{game === 'xiangqi' ? '象棋盲棋' : '德州扑克'} · 房间列表</h3>
              <span className="filter" role="radiogroup" aria-label="筛选">
                <label className={!onlyJoinable ? 'on' : ''}>
                  <input type="radio" name="filter" checked={!onlyJoinable} onChange={() => setOnlyJoinable(false)} />
                  全部
                </label>
                <label className={onlyJoinable ? 'on' : ''}>
                  <input type="radio" name="filter" checked={onlyJoinable} onChange={() => setOnlyJoinable(true)} />
                  只看可加入
                </label>
              </span>
              <span className="spacer" />
              <span className="muted small">列表自动刷新 · 按创建时间从新到旧</span>
            </div>
            {shown === null ? (
              <div className="loading">
                <span className="spinner" />
                正在加载房间…
              </div>
            ) : shown.length === 0 ? (
              <div className="empty">
                <div className="icon">{game === 'xiangqi' ? '♜' : '♠'}</div>
                {list && list.length > 0 ? '现在没有可加入的房间' : '现在还没有房间'}
                <br />
                <br />
                <button className="btn primary" onClick={() => openCreate(game)}>开一个房间</button>
                {game === 'xiangqi' && (
                  <>
                    {' '}
                    <button className="btn" onClick={() => void run(() => api('POST', '/api/computer-games'))}>先和电脑下一局</button>
                  </>
                )}
              </div>
            ) : (
              <div className="table-scroll">
                <table className="list" aria-label="房间列表">
                  <thead>
                    <tr>
                      <th>房间</th>
                      <th>{game === 'xiangqi' ? '房主（积分）' : '房主'}</th>
                      <th>人数</th>
                      <th>状态</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => {
                      const tag = STATUS_TAG[r.status];
                      const mine = current?.id === r.id;
                      return (
                        <tr key={r.id} className={r.joinable || mine ? '' : 'full'}>
                          <td><b>{r.name}</b></td>
                          <td>
                            {r.host.username}
                            {game === 'xiangqi' && <span className="muted"> ({r.host.score})</span>}
                          </td>
                          <td>{r.players} / {cap}</td>
                          <td><span className={`tag ${tag.cls}`}>{tag.text}</span></td>
                          <td style={{ textAlign: 'right' }}>
                            {mine ? (
                              <Link className="btn" to={roomPath(r)}>回到房间</Link>
                            ) : r.joinable ? (
                              <button className="btn primary" aria-label={`加入 ${r.name}`} disabled={busy} onClick={() => void run(() => api('POST', `/api/rooms/${r.id}/join`))}>
                                加入
                              </button>
                            ) : (
                              <button className="btn" disabled>已满</button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="small muted" style={{ textAlign: 'center', paddingTop: 10 }}>共 {list!.length} 个房间</div>
              </div>
            )}
          </div>
        </div>
        <aside className="side">
          <div className="card" style={{ marginBottom: 16 }}>
            <h4>我的信息</h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Avatar name={me.username} />
              <div>
                <b>{me.username}</b>
                <div className="small muted">排行榜第 {me.rank} 名</div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }} className="small">
              <span className="muted">象棋积分</span>
              <b style={{ fontSize: 16 }} className={me.score < 0 ? 'neg' : ''}>{me.score}</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }} className="small">
              <span className="muted">德州筹码余额</span>
              <b style={{ fontSize: 16 }} className={me.chipBalance < 0 ? 'neg' : ''}>{fmt(me.chipBalance)}</b>
            </div>
            {me.chipBalance <= 0 && <p className="small muted" style={{ margin: '8px 0 0' }}>余额为 0 或负数也可以照常入座德州扑克。</p>}
          </div>
          <div className="card">
            <h4>
              积分排行榜 <Link to="/leaderboard" className="small" style={{ float: 'right', fontWeight: 'normal' }}>全部 ›</Link>
            </h4>
            {board === null ? (
              <div className="small muted">加载中…</div>
            ) : (
              <>
                {top5.map((r, i) => (
                  <div className="rk" key={r.username}>
                    <span className={`n ${r.rank <= 3 ? 'top' : ''}`}>{r.rank}</span>
                    <Avatar name={r.username} size="sm" color={AVATAR_COLORS[i]} />
                    <span className="nm">{r.username}{r.username === me.username ? '（我）' : ''}</span>
                    <b className={r.score < 0 ? 'neg' : ''}>{r.score}</b>
                  </div>
                ))}
                {!meInTop && (
                  <div className="rk" style={{ borderTop: '1px dashed #eee', marginTop: 6, paddingTop: 10 }}>
                    <span className="n">{me.rank}</span>
                    <Avatar name={me.username} size="sm" />
                    <span className="nm">{me.username}（我）</span>
                    <b className={me.score < 0 ? 'neg' : ''}>{me.score}</b>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
      {creating && (
        <Dialog title={creating === 'xiangqi' ? '开一个象棋盲棋房间' : '开一个德州扑克房间'} onClose={() => setCreating(null)}>
          <div className="field">
            <label>游戏</label>
            <div className="radio-row" role="radiogroup" aria-label="游戏">
              <label>
                <input type="radio" name="g" checked={creating === 'xiangqi'} onChange={() => setCreating('xiangqi')} /> 中国象棋 · 盲棋（2 人）
              </label>
              <label>
                <input type="radio" name="g" checked={creating === 'poker'} onChange={() => setCreating('poker')} /> 德州扑克（2～9 人）
              </label>
            </div>
          </div>
          <div className="field">
            <label htmlFor="room-name">房间名称</label>
            <input id="room-name" value={`${me.username}的房间`} disabled />
            <div className="hint">自动生成，不需填写</div>
          </div>
          {creating === 'xiangqi' ? (
            <div className="alert info small">开房后等待另一位玩家加入；两人都点「准备」后开局，执红执黑随机决定。</div>
          ) : (
            <div className="alert info small">开房后你自动入座并带入 1000 筹码；盲注 小盲 5 / 大盲 10；至少 2 人入座即自动开始。</div>
          )}
          <div className="actions">
            <button className="btn" onClick={() => setCreating(null)}>取消</button>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => {
                const g = creating;
                setCreating(null);
                void run(() => api('POST', '/api/rooms', { game: g }));
              }}
            >
              开房间
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
