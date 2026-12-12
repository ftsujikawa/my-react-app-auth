// PostToolUse（Edit / Write）: 編集した .js / .jsx / .mjs にだけ ESLint をかける。
// エラーがあれば終了コード 2 で stderr に出し、Claude にその場で直させる。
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
if (result.status === 0) process.exit(0)

process.stderr.write(
  `ESLint のエラーがあります（${rel}）。直してください:\n${result.stdout}${result.stderr}`,
)
process.exit(2)
