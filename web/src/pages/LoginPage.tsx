import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { Me } from '../../../server/src/contract';
import { api, ApiFailure } from '../api';
import { useAuth } from '../auth';

type Fields = { username?: string; password?: string; confirmPassword?: string };

function Field(props: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  error?: string;
  autoComplete?: string;
}) {
  const descId = `${props.id}-desc`;
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        type={props.type ?? 'text'}
        value={props.value}
        className={props.error ? 'err' : ''}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error || props.hint ? descId : undefined}
        autoComplete={props.autoComplete}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.error ? (
        <div className="error" id={descId}>{props.error}</div>
      ) : props.hint ? (
        <div className="hint" id={descId}>{props.hint}</div>
      ) : null}
    </div>
  );
}

export function LoginPage() {
  const { me, loading, setMe } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [busy, setBusy] = useState(false);

  if (!loading && me) return <Navigate to="/lobby" replace />;
  const from = (loc.state as { from?: string } | null)?.from;

  const switchTab = (t: 'login' | 'register') => {
    setTab(t);
    setFormError(null);
    setFields({});
    setPassword('');
    setConfirm('');
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    setFields({});
    try {
      const m =
        tab === 'login'
          ? await api<Me>('POST', '/api/auth/login', { username, password })
          : await api<Me>('POST', '/api/auth/register', { username, password, confirmPassword: confirm });
      setMe(m);
      nav(from && from !== '/login' ? from : '/lobby', { replace: true });
    } catch (err) {
      if (err instanceof ApiFailure && err.details.fields) setFields(err.details.fields as Fields);
      else setFormError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <main className="auth">
        <div className="hero">
          <h1>DeonGame</h1>
          <p>对战游戏大厅 · 联机对战，赢积分上排行榜</p>
          <div className="games">
            <div className="g">
              <b>♜ 中国象棋 · 盲棋</b>
              <div className="small" style={{ opacity: 0.8 }}>除将帅外棋子随机盖上，走一步翻一枚。可联机对战，也可和电脑下。</div>
            </div>
            <div className="g">
              <b>♠ 德州扑克</b>
              <div className="small" style={{ opacity: 0.8 }}>2～9 人一桌，无限注。筹码可以输成负数，随时都能继续玩。</div>
            </div>
          </div>
          <p className="small" style={{ marginTop: 32, opacity: 0.6 }}>积分与筹码均为娱乐用虚拟数值，不能充值或兑换。</p>
        </div>
        <div className="form">
          <div className="tabs" role="tablist" aria-label="登录或注册">
            <button role="tab" aria-selected={tab === 'login'} onClick={() => switchTab('login')} type="button">登录</button>
            <button role="tab" aria-selected={tab === 'register'} onClick={() => switchTab('register')} type="button">注册</button>
          </div>
          {formError && <div className="alert error" role="alert">{formError}</div>}
          <form onSubmit={submit} noValidate>
            <Field
              id="username"
              label="用户名"
              value={username}
              onChange={setUsername}
              autoComplete="username"
              hint={tab === 'register' ? '2～16 位，可用中英文、数字、下划线' : undefined}
              error={fields.username}
            />
            <Field
              id="password"
              label="密码"
              type="password"
              value={password}
              onChange={setPassword}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              hint={tab === 'register' ? '6～20 位' : undefined}
              error={fields.password}
            />
            {tab === 'register' && (
              <Field id="confirm" label="确认密码" type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" error={fields.confirmPassword} />
            )}
            <button className="btn primary block lg" type="submit" disabled={busy}>
              {busy ? '请稍候…' : tab === 'login' ? '登录' : '注册并进入大厅'}
            </button>
          </form>
          {tab === 'login' ? (
            <>
              <p className="muted small" style={{ marginTop: 16 }}>
                还没有账号？<button className="link" type="button" onClick={() => switchTab('register')}>立即注册</button>
              </p>
              <p className="muted small">本期不提供找回密码与第三方登录。</p>
            </>
          ) : (
            <>
              <p className="muted small" style={{ marginTop: 8 }}>注册成功后自动登录进入大厅</p>
              <div className="alert info small" style={{ marginTop: 12 }}>
                新账号：象棋积分 <b>0</b>，德州筹码余额 <b>1000</b>。
              </div>
              <p className="muted small">本期不提供找回密码与第三方登录。</p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
