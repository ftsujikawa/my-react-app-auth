// PostToolUse（Edit / Write）: CLAUDE.md の規約のうち、機械的に見られるものを確かめる。
// - index.css 以外の CSS に 16 進の色・prefers-color-scheme を書かない（白 #fff / #ffffff は例外）
// - src/ のコードにパスを直書きしない（src/paths.js の PATHS を使う。テストは対象外）
// 違反があれば終了コード 2 で stderr に出し、Claude に直させる。
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const file = input.tool_input?.file_path ?? input.tool_response?.filePath
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
if (!file || !existsSync(file)) process.exit(0)

const rel = path.relative(root, path.resolve(file)).split(path.sep).join('/')
if (rel.startsWith('..')) process.exit(0)

const lines = readFileSync(file, 'utf8').split(/\r?\n/)
const problems = []
const report = (i, message) => problems.push(`  ${rel}:${i + 1}: ${message}\n    ${lines[i].trim()}`)

if (rel.endsWith('.css') && rel !== 'src/index.css') {
  lines.forEach((line, i) => {
    const code = line.replace(/\/\*.*?\*\//g, '')
    for (const [hex] of code.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      if (!/^#(fff|ffffff)$/i.test(hex)) {
        report(i, `16 進の色 ${hex} は使わず、src/index.css の --color-* を使う`)
      }
    }
    if (/prefers-color-scheme/.test(code)) {
      report(i, 'ダークモードの @media は書かない（src/index.css の色の変数だけで切り替える）')
    }
  })
}

const isAppCode =
  /^src\/.*\.(jsx?|mjs)$/.test(rel) &&
  rel !== 'src/paths.js' &&
  !/\.test\.(jsx?|mjs)$/.test(rel) &&
  !rel.startsWith('src/test/')
if (isAppCode) {
  const PATH_LITERAL = /['"`](\/login|\/forgot-password|\/reset-password|\/window-size)(?=['"`?#/])/g
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return // コメント行
    for (const [, p] of line.matchAll(PATH_LITERAL)) {
      report(i, `パス '${p}' を直書きせず、src/paths.js の PATHS を使う`)
    }
  })
}

if (problems.length === 0) process.exit(0)
process.stderr.write(`CLAUDE.md のコーディング規約に反する箇所があります。直してください:\n${problems.join('\n')}\n`)
process.exit(2)
