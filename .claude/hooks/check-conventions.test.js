// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROJECT_ROOT, runHook } from './runHook.js'

// 本物の src/paths.js（フックはプロジェクトの PATHS から直書きを指摘するパスの一覧を作る）
const REAL_PATHS_SOURCE = readFileSync(path.join(PROJECT_ROOT, 'src', 'paths.js'), 'utf8')

// 一時ディレクトリをプロジェクトに見立て、そこにファイルを書いてフックを走らせる。
// paths.js は ES モジュールなので、package.json に "type": "module" を書いておく
const createdDirs = []
function makeProject(pathsSource = REAL_PATHS_SOURCE) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'check-conventions-'))
  createdDirs.push(dir)
  writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n')
  if (pathsSource !== null) {
    mkdirSync(path.join(dir, 'src'), { recursive: true })
    writeFileSync(path.join(dir, 'src', 'paths.js'), pathsSource)
  }
  return dir
}

let projectDir

beforeAll(() => {
  projectDir = makeProject()
})

afterAll(() => {
  for (const dir of createdDirs) rmSync(dir, { recursive: true, force: true })
})

function check(relPath, content, dir = projectDir) {
  const file = path.join(dir, relPath)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, content)
  return runHook('check-conventions.mjs', { tool_name: 'Write', tool_input: { file_path: file } }, { projectDir: dir })
}

