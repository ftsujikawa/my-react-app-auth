// @vitest-environment node
// ESLint を実際に起動するケース。ESLint の起動に 1.5 秒ほどかかり、ほかのテストと CPU を取り合うと
// 制限時間を超えるので、通常の npm run test:run からは外し、npm run test:hooks で単独で走らせる
// （vite.config.js の exclude と vitest.hooks.config.js）。
// 4 件は beforeAll で同時に走らせ、テストでは結果だけを確かめる
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROJECT_ROOT, runHookAsync } from './runHook.js'

// ESLint と設定は本物のプロジェクトのものを使うので、一時ディレクトリはプロジェクトの中に作る
// （/.hooktest-* は gitignore 済み）
let workDir

const CASES = {
  errors: ['errors.js', 'const unused = 1\n'],
  clean: ['clean.jsx', 'export default function A() {\n  return <p>a</p>\n}\n'],
  mjs: ['errors.mjs', 'const unused = 1\n'],
  // react-hooks/exhaustive-deps は警告（useEffect の依存配列に x が無い）
  warning: [
    'warn.jsx',
    "import { useEffect } from 'react'\n" +
      'export default function A({ x }) {\n' +
      '  useEffect(() => { console.log(x) }, [])\n' +
      '  return null\n' +
      '}\n',
  ],
  both: [
    'both.jsx',
    "import { useEffect } from 'react'\n" +
      'const unused = 1\n' +
      'export default function A({ x }) {\n' +
      '  useEffect(() => { console.log(x) }, [])\n' +
      '  return null\n' +
      '}\n',
  ],
}
const results = {}

beforeAll(async () => {
  workDir = mkdtempSync(path.join(PROJECT_ROOT, '.hooktest-'))
  await Promise.all(
    Object.entries(CASES).map(async ([key, [name, content]]) => {
      const file = path.join(workDir, name)
      writeFileSync(file, content)
      results[key] = await runHookAsync('lint-edited-file.mjs', { tool_name: 'Edit', tool_input: { file_path: file } })
    }),
  )
})

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true })
})

describe('lint-edited-file.mjs：ESLint を走らせる', () => {
  it('ESLint のエラーがあれば終了コード 2 で内容を返す', () => {
    const { status, stderr } = results.errors
    expect(status).toBe(2)
    expect(stderr).toMatch(/^ESLint のエラーがあります（\.hooktest-[^)]+errors\.js）。直してください:\n/)
    expect(stderr).toContain("'unused' is assigned a value but never used")
    expect(stderr).toContain('no-unused-vars')
  })

  it('エラーが無ければ何も出さずに通す', () => {
    expect(results.clean).toEqual({ status: 0, stdout: '', stderr: '' })
  })

  it('.mjs のエラーも返す', () => {
    const { status, stderr } = results.mjs
    expect(status).toBe(2)
    expect(stderr).toMatch(/^ESLint のエラーがあります（\.hooktest-[^)]+errors\.mjs）。直してください:\n/)
    expect(stderr).toContain('no-unused-vars')
  })

  it('警告だけなら止めず（終了コード 0）、additionalContext で内容を伝える', () => {
    const { status, stdout, stderr } = results.warning
    expect(status).toBe(0)
    expect(stderr).toBe('')
    const output = JSON.parse(stdout).hookSpecificOutput
    expect(output.hookEventName).toBe('PostToolUse')
    expect(output.additionalContext).toMatch(
      /^ESLint の警告があります（\.hooktest-[^)]+warn\.jsx）。意図したものでなければ直してください:\n/,
    )
    expect(output.additionalContext).toContain('react-hooks/exhaustive-deps')
  })

  it('エラーと警告の両方があれば終了コード 2 で、両方を返す', () => {
    const { status, stdout, stderr } = results.both
    expect(status).toBe(2)
    expect(stdout).toBe('')
    expect(stderr).toMatch(/^ESLint のエラーがあります（\.hooktest-[^)]+both\.jsx）。直してください:\n/)
    expect(stderr).toContain('no-unused-vars')
    expect(stderr).toContain('react-hooks/exhaustive-deps')
  })
})
