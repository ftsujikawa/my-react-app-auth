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
  warning: [
    'warn.jsx',
    "import { useEffect } from 'react'\n" +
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

  // 既知の問題（フックのセルフレビュー）。直したら it.fails を it に変える。
  // 結果は beforeAll で取ってあるので、タイムアウトで「期待どおり失敗」になることはない
  describe('既知の問題', () => {
    it.fails('#9 警告（react-hooks/exhaustive-deps）も返す', () => {
      expect(results.warning.status).toBe(2)
    })

    // it.fails が別の理由（ESLint が起動しなかった等）で失敗していないことを、今の動きとして確かめておく
    it('#9 の今の動き：終了コード 0 で何も返さない', () => {
      expect(results.warning).toEqual({ status: 0, stdout: '', stderr: '' })
    })
  })
})
