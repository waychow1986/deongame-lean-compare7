import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Color, XiangqiView } from '../../../server/src/contract';
import { api, ApiFailure } from '../api';
import { useAuth } from '../auth';
import { useChannel, useCountdown } from '../ws';
import { Dialog } from '../components/Dialog';
import { Avatar } from '../components/TopBar';
import { colorName, glyph, pieceName, typeWord } from '../components/pieces';

const FILES = 'abcdefghi';
const X = (c: number) => ((66 + c * 56) / 580) * 100;
const Y = (r: number) => ((68 + r * 56) / 640) * 100;

function BoardLines() {
  const x = (c: number) => 66 + c * 56;
  const y = (r: number) => 68 + r * 56;
  const lines: string[] = [];
  for (let r = 0; r < 10; r++) lines.push(`M${x(0)} ${y(r)}H${x(8)}`);
  for (let c = 0; c < 9; c++) {
    if (c === 0 || c === 8) lines.push(`M${x(c)} ${y(0)}V${y(9)}`);
    else lines.push(`M${x(c)} ${y(0)}V${y(4)}`, `M${x(c)} ${y(5)}V${y(9)}`);
  }
  for (const [a, b] of [[0, 2], [7, 9]]) lines.push(`M${x(3)} ${y(a)}L${x(5)} ${y(b)}`, `M${x(5)} ${y(a)}L${x(3)} ${y(b)}`);
  return (
    <svg viewBox="0 0 580 640" aria-hidden="true">
      <g stroke="#6b4a1f" strokeWidth="1.4" fill="none">
        <rect x={x(0) - 6} y={y(0) - 6} width={8 * 56 + 12} height={9 * 56 + 12} strokeWidth="2.5" />
        <path d={lines.join('')} />
      </g>
      <g fill="#6b4a1f" fontSize="28" fontFamily="KaiTi,STKaiti,'Noto Serif SC',serif" textAnchor="middle">
        <text x={x(1.6)} y={y(4.5) + 10}>{"楚\u3000河"}</text>
        <text x={x(6.4)} y={y(4.5) + 10}>{"汉\u3000界"}</text>
      </g>
    </svg>
  );
}

const REASON_TEXT = (reason: string, loser: Color | null) => {
  const l = loser ? `${colorName(loser)}方` : '';
  switch (reason) {
    case 'checkmate': return `${l}被将死`;
    case 'stalemate': return `${l}无子可走（困毙）`;
    case 'resign': return `${l}认输`;
    case 'timeout': return `${l}超过 60 秒未走棋，超时判负`;
    case 'disconnect': return `${l}掉线超过 60 秒未回来，判负`;
    default: return '双方同意和棋';
  }
};

function moveText(m: XiangqiView['moves'][number]) {
  const opp: Color = m.color === 'red' ? 'black' : 'red';
  const who = m.revealed ? `盖子（${typeWord(m.color, m.piece)}位）` : pieceName(m.color, m.piece);
  let s = `第 ${m.n} 步 ${colorName(m.color)}：${who}${m.revealed ? '' : ' '}${m.from}→${m.to}`;
  if (m.captured) s += `，吃 ${m.captured.wasCovered ? `${colorName(opp)}方盖子（是「${pieceName(opp, m.captured.type)}」）` : pieceName(opp, m.captured.type)}`;
  if (m.revealed) s += `，翻开为「${pieceName(m.color, m.revealed)}」`;
  return s;
}

function Timer({ label, deadline, serverNow, active }: { label: string; deadline: number | null; serverNow: number; active: boolean }) {
  const left = useCountdown(active ? deadline : null, serverNow);
  return (
    <div className={`timer ${left !== null && left <= 10 ? 'low' : ''}`} role="timer" aria-label={label}>
      {active && left !== null ? left : 60}
      <small>秒{active ? '' : ' · 等待'}</small>
    </div>
  );
}

