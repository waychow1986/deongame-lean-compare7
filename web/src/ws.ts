import { useEffect, useRef, useState } from 'react';
import type { WsClientMessage, WsServerMessage } from '../../server/src/contract';

type Listener = (m: WsServerMessage) => void;

/** 单条 WebSocket 连接；断线后 1、2、5 秒…重连并重新订阅（编码计划 6.6）。 */
class Socket {
  private ws: WebSocket | null = null;
  private sub: WsClientMessage | null = null;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<(up: boolean) => void>();
  private attempt = 0;
  private timer: number | null = null;
  private stopped = true;
  up = false;

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop() {
    this.stopped = true;
    if (this.timer) window.clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }

  private connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/api/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.setUp(true);
      if (this.sub) ws.send(JSON.stringify(this.sub));
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data)) as WsServerMessage;
      for (const l of this.listeners) l(m);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.setUp(false);
      if (this.stopped) return;
      if (ev.code === 4401) {
        window.dispatchEvent(new Event('deongame:unauthenticated'));
        return;
      }
      const delays = [1000, 2000, 5000];
      const d = delays[Math.min(this.attempt, delays.length - 1)];
      this.attempt += 1;
      this.timer = window.setTimeout(() => this.connect(), d);
    };
  }

  private setUp(up: boolean) {
    this.up = up;
    for (const l of this.statusListeners) l(up);
  }

  subscribe(msg: WsClientMessage | null) {
    this.sub = msg;
    if (msg && this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  on(l: Listener) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  onStatus(l: (up: boolean) => void) {
    this.statusListeners.add(l);
    return () => void this.statusListeners.delete(l);
  }
}

export const socket = new Socket();

/** 订阅一个频道并接收消息。 */
export function useChannel(sub: WsClientMessage | null, onMessage: Listener) {
  const ref = useRef(onMessage);
  ref.current = onMessage;
  const key = sub ? JSON.stringify(sub) : '';
  useEffect(() => {
    const off = socket.on((m) => ref.current(m));
    socket.subscribe(key ? (JSON.parse(key) as WsClientMessage) : null);
    return () => {
      off();
    };
  }, [key]);
}

export function useSocketUp(): boolean {
  const [up, setUp] = useState(socket.up);
  useEffect(() => socket.onStatus(setUp), []);
  return up;
}

/** 以服务端时间为准的倒计时（秒）。 */
export function useCountdown(deadline: number | null, serverNow: number): number | null {
  const [, tick] = useState(0);
  const base = useRef({ serverNow, local: Date.now() });
  useEffect(() => {
    base.current = { serverNow, local: Date.now() };
  }, [serverNow]);
  useEffect(() => {
    if (deadline === null) return;
    const t = window.setInterval(() => tick((x) => x + 1), 250);
    return () => window.clearInterval(t);
  }, [deadline]);
  if (deadline === null) return null;
  const now = base.current.serverNow + (Date.now() - base.current.local);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
