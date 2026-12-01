import type { ErrorBody } from '../../server/src/contract';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['content-type'] = 'application/json';
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiFailure(0, 'NETWORK', '网络连接失败，请检查网络后重试', {});
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const e = (data as ErrorBody | null)?.error;
    if (res.status === 401 && e?.code === 'UNAUTHENTICATED') window.dispatchEvent(new Event('deongame:unauthenticated'));
    throw new ApiFailure(res.status, e?.code ?? 'INTERNAL', e?.message ?? '服务器开小差了，请稍后再试', e?.details ?? {});
  }
  return data as T;
}

export const fmt = (n: number) => n.toLocaleString('en-US');
export const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');
