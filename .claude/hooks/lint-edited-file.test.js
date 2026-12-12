// @vitest-environment node
// ESLint まで行かずに終わるケース（入口の判定）。すぐ終わるので通常のテストに入れる。
// ESLint を実際に起動するケースは lint-edited-file.eslint.test.js（npm run test:hooks）にある
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROJECT_ROOT, runHook } from './runHook.js'

// 一時ディレクトリはプロジェクトの中に作る（外だと「プロジェクトの外」として飛ばされてしまう）。
// /.hooktest-* は gitignore 済み。テストが途中で落ちて残ってもコミットされない
let workDir

beforeAll(() => {
  workDir = mkdtempSync(path.join(PROJECT_ROOT, '.hooktest-'))
})

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true })
})

// ESLint を走らせればエラーになる中身を渡し、それでも終了コード 0（ESLint まで行かない）ことを確かめる
function lint(name, dir = workDir) {
  const file = path.join(dir, name)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, 'const unused = 1\n')
  return runHook('lint-edited-file.mjs', { tool_name: 'Edit', tool_input: { file_path: file } })
}

describe('lint-edited-file.mjs：ESLint を走らせない入力', () => {
  it.each(['notes.md', 'style.css', 'data.json'])('%s（JS 以外）', (name) => {
    expect(lint(name)).toEqual({ status: 0, stdout: '', stderr: '' })
  })

  // node_modules・dist は ESLint 自身も無視するので、フックの除外を消しても結果は同じ（速さだけの違い）。
  // ESLint が無視しない coverage/ で、フックの除外が効いていることを確かめる
  it('coverage の中（カバレッジの出力）', () => {
    expect(lint(path.join('coverage', 'a.js')).status).toBe(0)
  })

  it('node_modules の中', () => {
    expect(lint(path.join('node_modules', 'x', 'a.js')).status).toBe(0)
  })

  it('プロジェクトの外', () => {
    const outside = mkdtempSync(path.join(os.tmpdir(), 'lint-outside-'))
    try {
      expect(lint('a.js', outside).status).toBe(0)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('存在しないファイル', () => {
    const file = path.join(workDir, 'missing.js')
    expect(runHook('lint-edited-file.mjs', { tool_input: { file_path: file } }).status).toBe(0)
  })

  it('file_path が無い入力', () => {
    expect(runHook('lint-edited-file.mjs', {}).status).toBe(0)
  })
})
