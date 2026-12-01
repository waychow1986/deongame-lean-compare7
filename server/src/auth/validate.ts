// 注册校验（FR-001）：用户名 2～16 个字符（中文、英文字母、数字、下划线），密码 6～20 个字符，确认密码一致。
export type RegisterInput = { username: string; password: string; confirmPassword: string };
export type FieldErrors = { username?: string; password?: string; confirmPassword?: string };

const USERNAME_RE = /^[\p{Script=Han}A-Za-z0-9_]+$/u;

export function charCount(s: string): number {
  return [...s].length;
}

export function validateRegister(body: unknown): { ok: true; value: RegisterInput } | { ok: false; fields: FieldErrors } {
  const b = (body ?? {}) as Record<string, unknown>;
  const fields: FieldErrors = {};
  const username = typeof b.username === 'string' ? b.username : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const confirmPassword = typeof b.confirmPassword === 'string' ? b.confirmPassword : '';
  const ulen = charCount(username);
  if (ulen < 2 || ulen > 16 || !USERNAME_RE.test(username)) {
    fields.username = '用户名需为 2～16 位，只能包含中文、英文字母、数字和下划线';
  }
  const plen = charCount(password);
  if (plen < 6 || plen > 20) fields.password = '密码需为 6～20 位';
  if (confirmPassword !== password) fields.confirmPassword = '两次输入的密码不一致';
  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, value: { username, password, confirmPassword } };
}

export function validateLogin(body: unknown): { username: string; password: string } | null {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.username !== 'string' || typeof b.password !== 'string') return null;
  if (b.username.length > 64 || b.password.length > 128) return null;
  return { username: b.username, password: b.password };
}
