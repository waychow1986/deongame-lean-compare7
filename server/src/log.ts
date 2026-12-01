import pino from 'pino';

// 单行 JSON；level 以文字输出；脱敏敏感字段（编码计划 9.2）。
export function createLogger(level = 'info') {
  return pino({
    level,
    base: undefined,
    formatters: { level: (label) => ({ level: label }) },
    redact: {
      paths: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-test-hooks-token"]', 'password', '*.password', 'confirmPassword', '*.confirmPassword'],
      censor: '[redacted]',
    },
  });
}
export type Logger = ReturnType<typeof createLogger>;
