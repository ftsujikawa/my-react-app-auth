// npm run test:hooks 用の Vitest の設定。
// Claude Code のフックのテスト（.claude/hooks/*.test.js）を、ほかのテストと CPU を取り合わないよう単独で走らせる。
// フックのテストは node のプロセス（フックのスクリプトや ESLint）を起動する。通常のテストと一緒に負荷をかけると
// プロセスの起動に数秒かかり（負荷なしでは約 0.05 秒）、5 秒の制限を超えることがあったため分けている。
// 通常のテスト（vite.config.js）からは exclude で外している。
// ファイルは 1 つずつ順に走らせる（fileParallelism: false）。ESLint を 5 つ同時に起動して待つテスト
// （lint-edited-file.eslint.test.js の beforeAll、制限 10 秒）が、ほかのフックのテストの node の起動と重なると、
// 4 並列 × 5 回の負荷実行で制限を超えることがあった（60 回中 4 回）
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['.claude/hooks/**/*.test.js'],
    environment: 'node',
    fileParallelism: false,
  },
})
