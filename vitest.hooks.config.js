// npm run test:hooks 用の Vitest の設定。
// Claude Code のフックのテスト（.claude/hooks/*.test.js）を、ほかのテストと CPU を取り合わないよう単独で走らせる。
// フックのテストは node のプロセス（フックのスクリプトや ESLint）を起動する。通常のテストと一緒に負荷をかけると
// プロセスの起動に数秒かかり（負荷なしでは約 0.05 秒）、5 秒の制限を超えることがあったため分けている。
// 通常のテスト（vite.config.js）からは exclude で外している
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['.claude/hooks/**/*.test.js'],
    environment: 'node',
  },
})
