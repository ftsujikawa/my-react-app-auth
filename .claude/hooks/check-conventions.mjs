// PostToolUse（Edit / Write）: CLAUDE.md の規約のうち、機械的に見られるものを確かめる。
// - index.css 以外の CSS に 16 進の色・prefers-color-scheme を書かない（白 #fff / #ffffff は例外）
// - src/ のコードにパスを直書きしない（src/paths.js の PATHS を使う。テストは対象外）
// 違反があれば終了コード 2 で stderr に出し、Claude に直させる。
// コメントの中は見ない（CSS は /* */ を取り除き、JS は espree で字句解析して文字列だけを見る）。
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const file = input.tool_input?.file_path ?? input.tool_response?.filePath
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
if (!file || !existsSync(file)) process.exit(0)

const rel = path.relative(root, path.resolve(file)).split(path.sep).join('/')
if (rel.startsWith('..')) process.exit(0)

const source = readFileSync(file, 'utf8')
const lines = source.split(/\r?\n/)
const problems = []
const report = (i, message) => problems.push(`  ${rel}:${i + 1}: ${message}\n    ${lines[i].trim()}`)

// CSS の /* … */ を空白に置き換える（改行は残して行番号を保つ）。文字列の中の /* はコメントにしない
function stripCssComments(css) {
  let out = ''
  let i = 0
  while (i < css.length) {
    const c = css[i]
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < css.length && css[j] !== c && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1
      out += css.slice(i, j + 1)
      i = j + 1
    } else if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      const comment = css.slice(i, end === -1 ? css.length : end + 2)
      out += comment.replace(/[^\n]/g, ' ')
      i += comment.length
    } else {
      out += c
      i++
    }
  }
  return out
}

if (rel.endsWith('.css') && rel !== 'src/index.css') {
  stripCssComments(source).split(/\r?\n/).forEach((code, i) => {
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
// JS の文字列（'…' "…"、テンプレートリテラル、JSX の属性値）だけを取り出す。
// espree は ESLint が使っている字句解析器（このプロジェクトの直接の依存ではなく、eslint と一緒に入る）。
// コメント・正規表現・タグの間の文字は対象にしない。字句解析だけなので文法の誤りがあっても読めるが、
// 閉じていない文字列など字句に分けられないとき（編集の途中など）は null
function stringTokens(code) {
  let espree
  try {
    espree = createRequire(import.meta.url)('espree')
  } catch {
    return null // npm install 前
  }
  let tokens
  try {
    tokens = espree.tokenize(code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      ecmaFeatures: { jsx: true },
      loc: true,
    })
  } catch {
    return null
  }
  return tokens.filter(
    (t, k) =>
      t.type === 'String' ||
      t.type === 'Template' ||
      (t.type === 'JSXText' && tokens[k - 1]?.type === 'Punctuator' && tokens[k - 1].value === '='),
  )
}

// 直書きを指摘するパスの一覧を、プロジェクトの src/paths.js の PATHS から作る（パスを足しても写す必要が無い）。
// / だけのもの（PATHS.root）はあらゆる文字列に当たってしまうので除く。
// paths.js は定数だけで副作用が無いので、実行して読み込む。無い・読み込めない（編集の途中で壊れている等）
// ときは null を返し、パスの確認だけを飛ばす（paths.js が壊れていれば ESLint のフックが指摘する）
async function loadAppPaths() {
  try {
    const { PATHS } = await import(pathToFileURL(path.join(root, 'src', 'paths.js')).href)
    return Object.values(PATHS ?? {}).filter((p) => typeof p === 'string' && p.startsWith('/') && p !== '/')
  } catch {
    return null
  }
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const appPaths = isAppCode ? await loadAppPaths() : null
if (appPaths?.length) {
  // 長いものから並べる（/login と /login-help のように前方が同じでも、長いほうを優先して当てる）
  const alternatives = [...appPaths].sort((a, b) => b.length - a.length).map(escapeRegExp)
  const PATH_LITERAL = new RegExp(`['"\`](${alternatives.join('|')})(?=['"\`?#/])`, 'g')
  // 字句に分けられないファイルは調べない（lint-edited-file のフックが構文エラーとして返す）
  for (const token of stringTokens(source) ?? []) {
    for (const m of token.value.matchAll(PATH_LITERAL)) {
      // 複数行のテンプレートリテラルでは、一致した位置までの改行の数だけ行を進める
      const line = token.loc.start.line - 1 + (token.value.slice(0, m.index).match(/\n/g)?.length ?? 0)
      report(line, `パス '${m[1]}' を直書きせず、src/paths.js の PATHS を使う`)
    }
  }
}

if (problems.length === 0) process.exit(0)
process.stderr.write(`CLAUDE.md のコーディング規約に反する箇所があります。直してください:\n${problems.join('\n')}\n`)
process.exit(2)
