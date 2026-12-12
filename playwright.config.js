import { defineConfig, devices } from '@playwright/test'

// E2E 用の開発サーバー（モック API 付き）。普段の npm run dev（5173）と重ならないポートにする
const PORT = 5180
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: 'e2e',
  // モック API の状態（パスワード・トークン等）を共有するので、テストは 1 つずつ順に実行する
  fullyParallel: false,
  workers: 1,
  // 不安定なテストを隠さないよう、失敗したテストの再実行はしない
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    colorScheme: 'light',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    // 必ずモック API を使う（本物の API への転送・失敗の注入はしない）
    env: { API_PROXY_TARGET: '', MOCK_ME_FAILURES: '', MOCK_SESSION_TTL_SECONDS: '' },
  },
})
