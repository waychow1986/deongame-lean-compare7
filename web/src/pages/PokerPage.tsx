import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Card, PokerView } from '../../../server/src/contract';
import { api, ApiFailure, fmt, signed } from '../api';
import { describeHandResult } from '../../../server/src/poker/result-text';
import { useAuth } from '../auth';
import { useChannel, useCountdown } from '../ws';
import { Dialog } from '../components/Dialog';

// 座位在桌面上的位置（左 %，上 px@560 高），下标 0 为“我”的位置（与原型一致）
const POS: Array<[number, number]> = [[50, 410], [24, 392], [9, 225], [20, 40], [40, 0], [60, 0], [80, 40], [91, 225], [76, 392]];
const SUIT: Record<string, [string, string]> = { s: ['♠', '黑桃'], h: ['♥', '红桃'], d: ['♦', '方块'], c: ['♣', '梅花'] };
const rankText = (r: string) => (r === 'T' ? '10' : r);
export const cardText = (c: Card) => `${SUIT[c[1]][1]}${rankText(c[0])}`;

function CardView({ c, sm }: { c: Card | null | 'back'; sm?: boolean }) {
  if (c === null) return <span className={`card-x ph ${sm ? 'sm' : ''}`} aria-hidden="true" />;
  if (c === 'back') return <span className={`card-x back ${sm ? 'sm' : ''}`} aria-hidden="true" />;
  const red = c[1] === 'h' || c[1] === 'd';
  // 点数与花色由 CSS 伪元素绘制，元素文字只有中文牌名（如“红桃A”）
  return (
    <span className={`card-x ${red ? 'red' : ''} ${sm ? 'sm' : ''}`} title={cardText(c)} data-r={rankText(c[0])} data-s={SUIT[c[1]][0]}>
      <span className="sr-only">{cardText(c)}</span>
    </span>
  );
}

