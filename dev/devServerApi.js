// 開発サーバーの /api の向き先を、環境変数から組み立てる（vite.config.js から使う）。
import { mockApi } from './mockApi.js'

/**
 * @param {Record<string, string | undefined>} env  loadEnv で読んだ環境変数（API_* / MOCK_*）
 *   API_PROXY_TARGET         … 指定すると /api を本物の API に転送し、モックは使わない
 *   MOCK_SESSION_TTL_SECONDS … モックのセッション有効期限（秒）
 *   MOCK_ME_FAILURES         … モックの /me を最初の N 回 500 にする
 * @param {{ createMock?: typeof mockApi }} [deps]  テストでモックの生成を差し替えるため
 * @returns {{ plugins: object[], server: object | undefined }} Vite 設定にそのまま混ぜる値
 */
export function devServerApi(env, { createMock = mockApi } = {}) {
  const target = env.API_PROXY_TARGET
  if (target) {
    return {
      plugins: [],
      server: { proxy: { '/api': { target, changeOrigin: true } } },
    }
  }
  return {
    plugins: [
      createMock({
        sessionTtlSeconds: Number(env.MOCK_SESSION_TTL_SECONDS) || undefined,
        meFailures: Number(env.MOCK_ME_FAILURES) || 0,
      }),
    ],
    server: undefined,
  }
}
