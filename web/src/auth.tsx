import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Me } from '../../server/src/contract';
import { api } from './api';
import { socket } from './ws';

type AuthState = { me: Me | null; loading: boolean; setMe: (m: Me | null) => void; refresh: () => Promise<void>; logout: () => Promise<void> };
const Ctx = createContext<AuthState | null>(null);

const SETTLE_KEY = 'deongame:lastSettlement';
export type Settlement = { scoreBefore: number; scoreAfter: number; rankBefore: number; rankAfter: number; at: number };

export function readSettlement(): Settlement | null {
  try {
    const s = sessionStorage.getItem(SETTLE_KEY);
    return s ? (JSON.parse(s) as Settlement) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const setMe = useCallback((m: Me | null) => {
    setMeState((prev) => {
      // 积分变化时记下前后值，供排行榜“刚结算后”提示（编码计划 7.5）
      if (prev && m && prev.id === m.id && prev.score !== m.score) {
        sessionStorage.setItem(
          SETTLE_KEY,
          JSON.stringify({ scoreBefore: prev.score, scoreAfter: m.score, rankBefore: prev.rank, rankAfter: m.rank, at: Date.now() }),
        );
      }
      return m;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('GET', '/api/me'));
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, [setMe]);

  const logout = useCallback(async () => {
    await api('POST', '/api/auth/logout').catch(() => undefined);
    sessionStorage.removeItem(SETTLE_KEY);
    setMeState(null);
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauth = () => setMeState(null);
    window.addEventListener('deongame:unauthenticated', onUnauth);
    return () => window.removeEventListener('deongame:unauthenticated', onUnauth);
  }, [refresh]);

  const uid = me?.id ?? null;
  useEffect(() => {
    if (uid === null) {
      socket.stop();
      return;
    }
    socket.start();
    return socket.on((m) => {
      if (m.type === 'me') setMe(m.me);
    });
  }, [uid, setMe]);

  return <Ctx.Provider value={{ me, loading, setMe, refresh, logout }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}