function Offline({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  const left = useCountdown(deadline, serverNow);
  return (
    <div className="status-off" role="status" aria-label="对手连接状态">
      ● 已掉线，60 秒内未回来判负 {left}
    </div>
  );
}

function DrawOfferDialog({ v, from, onAnswer }: { v: XiangqiView; from: string; onAnswer: (a: boolean) => void }) {
  const left = useCountdown(v.drawOffer!.deadline, v.serverNow);
  return (
    <Dialog title={`${from} 提议和棋`} label="提议和棋">
      <p>同意后本局以和棋结束，双方积分不变。</p>
      <p className="small muted">30 秒内不回应视为拒绝（剩余 <b>{left}</b> 秒）</p>
      <div className="actions">
        <button className="btn" onClick={() => onAnswer(false)}>拒绝</button>
        <button className="btn primary" onClick={() => onAnswer(true)}>同意和棋</button>
      </div>
    </Dialog>
  );
}

export function XiangqiPage() {
  const { roomId = '' } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const [v, setV] = useState<XiangqiView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((s: XiangqiView) => {
    setV((prev) => (prev && prev.version > s.version ? prev : s));
  }, []);

  useEffect(() => {
    document.body.classList.add('xq-bg');
    return () => document.body.classList.remove('xq-bg');
  }, []);

  useEffect(() => {
    api<XiangqiView>('GET', `/api/rooms/${roomId}/state`).then(apply, (e: ApiFailure) => setError(e.message));
  }, [roomId, apply]);

  useChannel({ type: 'subscribe', channel: 'room', roomId }, (m) => {
    if (m.type === 'room' && m.state.roomId === roomId && m.state.game === 'xiangqi') apply(m.state);
    if (m.type === 'room-closed' && m.roomId === roomId) {
      nav('/lobby', { replace: true, state: { notice: m.reason === 'dissolved' ? '房主已离开，房间已解散' : '你已不在这个房间中' } });
    }
  });

  // 局面变化时清除选中与临时提示
  const moveCount = v?.moves.length ?? 0;
  useEffect(() => {
    setSel(null);
  }, [moveCount, v?.status]);
  useEffect(() => {
    setHint(null);
  }, [v?.turn, v?.status]);

  const myColor = v?.me.color ?? null;
  const flip = myColor === 'black';
  const pieceAt = useMemo(() => new Map((v?.board ?? []).map((p) => [p.at, p])), [v?.board]);
  const targets = useMemo(() => new Set((v?.legalMoves ?? []).filter((m) => m.from === sel).map((m) => m.to)), [v?.legalMoves, sel]);

  if (error) {
    return (
      <main className="page">
        <div className="alert error" role="alert">{error}</div>
        <button className="btn" onClick={() => nav('/lobby')}>返回大厅</button>
      </main>
    );
  }
  if (!v || !me) return <div className="loading"><span className="spinner" />加载中…</div>;

  const myTurn = v.status === 'playing' && v.turn === myColor;
  const mePlayer = v.players.find((p) => p.username === me.username);
  const opp = v.players.find((p) => p.username !== me.username) ?? null;
  const oppColor: Color | null = opp?.color ?? (myColor ? (myColor === 'red' ? 'black' : 'red') : null);
  const last = v.moves[v.moves.length - 1];
  const resultKey = v.result ? `${v.moves.length}-${v.result.reason}-${v.result.winner}` : null;
  const showResult = v.result && dismissed !== resultKey && (v.status === 'ended' || v.status === 'waiting');

  async function post(path: string, body?: unknown) {
    setBusy(true);
    try {
      const r = await api<XiangqiView | null>('POST', `/api/rooms/${roomId}/xiangqi/${path}`, body);
      if (r && typeof r === 'object' && 'roomId' in r) apply(r);
      return true;
    } catch (e) {
      setHint(e instanceof Error ? e.message : '操作失败');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function click(at: string) {
    if (!v || !myTurn || busy) return;
    const p = pieceAt.get(at);
    if (p && p.color === myColor) {
      setSel(at);
      const has = v.legalMoves.some((m) => m.from === at);
      if (p.covered) {
        setHint(`这枚棋子还盖着，第一步按它所在位置的「${typeWord(p.color, p.positionType!)}」走，走完翻开${has ? '' : ' · 这枚棋子现在没有合法走法'}`);
      } else setHint(has ? null : '这枚棋子现在没有合法走法');
      return;
    }
    if (!sel) return;
    const from = sel;
    const moving = pieceAt.get(from);
    setSel(null);
    const ok = await post('move', { from, to: at });
    if (ok && moving?.covered) {
      // 翻开提示（FR-024、LF-009）
      const r = await api<XiangqiView>('GET', `/api/rooms/${roomId}/state`).catch(() => null);
      const mv = r?.moves.find((m) => m.from === from && m.to === at && m.color === myColor);
      if (r) apply(r);
      if (mv?.revealed) {
        const t = mv.revealed;
        setHint(`翻开了：「${pieceName(myColor!, t)}」，此后按「${pieceName(myColor!, t)}」的走法走${t === 'elephant' || t === 'advisor' ? '，可以过河' : ''}`);
      }
    }
  }

  async function leave() {
    if (v?.status === 'playing') {
      setConfirmLeave(true);
      return;
    }
    await api('POST', `/api/rooms/${roomId}/leave`).catch(() => undefined);
    nav('/lobby');
  }

  const statusHint = (() => {
    if (hint) return hint;
    if (v.status === 'waiting') return '等待对手加入';
    if (v.status === 'ready') return '等待双方准备';
    if (v.status === 'ended') return '对局已结束';
    if (v.lastDrawRejectedBy && v.lastDrawRejectedBy !== myColor) return '对方拒绝了和棋，对局继续';
    if (v.drawOffer && v.drawOffer.from === myColor) return '已向对方提和，等待回应…';
    if (myTurn) return v.inCheck === myColor ? '被将军！轮到你走棋' : '轮到你走棋';
    return v.kind === 'computer' ? '电脑思考中…' : '等待对方走棋…';
  })();

  const points = [];
  for (let r = 0; r < 10; r++) {
    for (let f = 0; f < 9; f++) {
      const at = `${FILES[f]}${r}`;
      const p = pieceAt.get(at);
      const col = flip ? 8 - f : f;
      const row = flip ? r : 9 - r;
      const label = p
        ? p.covered
          ? `${colorName(p.color)}方盖子（${typeWord(p.color, p.positionType!).replace('兵卒', p.color === 'red' ? '兵' : '卒')}位）`
          : `${colorName(p.color)}${pieceName(p.color, p.type!)}`
        : '空';
      const isTarget = targets.has(at);
      const isLast = last && last.to === at;
      const clickable = myTurn && ((p && p.color === myColor) || sel !== null);
      points.push(
        <button
          key={at}
          type="button"
          className={`pt ${clickable ? 'can' : ''} ${sel === at ? 'sel' : ''} ${isLast ? 'last' : ''}`}
          style={{ left: `${X(col)}%`, top: `${Y(row)}%` }}
          aria-label={`${at} ${label}`}
          aria-pressed={sel === at ? true : undefined}
          tabIndex={clickable ? 0 : -1}
          onClick={() => void click(at)}
        >
          {last && last.from === at && <span className="from" aria-hidden="true" />}
          {p && (
            <span className={`pc ${p.color === 'red' ? 'r' : 'b'} ${p.covered ? 'cov' : ''} ${isLast && last.revealed ? 'flip' : ''}`} aria-hidden="true">
              {p.covered ? '' : glyph(p.color, p.type!)}
            </span>
          )}
          {isTarget && <span className={`dot ${p ? 'cap' : ''}`} aria-hidden="true" />}
        </button>,
      );
    }
  }

  const capList = (c: Color) => (
    <ul className="caps" aria-label={`${colorName(c)}方被吃的棋子`}>
      {v.captured[c].length === 0 && <li className="small muted" style={{ listStyle: 'none' }}>暂无</li>}
      {v.captured[c].map((p, i) => (
        <li
          key={i}
          className={`cap ${c === 'red' ? 'r' : 'b'} ${p.wasCovered ? 'wc' : ''}`}
          data-g={glyph(c, p.type)}
          title={p.wasCovered ? '被吃时还盖着，吃掉后公开身份' : undefined}
        >
          <span className="sr-only">{`${pieceName(c, p.type)}${p.wasCovered ? '（盖）' : ''}`}</span>
        </li>
      ))}
    </ul>
  );

  const sideTag = (c: Color | null) => (c ? <span className={`side ${c === 'red' ? 'r' : 'b'}`}>{c === 'red' ? '红方' : '黑方'}</span> : null);
  const myChange = v.result?.scoreChanges.find((s) => s.username === me.username);
  const outcome = v.result ? (v.result.winner === null ? 'draw' : v.result.winner === myColor ? 'win' : 'lose') : null;

  return (
    <>
      <div className="room-head">
        <h2>{v.name} · 中国象棋（盲棋）</h2>
        <span className={`tag ${v.kind === 'computer' ? 'blue' : 'green'}`}>{v.kind === 'computer' ? '和电脑' : '联机对战'}</span>
        <span className="spacer" />
        <button className="btn" onClick={() => void leave()}>离开房间</button>
      </div>
      <main className="room">
        <div className="col-left">
          <div className={`player opp-card ${v.status === 'playing' && v.turn === oppColor ? 'turn' : ''}`} aria-label="对手">
            {opp ? (
              <>
                <div className="top">
                  <Avatar name={opp.username} color="#2f5d50" />
                  <div>
                    <b>{opp.username}</b> {sideTag(opp.color)}
                    <div className="small muted">{opp.isComputer ? '电脑 · 一个难度' : `积分 ${opp.score}`}</div>
                  </div>
                </div>
                <Timer label="对手步时" deadline={v.turnDeadline} serverNow={v.serverNow} active={v.status === 'playing' && v.turn === oppColor} />
                {!opp.connected && opp.disconnectDeadline && <Offline deadline={opp.disconnectDeadline} serverNow={v.serverNow} />}
                {!opp.connected && !opp.disconnectDeadline && !opp.isComputer && <div className="status-off" role="status" aria-label="对手连接状态">● 暂时离开了房间画面</div>}
              </>
            ) : (
              <div className="muted">等待对手加入…</div>
            )}
          </div>
          <div className="panel">
            <h4>{oppColor ? colorName(oppColor) : '黑'}方被吃的棋子</h4>
            {capList(oppColor ?? 'black')}
            <p className="small muted" style={{ margin: '8px 0 0' }}>带「盖」的是被吃时还盖着的棋子，吃掉后双方都能看到真实身份。</p>
          </div>
          <div className="panel small">
            <h4>盲棋规则</h4>
            <div className="muted">
              · 将帅明放，其余 15 枚随机打乱后盖上<br />· 盖着的棋子按<b>所在位置</b>原本的棋子走第一步，走完即翻开
              <br />· 翻开后按真实身份走，<b>象、士可以过河</b>
              <br />· 每步限时 60 秒，超时或掉线 60 秒未回判负
              <br />· 赢 +10，输 −10，和棋 0
            </div>
          </div>
        </div>
        <div className="board-outer">
          <div className="board-wrap">
            <BoardLines />
            <div role="group" aria-label="棋盘">{points}</div>
            {v.lastDrawRejectedBy && v.lastDrawRejectedBy !== myColor && v.status === 'playing' && (
              <p className="banner alert warn">对方拒绝了和棋，对局继续</p>
            )}
            {v.status === 'waiting' && !showResult && (
              <div className="overlay-wait">
                <h3>等待对手加入…</h3>
                <p className="muted">房间已出现在大厅列表中，其他玩家可以加入。</p>
                <p className="small muted">开房者离开时房间解散</p>
              </div>
            )}
            {v.status === 'ready' && (
              <div className="overlay-wait">
                <h3>对手已到齐：{v.players.map((p) => p.username).join(' vs ')}</h3>
                <p className="muted">双方都点「准备」后开局，执红执黑随机决定，红方先走。</p>
                <p>
                  {v.players.map((p) => (
                    <span key={p.username} className={`tag ${p.ready ? 'green' : 'gray'}`} style={{ margin: '0 4px' }}>
                      {p.username === me.username ? '我' : p.username} {p.ready ? '已准备' : '未准备'}
                    </span>
                  ))}
                </p>
                {mePlayer?.ready ? (
                  <button className="btn lg" disabled>已准备，等待对方…</button>
                ) : (
                  <button className="btn primary lg" disabled={busy} onClick={() => void post('ready')}>准备</button>
                )}
              </div>
            )}
            <div className="hintbar" role="status" aria-label="对局提示" aria-live="polite">{statusHint}</div>
          </div>
        </div>
        <div className="col-right">
          <div className={`player me-card ${myTurn ? 'turn' : ''}`} aria-label="我">
            <div className="top">
              <Avatar name={me.username} />
              <div>
                <b>{me.username}（我）</b> {sideTag(myColor)}
                <div className="small muted">积分 {mePlayer?.score ?? me.score}</div>
              </div>
            </div>
            <Timer label="我的步时" deadline={v.turnDeadline} serverNow={v.serverNow} active={myTurn} />
            {v.status === 'playing' && (
              <>
                <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                  {v.kind === 'online' && (
                    <button className="btn" disabled={busy || v.drawOffer !== null || v.me.drawOffersLeft <= 0} onClick={() => void post('draw-offer')}>
                      提和
                    </button>
                  )}
                  <button className="btn" disabled={busy} onClick={() => void post('resign')}>认输</button>
                </div>
                {v.kind === 'online' && (
                  <div className="small muted" style={{ marginTop: 6 }}>
                    每局最多提和 3 次（还剩 {v.me.drawOffersLeft} 次），对方 30 秒不回应视为拒绝
                  </div>
                )}
              </>
            )}
            {v.status === 'ended' && (
              <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                <button className="btn primary" onClick={() => void post('rematch')}>再来一局</button>
                <button className="btn" onClick={() => void leave()}>返回大厅</button>
              </div>
            )}
          </div>
          <div className="panel">
            <h4>{myColor ? colorName(myColor) : '红'}方被吃的棋子</h4>
            {capList(myColor ?? 'red')}
          </div>
          <div className="panel">
            <h4>走棋记录</h4>
            <ol className="log" aria-label="走棋记录">
              {v.moves.length === 0 && <li className="muted">还没有走棋</li>}
              {v.moves.map((m) => (
                <li key={m.n} className={m.revealed || m.captured?.wasCovered ? 'rv' : ''}>{moveText(m)}</li>
              ))}
            </ol>
          </div>
        </div>
      </main>

      {v.status === 'playing' && v.drawOffer && v.drawOffer.from !== myColor && (
        <DrawOfferDialog v={v} from={opp?.username ?? '对方'} onAnswer={(a) => void post('draw-response', { accept: a })} />
      )}
      {confirmLeave && v.status === 'playing' && (
        <Dialog title="离开房间？" label="离开房间" onClose={() => setConfirmLeave(false)}>
          <p>对局还在进行中，离开即视为<b>认输</b>，本局判负，积分 −10。</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirmLeave(false)}>继续下棋</button>
            <button
              className="btn primary"
              onClick={async () => {
                setConfirmLeave(false);
                await api('POST', `/api/rooms/${roomId}/leave`).catch(() => undefined);
                nav('/lobby');
              }}
            >
              认输并离开
            </button>
          </div>
        </Dialog>
      )}
      {showResult && v.result && (
        <Dialog
          className="result"
          label="对局结果"
          title={<h2 style={{ color: outcome === 'win' ? '#c0392b' : outcome === 'lose' ? '#555' : '#2f5d50' }}>{outcome === 'win' ? '胜利' : outcome === 'lose' ? '失败' : '和棋'}</h2>}
          onClose={() => setDismissed(resultKey)}
        >
          <p className="muted" style={{ textAlign: 'center' }}>
            {REASON_TEXT(v.result.reason, v.result.winner ? (v.result.winner === 'red' ? 'black' : 'red') : null)}
          </p>
          <div className="delta">
            {myChange ? (
              <>
                积分 {myChange.before} → <b className={myChange.after > myChange.before ? 'pos' : myChange.after < myChange.before ? 'neg' : ''}>{myChange.after}</b>
                （{myChange.after === myChange.before ? '不变' : myChange.after > myChange.before ? `+${myChange.after - myChange.before}` : `−${myChange.before - myChange.after}`}）
              </>
            ) : (
              <span className="muted">积分结算中…</span>
            )}
          </div>
          <p className="small muted" style={{ textAlign: 'center' }}>排行榜名次已同步更新</p>
          <div className="actions" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => void leave()}>返回大厅</button>
            <button className="btn" onClick={() => setDismissed(resultKey)}>查看棋盘</button>
            {(v.status === 'ended' || v.kind === 'computer') && (
              <button className="btn primary" onClick={() => void post('rematch')}>再来一局</button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
