import { defineConfig, devices } from '@playwright/test';

// 端到端用例：对着 AIDH_SERVICE_WEB_URL（测试环境 HTTPS 地址）运行；本地未设置时用 http://localhost:8080（编码计划 8.6）。
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  timeout: 150_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.AIDH_SERVICE_WEB_URL || 'http://localhost:8080',
    viewport: { width: 1366, height: 900 },
    locale: 'zh-CN',
    trace: 'off',
    actionTimeout: 15_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } }],
});
