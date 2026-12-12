// npm run test:hooks 用の Vitest の設定。
// ESLint を実際に起動するフックのテストだけを、ほかのテストと CPU を取り合わないよう単独で走らせる。
// 通常のテスト（vite.config.js）からは exclude で外している
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['.claude/hooks/**/*.eslint.test.js'],
    environment: 'node',
  },
})
