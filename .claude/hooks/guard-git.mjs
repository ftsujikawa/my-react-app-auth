// PreToolUse（Bash / PowerShell）: 公開リポジトリで取り返しのつかない git 操作を止める。
// - git push の強制（--force / -f / --force-with-lease / +refspec）
// - 秘密情報になりうるファイルの git add（.env*、.claude/settings.local.json）と、git add -f
// 止めたいときは permissionDecision: "deny" を返す（理由は Claude に伝わる）。
// このスクリプトが失敗したとき（起動できない・入力が壊れている等）は、settings.json の
// onFailure: "block" によりコマンドを止める（失敗で素通りさせない）。
//
// コマンドはシェルと同じように読む（splitCommands）。引用符の中・heredoc / here-string の本文・
// # 以降のコメントはコマンドとして扱わないので、コミットメッセージの中で触れただけの操作は止めない。
// sh -c "…" / pwsh -Command "…" の中身までは見ない。
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const command = input.tool_input?.command ?? ''

// コマンド文字列を、区切り（; | & && || 改行 ( )）ごとのコマンドに分け、それぞれを語の配列にする。
// 語は引用符を外した中身。bash と PowerShell の両方で困らない程度に読む:
// - '…' はそのまま、"…" の中の \ は bash と同じく $ ` " \ 改行 の前でだけエスケープ
// - 引用符の外の \ は文字として残す（PowerShell の C:\…\git.exe のため）。\ + 改行は行の継続
// - <<EOF / <<'EOF' / <<-EOF の本文と、PowerShell の @' … '@ / @" … "@ は 1 つの語として読み飛ばす
// - 語の先頭の # から行末まではコメント
function splitCommands(text) {
  const commands = []
  let words = []
  let word = null // 読んでいる途中の語（引用符だけの空の語もあるので null と '' を分ける）
  const pendingHeredocs = [] // この行の終わりから本文が始まる heredoc の終わりの印
  let i = 0

  const endWord = () => {
    if (word !== null) words.push(word)
    word = null
  }
  const endCommand = () => {
    endWord()
    if (words.length > 0) commands.push(words)
    words = []
  }
  // 次の行から、終わりの印だけの行までを読み飛ばす
  const skipHeredocBodies = () => {
    while (pendingHeredocs.length > 0) {
      const delimiter = pendingHeredocs.shift()
      for (;;) {
        if (i >= text.length) return
        const end = text.indexOf('\n', i)
        const line = text.slice(i, end === -1 ? text.length : end).replace(/\r$/, '')
        i = end === -1 ? text.length : end + 1
        if (line.trim() === delimiter) break
      }
    }
  }

  while (i < text.length) {
    const c = text[i]

    if (c === "'") {
      const end = text.indexOf("'", i + 1)
      word = (word ?? '') + text.slice(i + 1, end === -1 ? text.length : end)
      i = end === -1 ? text.length : end + 1
      continue
    }
    if (c === '"') {
      word ??= ''
      i++
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && '$`"\\\n'.includes(text[i + 1] ?? '')) i++
        word += text[i] ?? ''
        i++
      }
      i++
      continue
    }
    // PowerShell の here-string（@' か @" で行が終わり、行頭の '@ / "@ まで）
    const hereString = c === '@' && /^@(['"])\r?\n/.exec(text.slice(i, i + 4))
    if (hereString && word === null) {
      const close = new RegExp(`^${hereString[1]}@`, 'm')
      const rest = text.slice(i + hereString[0].length)
      const m = close.exec(rest)
      word = '<here-string>'
      i = m ? i + hereString[0].length + m.index + 2 : text.length
      continue
    }
    // heredoc（<<<  は 1 語だけのヒアストリングなので対象外）
    const heredoc = c === '<' && /^<<-?[ \t]*(['"]?)([A-Za-z0-9_.-]+)\1/.exec(text.slice(i, i + 80))
    if (heredoc && !text.startsWith('<<<', i)) {
      endWord()
      pendingHeredocs.push(heredoc[2])
      words.push('<heredoc>')
      i += heredoc[0].length
      continue
    }
    if (c === '#' && word === null) {
      while (i < text.length && text[i] !== '\n') i++
      continue
    }
    if (c === '\\' && text[i + 1] === '\n') {
      endWord()
      i += 2
      continue
    }
    if (c === '\n') {
      endCommand()
      i++
      skipHeredocBodies()
      continue
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      endWord()
      i++
      continue
    }
    if (c === ';' || c === '|' || c === '&' || c === '(' || c === ')') {
      // 行頭の & は PowerShell の呼び出し演算子（& git …）。区切りではなく読み飛ばす
      const isCallOperator = c === '&' && text[i + 1] !== '&' && word === null && words.length === 0
      if (!isCallOperator) endCommand()
      i += (c === '&' || c === '|') && text[i + 1] === c ? 2 : 1
      continue
    }
    word = (word ?? '') + c
    i++
  }
  endCommand()
  return commands
}

// git / git.exe / C:\...\git.exe
const GIT = /^(.*[\\/])?git(\.exe)?$/i
// 後ろのコマンドを実行するだけの前置き（環境変数の代入、env / sudo など）
const PREFIX_COMMANDS = new Set(['env', 'command', 'exec', 'time', 'nohup', 'nice', 'sudo'])

function reasonFor(words) {
  let i = 0
  while (i < words.length) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) {
      i++
    } else if (PREFIX_COMMANDS.has(words[i])) {
      i++
      while (i < words.length && words[i].startsWith('-')) i++ // env -i / sudo -u など（値を取るものは考えない）
    } else {
      break
    }
  }
  if (!GIT.test(words[i] ?? '')) return null
  // git -C dir push … のようなグローバルオプションを飛ばす
  i++
  while (i < words.length && words[i].startsWith('-')) i += words[i] === '-C' || words[i] === '-c' ? 2 : 1
  const sub = words[i]
  const args = words.slice(i + 1)

  if (sub === 'push') {
    if (args.some((a) => /^(--force(-with-lease)?(=.*)?|--force-if-includes|-[a-zA-Z]*f[a-zA-Z]*)$/.test(a))) {
      return 'git push の強制は禁止です（公開リポジトリの履歴を壊すため）。必要ならユーザーに手で実行してもらってください。'
    }
    if (args.some((a) => a.startsWith('+'))) {
      return '+refspec による強制 push は禁止です（公開リポジトリの履歴を壊すため）。'
    }
  }
  if (sub === 'add') {
    if (args.some((a) => /^(-f|--force|-[a-zA-Z]*f[a-zA-Z]*)$/.test(a))) {
      return 'git add -f は禁止です（gitignore 済みの .env などを公開リポジトリに入れないため）。'
    }
    const secret = args.find((a) => /(^|[\\/])\.env(\.|$)|settings\.local\.json$/.test(a))
    if (secret) {
      return `${secret} は秘密情報を含みうるので git add しないでください（公開リポジトリのため）。`
    }
  }
  return null
}

for (const words of splitCommands(command)) {
  const reason = reasonFor(words)
  if (reason) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      }),
    )
    process.exit(0)
  }
}
process.exit(0)