function SeatTimer({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  const left = useCountdown(deadline, serverNow) ?? 0;
  return (
    <div className="tbar" aria-hidden="true">
      <i style={{ width: `${(left / 30) * 100}%` }} />
    </div>
  );
}

function ActTimer({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  const left = useCountdown(deadline, serverNow);
  return (
    <span className="small" style={{ color: '#ffd666', marginLeft: 6 }} role="timer" aria-label="行动倒计时">
      ⏱ {left} 秒
    </span>
  );
}

function NextHand({ at, serverNow }: { at: number; serverNow: number }) {
  const left = useCountdown(at, serverNow);
  return <span className="small" style={{ color: '#9fb5aa' }}>{left && left > 0 ? `${left} 秒后开始下一手` : '即将开始下一手'}</span>;
}

const STATUS_TEXT: Record<string, string> = {
  'sitting-out-until-next-hand': '下一手开始参与',
  folded: '已弃牌',
  'all-in': '全下',
  waiting: '等待开局',
};
const ACTION_TEXT = (a: NonNullable<PokerView['seats'][number]['lastAction']>) => {
  const auto = a.auto ? '超时 · 自动' : '';
  switch (a.type) {
    case 'fold': return `${auto}弃牌`;
    case 'check': return `${auto}过牌`;
    case 'call': return `跟注 ${a.amount}`;
    case 'raise': return `加注到 ${a.amount}`;
    case 'allin': return `全下 ${a.amount}`;
    default: return `盲注 ${a.amount}`;
  }
};

export function PokerPage() {
  const { roomId = '' } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const [v, setV] = useState<PokerView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [sitAt, setSitAt] = useState<number | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [raiseTo, setRaiseTo] = useState(0);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((s: PokerView) => setV((prev) => (prev && prev.version > s.version ? prev : s)), []);

  useEffect(() => {
    document.body.classList.add('pk-bg');
    return () => document.body.classList.remove('pk-bg');
  }, []);
  useEffect(() => {
    api<PokerView>('GET', `/api/rooms/${roomId}/state`).then(apply, (e: ApiFailure) => setError(e.message));
  }, [roomId, apply]);
  useChannel({ type: 'subscribe', channel: 'room', roomId }, (m) => {
    if (m.type === 'room' && m.state.roomId === roomId && m.state.game === 'poker') apply(m.state);
    if (m.type === 'room-closed' && m.roomId === roomId) nav('/lobby', { replace: true, state: { notice: '牌桌已关闭' } });
  });

  const opts = v?.me.options ?? null;
  useEffect(() => {
    if (opts) setRaiseTo(opts.minRaiseTo);
  }, [opts?.minRaiseTo, v?.toActSeat, v?.stage]); // 新一轮行动时重置加注额
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [msg]);

  if (error) {
    return (
      <main className="page">
        <div className="alert error" role="alert">{error}</div>
        <button className="btn" onClick={() => nav('/lobby')}>返回大厅</button>
      </main>
    );
  }
  if (!v || !me) return <div className="loading"><span className="spinner" />加载中…</div>;

  const mySeat = v.me.seat;
  const offset = mySeat ? mySeat - 1 : 0;
  const live = ['preflop', 'flop', 'turn', 'river'].includes(v.stage);
  const mine = mySeat ? v.seats[mySeat - 1] : null;
  const inHand = live && mine && (mine.status === 'active' || mine.status === 'all-in');
  // 只把真正赢得底池的座位标为赢家；只拿回未被跟注部分的不算（LF-016）
  const winnerSeats = new Set(v.lastResult && !live ? v.lastResult.pots.filter((p) => p.kind !== 'refund').flatMap((p) => p.winners.map((w) => w.seat)) : []);

  async function action(type: string, amount?: number) {
    setBusy(true);
    try {
      apply(await api<PokerView>('POST', `/api/rooms/${roomId}/poker/action`, { type, amount }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function sit(seat: number) {
    setSitAt(null);
    try {
      apply(await api<PokerView>('POST', `/api/rooms/${roomId}/poker/sit`, { seat }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '入座失败');
    }
  }

  async function leave() {
    if (inHand) {
      setConfirmLeave(true);
      return;
    }
    await api('POST', `/api/rooms/${roomId}/leave`).catch(() => undefined);
    nav('/lobby');
  }

  const resultLine = live || !v.lastResult ? '' : describeHandResult(v.lastResult.pots);
  // 一手结束后，退回的未被跟注部分不算作底池（与结果文字一致，LF-016）
  const ended = (v.stage === 'showdown' || v.stage === 'between-hands') && v.lastResult !== null;
  const potList = ended ? v.lastResult!.pots.filter((p) => p.kind !== 'refund') : v.pots;
  const potTotal = ended ? potList.reduce((a, p) => a + p.amount, 0) : v.totalPot;

  const note = (() => {
    if (msg) return msg;
    if (!mySeat) return '点击任意空座位入座，带入 1000 筹码';
    if (mine?.status === 'sitting-out-until-next-hand') return '本手进行中，你将从下一手开始参与，不需补盲注';
    if (v.lastResult?.refillNextHand && !live) return '你的桌上筹码已输光 · 下一手开始时自动补到 1000，可以继续玩';
    if (v.stage === 'waiting') return '等待其他玩家入座，至少 2 人入座自动开始';
    return null;
  })();

  const toActName = v.toActSeat ? v.seats[v.toActSeat - 1].username : null;
  const myTurn = opts !== null;

  return (
    <div className="pk">
      <div className="room-head">
        <h2>{v.name} · 德州扑克</h2>
        <span className="muted">无限注 · 盲注 5 / 10 · 每次行动限时 30 秒 · 第 {v.handNo} 手</span>
        <span className="spacer" />
        <button className="btn" onClick={() => void leave()}>离开牌桌</button>
      </div>
      <main className="pk-wrap">
        <div>
          <div className="table-area">
            <div className="felt" />
            <div className="center">
              {/* 提示在中央区域的文档流中、位于底池上方，任何宽度下都不压住底池（LF-013） */}
              {note && <div className="note" role={msg ? 'alert' : 'status'}>{note}</div>}
              <div className="pot" role="status" aria-label="底池">底池 {fmt(potTotal)}{potList.length > 1 ? `（${potList.map((p, i) => `${i === 0 ? '主池' : `边池${i}`} ${fmt(p.amount)}`).join(' · ')}）` : ''}</div>
              <ul className="board-cards" aria-label="公共牌">
                {[0, 1, 2, 3, 4].map((i) =>
                  v.board[i] ? (
                    <li key={i}><CardView c={v.board[i]} /></li>
                  ) : (
                    <CardView key={i} c={null} />
                  ),
                )}
              </ul>
              <div className="result-line">{resultLine}</div>
            </div>
            {v.seats.map((s) => {
              const pos = POS[(s.seat - 1 - offset + 9) % 9];
              const isTurn = live && v.toActSeat === s.seat;
              const style = { left: `${pos[0]}%`, top: `${(pos[1] / 560) * 100}%` };
              if (!s.username) {
                return (
                  <div key={s.seat} className="seat" style={style} role="group" aria-label={`座位 ${s.seat}`}>
                    {mySeat ? (
                      <div className="empty-seat">空座</div>
                    ) : (
                      <button className="empty-seat" onClick={() => setSitAt(s.seat)} aria-label={`入座 ${s.seat} 号座`}>
                        ＋ 入座 {s.seat} 号
                      </button>
                    )}
                  </div>
                );
              }
              const inThisHand = s.status === 'active' || s.status === 'all-in' || s.status === 'folded';
              const showBacks = live && !s.holeCards && (s.status === 'active' || s.status === 'all-in');
              const stText = !s.connected
                ? `掉线中${s.lastAction?.auto ? ` · ${ACTION_TEXT(s.lastAction)}` : ''}`
                : s.status === 'folded' && s.lastAction?.auto
                  ? '超时 · 自动弃牌'
                  : s.handName && !live
                    ? s.handName
                    : s.lastAction && inThisHand && s.status !== 'folded'
                      ? ACTION_TEXT(s.lastAction)
                      : (STATUS_TEXT[s.status] ?? '');
              return (
                <div
                  key={s.seat}
                  className={`seat ${isTurn ? 'turn' : ''} ${s.status === 'folded' ? 'fold' : ''} ${winnerSeats.has(s.seat) ? 'win' : ''} ${s.seat === mySeat ? 'mine' : ''}`}
                  style={style}
                  role="group"
                  aria-label={`座位 ${s.seat}`}
                >
                  <div className="hole">
                    {s.holeCards ? s.holeCards.map((c) => <CardView key={c} c={c} sm />) : showBacks ? (<><CardView c="back" sm /><CardView c="back" sm /></>) : null}
                  </div>
                  <div className="box">
                    <div className="nm" title={s.username}>
                      <span className="nm-text">
                        {!s.connected && '⚠ '}
                        {s.username}
                      </span>
                      {s.seat === mySeat && <span className="nm-me">（我）</span>}
                    </div>
                    {/* 庄家与盲注标记单独一行，不随长用户名被截断（LF-013、FR-072） */}
                    {(s.isDealer || s.isSmallBlind || s.isBigBlind) && (
                      <div className="tags">
                        {s.isDealer && <span className="badge d" title="庄家">D</span>}
                        {s.isSmallBlind && <span className="badge b" title="小盲">小盲</span>}
                        {s.isBigBlind && <span className="badge b" title="大盲">大盲</span>}
                      </div>
                    )}
                    <div className="stk">{fmt(s.stack)}</div>
                    <div className={`st ${s.handName && !live ? 'hand' : ''}`}>{stText}</div>
                    {isTurn && v.actDeadline && <SeatTimer deadline={v.actDeadline} serverNow={v.serverNow} />}
                  </div>
                  {s.bet > 0 && <div className="chip-bet" style={{ left: '50%', top: pos[1] > 200 ? '-34px' : 'calc(100% + 6px)' }}>{s.bet}</div>}
                </div>
              );
            })}
          </div>
          <div className="actions-bar">
            {myTurn && opts ? (
              <>
                <button className="btn fold" disabled={busy} onClick={() => void action('fold')}>弃牌</button>
                {opts.canCheck ? (
                  <button className="btn" disabled={busy} onClick={() => void action('check')}>过牌</button>
                ) : (
                  <button className="btn" disabled={busy} onClick={() => void action('call')}>跟注 {opts.callAmount}</button>
                )}
                {opts.minRaiseTo > 0 && opts.minRaiseTo < opts.maxRaiseTo && (
                  <>
                    <label className="small" htmlFor="raise-to">加注到</label>
                    <input type="range" min={opts.minRaiseTo} max={opts.maxRaiseTo} step={5} value={raiseTo} aria-hidden="true" tabIndex={-1} onChange={(e) => setRaiseTo(Number(e.target.value))} />
                    <input id="raise-to" type="number" min={opts.minRaiseTo} max={opts.maxRaiseTo} value={raiseTo} onChange={(e) => setRaiseTo(Number(e.target.value))} />
                    <button className="btn primary" disabled={busy} onClick={() => void action('raise', raiseTo)}>加注</button>
                  </>
                )}
                <button className="btn dark" disabled={busy} title="全下最多押上桌上的筹码" onClick={() => void action('allin')}>全下 {opts.allInAmount}</button>
                {v.actDeadline && <ActTimer deadline={v.actDeadline} serverNow={v.serverNow} />}
              </>
            ) : v.lastResult && !live && v.lastResult.myDelta !== null ? (
              <>
                <span role="status" aria-label="本手结果">
                  本手你 <b style={{ color: v.lastResult.myDelta >= 0 ? '#6fdc8c' : '#ff8a80' }}>{signed(v.lastResult.myDelta)}</b>，账号筹码余额{' '}
                  {v.lastResult.balanceBefore !== null ? (
                    <>
                      {fmt(v.lastResult.balanceBefore)} → <b>{fmt(v.lastResult.balanceAfter!)}</b>
                    </>
                  ) : (
                    '结算中…'
                  )}
                  {v.lastResult.refillNextHand ? '。下一手自动带入 1000，余额不另扣' : ''}
                </span>
                <span className="spacer" />
                {v.lastResult.nextHandAt && <NextHand at={v.lastResult.nextHandAt} serverNow={v.serverNow} />}
              </>
            ) : !mySeat ? (
              <span>点击任意空座位入座，带入 1000 筹码</span>
            ) : mine?.status === 'folded' && live ? (
              <span>本手你已弃牌，等待下一手…</span>
            ) : live && toActName ? (
              <>
                <span>等待 {toActName} 行动…</span>
                <span className="spacer" />
                {v.actDeadline && <ActTimer deadline={v.actDeadline} serverNow={v.serverNow} />}
              </>
            ) : v.stage === 'waiting' ? (
              <span>等待其他玩家入座…</span>
            ) : (
              <span>即将开始下一手…</span>
            )}
          </div>
        </div>
        <aside className="side">
          <section className="panel" aria-label="我的筹码">
            <h4>我的筹码</h4>
            <div className="row">
              <span>桌上筹码</span>
              <b role="status" aria-label="桌上筹码" style={{ color: '#ffd666' }}>{v.me.stack === null ? '未入座' : fmt(v.me.stack)}</b>
            </div>
            <div className="row">
              <span>账号筹码余额</span>
              <b role="status" aria-label="账号筹码余额" style={{ color: v.me.chipBalance < 0 ? '#ff8a80' : '#fff' }}>{fmt(v.me.chipBalance)}</b>
            </div>
            <p className="small" style={{ color: '#9fb5aa', margin: '8px 0 0' }}>每手结束后输赢计入账号余额；余额可以为负，不影响继续入座。</p>
          </section>
          <section className="panel">
            <h4>牌局记录</h4>
            <ul className="plog" aria-label="牌局记录">
              {v.log.length === 0 && <li style={{ color: '#9fb5aa' }}>还没有记录</li>}
              {[...v.log].reverse().map((l, i) => (
                <li key={`${l.at}-${i}`} className={l.kind === 'auto-check' || l.kind === 'auto-fold' || l.kind === 'refill' || l.kind === 'win' ? 'sys' : ''}>
                  {l.text}
                </li>
              ))}
            </ul>
          </section>
          <section className="panel small" style={{ color: '#9fb5aa' }}>
            <h4>本桌规则</h4>
            · 2～9 名真人玩家，没有电脑玩家
            <br />· 入座带入 1000 筹码，全下最多押上桌上筹码
            <br />· 至少 2 人入座自动开始，每手结束 5 秒后开始下一手
            <br />· 超时或掉线：能过牌自动过牌，否则自动弃牌
            <br />· 桌上筹码输光，下一手自动补到 1000
          </section>
        </aside>
      </main>
      {sitAt !== null && (
        <Dialog title="入座" onClose={() => setSitAt(null)}>
          <p>
            入座 {sitAt} 号座，将带入 <b>1000</b> 筹码上桌。
          </p>
          <div className={`alert ${v.me.chipBalance <= 0 ? 'warn' : 'info'} small`}>
            你的账号筹码余额为 <b className={v.me.chipBalance < 0 ? 'neg' : ''}>{fmt(v.me.chipBalance)}</b>。余额为 0 或负数也可以照常入座、照常带入 1000；输掉的筹码会继续从余额中扣除。
          </div>
          {live && <p className="small muted">本手正在进行，你将从下一手开始参与，不需补盲注。</p>}
          <div className="actions">
            <button className="btn" onClick={() => setSitAt(null)}>取消</button>
            <button className="btn primary" onClick={() => void sit(sitAt)}>确认入座（带入 1000）</button>
          </div>
        </Dialog>
      )}
      {confirmLeave && (
        <Dialog title="离开牌桌？" label="离开牌桌" onClose={() => setConfirmLeave(false)}>
          <p>你在本手中还没有弃牌。离开将视为<b>本手弃牌</b>，已下注的筹码计入本手输赢（结算到账号余额）。</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirmLeave(false)}>留下</button>
            <button
              className="btn primary"
              onClick={async () => {
                setConfirmLeave(false);
                await api('POST', `/api/rooms/${roomId}/leave`).catch(() => undefined);
                nav('/lobby');
              }}
            >
              弃牌并离开
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
