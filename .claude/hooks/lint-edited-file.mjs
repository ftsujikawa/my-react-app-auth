// PostToolUse（Edit / Write）: 編集した .js / .jsx / .mjs にだけ ESLint をかける。
// - エラーがあれば終了コード 2 で stderr に出し、Claude にその場で直させる（同じファイルの警告も一緒に出る）
// - 警告だけなら止めず、additionalContext で Claude に伝える。ESLint 自身・npm run lint・CI は警告では落ちず、
//   react-hooks/exhaustive-deps のように意図して従わないこともあるため
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const file = input.tool_input?.file_path ?? input.tool_response?.filePath
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()

if (!file || !/\.(jsx?|mjs)$/.test(file) || !existsSync(file)) process.exit(0)
const rel = path.relative(root, path.resolve(file))
if (rel.startsWith('..') || /(^|[\\/])(node_modules|dist|coverage)[\\/]/.test(rel)) process.exit(0)

const eslint = path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js')
if (!existsSync(eslint)) process.exit(0) // npm install 前は何もしない

const result = spawnSync(process.execPath, [eslint, '--no-warn-ignored', rel], {
  cwd: root,
  encoding: 'utf8',
})
if (result.status === 0) {
  // 終了コード 0 で出力があるのは、警告だけのとき（ESLint は問題が無ければ何も出さない）
  if (result.stdout.trim() !== '') {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PostToolUse',
          additionalContext: `ESLint の警告があります（${rel}）。意図したものでなければ直してください:\n${result.stdout}`,
        },
      }),
    )
  }
  process.exit(0)
}

process.stderr.write(
  `ESLint のエラーがあります（${rel}）。直してください:\n${result.stdout}${result.stderr}`,
)
process.exit(2)
