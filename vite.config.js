import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { mockApi } from './dev/mockApi.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // API_PROXY_TARGET（例: http://localhost:8080）を .env.local などで指定すると、
  // 開発サーバーは /api を本物の API に転送する。未指定ならモック API が応答する。
  // VITE_ 接頭辞を付けないのは、クライアントのコードに公開しないため。
  // MOCK_SESSION_TTL_SECONDS（例: 30）を指定すると、モックのセッション有効期限を短くできる。
  const { API_PROXY_TARGET, MOCK_SESSION_TTL_SECONDS } = loadEnv(mode, process.cwd(), [
    'API_',
    'MOCK_',
  ])
  const sessionTtlSeconds = Number(MOCK_SESSION_TTL_SECONDS) || undefined

  return {
    plugins: [
      react({
        babel: {
          plugins: [['babel-plugin-react-compiler']],
        },
      }),
      !API_PROXY_TARGET && mockApi({ sessionTtlSeconds }),
    ],
    server: API_PROXY_TARGET
      ? { proxy: { '/api': { target: API_PROXY_TARGET, changeOrigin: true } } }
      : undefined,
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/setupTests.js'],
    },
  }
})
