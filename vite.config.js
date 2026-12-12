import { defineConfig, loadEnv } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { devServerApi } from './dev/devServerApi.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // API_PROXY_TARGET（例: http://localhost:8080）を .env.local などで指定すると、
  // 開発サーバーは /api を本物の API に転送する。未指定ならモック API が応答する。
  // VITE_ 接頭辞を付けないのは、クライアントのコードに公開しないため。
  // MOCK_SESSION_TTL_SECONDS（例: 30）を指定すると、モックのセッション有効期限を短くできる。
  // MOCK_ME_FAILURES（例: 2）を指定すると、モックの /me が最初の N 回 500 を返す。
  const api = devServerApi(loadEnv(mode, process.cwd(), ['API_', 'MOCK_']))

  return {
    plugins: [
      react({
        babel: {
          plugins: [['babel-plugin-react-compiler']],
        },
      }),
      ...api.plugins,
    ],
    server: api.server,
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/setupTests.js'],
      // e2e/ は Playwright のテスト（npm run test:e2e）なので Vitest では実行しない。
      // Claude Code のフックのテストは node のプロセスを起動するので、npm run test:hooks（vitest.hooks.config.js）で
      // 単独で走らせる。ほかのテストと CPU を取り合うと、起動に数秒かかって制限時間を超えることがあるため
      exclude: [...configDefaults.exclude, 'e2e/**', '.claude/hooks/**/*.test.js'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{js,jsx}', 'dev/**/*.js'],
        exclude: ['**/*.test.{js,jsx}', 'src/test/**', 'src/main.jsx'],
        reporter: ['text-summary', 'text', 'html'],
      },
    },
  }
})
