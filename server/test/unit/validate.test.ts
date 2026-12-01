import { describe, expect, it } from 'vitest';
import { validateRegister } from '../../src/auth/validate.js';

const reg = (username: string, password = '123456', confirmPassword = password) => validateRegister({ username, password, confirmPassword });

describe('register validation (FR-001)', () => {
  it('username length 2..16 counted in characters, Han/letters/digits/underscore only', () => {
    expect(reg('ab').ok).toBe(true);
    expect(reg('张三').ok).toBe(true);
    expect(reg('a'.repeat(16)).ok).toBe(true);
    expect(reg('汉'.repeat(16)).ok).toBe(true);
    expect(reg('a_1').ok).toBe(true);
    for (const bad of ['a', '汉', 'a'.repeat(17), '汉'.repeat(17), 'a b', 'a-b', 'ab!', 'αβ', '😀😀']) {
      const r = reg(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.fields.username).toBeTruthy();
    }
  });
  it('password 6..20 and confirmation must match', () => {
    expect(reg('abc', '123456').ok).toBe(true);
    expect(reg('abc', '1'.repeat(20)).ok).toBe(true);
    const short = reg('abc', '12345');
    expect(!short.ok && short.fields.password).toBeTruthy();
    const long = reg('abc', '1'.repeat(21));
    expect(!long.ok && long.fields.password).toBeTruthy();
    const mism = reg('abc', '123456', '123457');
    expect(!mism.ok && mism.fields.confirmPassword).toBe('两次输入的密码不一致');
  });
  it('non-string input is rejected without throwing', () => {
    expect(validateRegister(null).ok).toBe(false);
    expect(validateRegister({ username: 1, password: [], confirmPassword: {} }).ok).toBe(false);
  });
});