describe('check-conventions.mjs', () => {
  describe('CSS', () => {
    it('16 進の色を指摘する（終了コード 2、場所と直し方を出す）', () => {
      const { status, stderr } = check('src/a.css', '.a { color: #646cff; }\n')
      expect(status).toBe(2)
      expect(stderr).toBe(
        'CLAUDE.md のコーディング規約に反する箇所があります。直してください:\n' +
          '  src/a.css:1: 16 進の色 #646cff は使わず、src/index.css の --color-* を使う\n' +
          '    .a { color: #646cff; }\n',
      )
    })

    it.each(['#abc', '#AABBCC', '#11223344'])('%s も指摘する', (hex) => {
      expect(check('src/b.css', `.a { color: ${hex}; }\n`).status).toBe(2)
    })

    it.each(['#fff', '#FFF', '#ffffff'])('白（%s）は例外として通す', (hex) => {
      expect(check('src/c.css', `.a { color: ${hex}; }\n`).status).toBe(0)
    })

    it('prefers-color-scheme を指摘する', () => {
      const { status, stderr } = check('src/d.css', '@media (prefers-color-scheme: dark) {}\n')
      expect(status).toBe(2)
      expect(stderr).toContain('src/d.css:1: ダークモードの @media は書かない（src/index.css の色の変数だけで切り替える）')
    })

    it('src/index.css は対象外', () => {
      expect(check('src/index.css', ':root { --x: #646cff; }\n@media (prefers-color-scheme: dark) {}\n').status).toBe(0)
    })

    it('1 行のコメントの中の色は通す', () => {
      expect(check('src/e.css', '.a { color: var(--color-accent); } /* 以前は #646cff */\n').status).toBe(0)
    })

    it('変数だけなら通す', () => {
      expect(check('src/f.css', '.a { color: var(--color-accent); }\n').status).toBe(0)
    })

    it('複数行のコメントの中の色・prefers-color-scheme は通す', () => {
      const css = '/*\n * 以前は #646cff\n * @media (prefers-color-scheme: dark)\n */\n.a { color: var(--color-accent); }\n'
      expect(check('src/g.css', css).status).toBe(0)
    })

    it('コメントの後ろの色は指摘する（行番号はコメントがあっても変わらない）', () => {
      const { status, stderr } = check('src/h.css', '/*\n  説明\n*/ .a { color: #646cff; }\n')
      expect(status).toBe(2)
      expect(stderr).toContain('src/h.css:3: 16 進の色 #646cff は使わず、src/index.css の --color-* を使う')
    })

    it('文字列の中の /* はコメントの始まりにしない', () => {
      const { status, stderr } = check('src/i.css', '.a::before { content: "/*"; color: #646cff; }\n')
      expect(status).toBe(2)
      expect(stderr).toContain('src/i.css:1: 16 進の色 #646cff は使わず')
    })
  })

  describe('パスの直書き', () => {
    it.each([
      ["navigate('/login')", '/login'],
      ['const a = <Link to="/forgot-password">a</Link>', '/forgot-password'],
      ['const u = `/reset-password?token=${t}`', '/reset-password'],
      ["const u = '/window-size#top'", '/window-size'],
    ])('%s を指摘する', (code, p) => {
      const { status, stderr } = check('src/pages/A.jsx', `${code}\n`)
      expect(status).toBe(2)
      expect(stderr).toContain(`src/pages/A.jsx:1: パス '${p}' を直書きせず、src/paths.js の PATHS を使う`)
    })

    it.each([
      "fetch('/api/auth/login')",
      "navigate(PATHS.login)",
      "const s = '/loginx'",
    ])('%s は通す', (code) => {
      expect(check('src/pages/B.jsx', `${code}\n`).status).toBe(0)
    })

    it('src/paths.js 自体は対象外', () => {
      expect(check('src/paths.js', REAL_PATHS_SOURCE).status).toBe(0)
    })

    it.each([
      'src/pages/LoginPage.test.jsx',
      'src/api/auth.test.js',
      'src/test/RouterProbes.jsx',
      'e2e/login.spec.js',
      'dev/mockApi.js',
    ])('%s は対象外', (relPath) => {
      expect(check(relPath, "navigate('/login')\n").status).toBe(0)
    })

    it('// で始まるコメント行は通す', () => {
      expect(check('src/pages/C.jsx', "// '/login' から移ってきたとき\n").status).toBe(0)
    })

    it.each([
      ['行末のコメント', "const a = PATHS.login // 以前は '/login'\n"],
      ['複数行のコメント', "/*\n  以前は navigate('/login')\n*/\nconst a = 1\n"],
      ['JSDoc', "/**\n * @example navigate('/window-size')\n */\nexport function f() {}\n"],
      ['正規表現', "const r = /'\\/login'/\n"],
      ['タグの間の文字', "const a = <p>'/login' に移動します</p>\n"],
    ])('%s の中のパスは通す', (_, code) => {
      expect(check('src/pages/E.jsx', code).status).toBe(0)
    })

    it('// を含む文字列の後のパスは指摘する（コメントと間違えない）', () => {
      const { status, stderr } = check('src/pages/F.jsx', "const u = 'http://x' + '/login'\n")
      expect(status).toBe(2)
      expect(stderr).toContain("src/pages/F.jsx:1: パス '/login' を直書きせず、src/paths.js の PATHS を使う")
    })

    it('複数行のテンプレートリテラルでは、パスのある行を示す', () => {
      const { status, stderr } = check('src/pages/G.jsx', "const a = 1\nconst u = `\n  first\n  '/login'\n`\n")
      expect(status).toBe(2)
      expect(stderr).toContain("src/pages/G.jsx:4: パス '/login' を直書きせず、src/paths.js の PATHS を使う")
    })

    it('文法の誤りがあっても、字句に分けられればパスを調べる', () => {
      expect(check('src/pages/H.jsx', "navigate('/login'\nconst = \n").status).toBe(2)
    })

    it('字句に分けられないファイル（閉じていない文字列）はパスを調べない（ESLint のフックが構文エラーを返す）', () => {
      expect(check('src/pages/I.jsx', "navigate('/login')\nconst s = 'unterminated\n").status).toBe(0)
    })
  })

  describe('パスの一覧は src/paths.js の PATHS から作る', () => {
    it('PATHS に足したパスも、スクリプトを変えずに指摘する', () => {
      const dir = makeProject("export const PATHS = { settings: '/settings' }\n")
      const { status, stderr } = check('src/pages/A.jsx', "navigate('/settings')\n", dir)
      expect(status).toBe(2)
      expect(stderr).toContain("src/pages/A.jsx:1: パス '/settings' を直書きせず、src/paths.js の PATHS を使う")
    })

    it('PATHS に無いパスは指摘しない', () => {
      const dir = makeProject("export const PATHS = { settings: '/settings' }\n")
      expect(check('src/pages/A.jsx', "navigate('/login')\n", dir).status).toBe(0)
    })

    it('/ だけのもの（PATHS.root）は指摘しない', () => {
      const dir = makeProject("export const PATHS = { root: '/', a: '/a' }\n")
      expect(check('src/pages/A.jsx', "navigate('/')\nconst b = <Link to=\"/\">top</Link>\n", dir).status).toBe(0)
    })

    it('パスの中の正規表現の特殊文字は、文字そのものとして扱う', () => {
      const dir = makeProject("export const PATHS = { doc: '/a.b' }\n")
      expect(check('src/pages/A.jsx', "navigate('/axb')\n", dir).status).toBe(0)
      expect(check('src/pages/B.jsx', "navigate('/a.b')\n", dir).status).toBe(2)
    })

    it('paths.js が無ければパスの確認だけを飛ばす（CSS の確認は続ける）', () => {
      const dir = makeProject(null)
      expect(check('src/pages/A.jsx', "navigate('/login')\n", dir).status).toBe(0)
      expect(check('src/a.css', '.a { color: #646cff; }\n', dir).status).toBe(2)
    })

    it('paths.js が読み込めない（編集の途中で壊れている）ときもパスの確認だけを飛ばす', () => {
      const dir = makeProject("export const PATHS = { login: '/login'\n")
      expect(check('src/pages/A.jsx', "navigate('/login')\n", dir).status).toBe(0)
    })
  })

  describe('対象外の入力', () => {
    it('存在しないファイルは何もしない', () => {
      const file = path.join(projectDir, 'src', 'missing.css')
      const { status } = runHook('check-conventions.mjs', { tool_input: { file_path: file } }, { projectDir })
      expect(status).toBe(0)
    })

    it('プロジェクトの外のファイルは何もしない', () => {
      const outside = mkdtempSync(path.join(os.tmpdir(), 'outside-'))
      try {
        const file = path.join(outside, 'a.css')
        writeFileSync(file, '.a { color: #646cff; }\n')
        const { status } = runHook('check-conventions.mjs', { tool_input: { file_path: file } }, { projectDir })
        expect(status).toBe(0)
      } finally {
        rmSync(outside, { recursive: true, force: true })
      }
    })

    it('file_path が無い入力は何もしない', () => {
      expect(runHook('check-conventions.mjs', {}, { projectDir }).status).toBe(0)
    })
  })
})
