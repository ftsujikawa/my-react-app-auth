// PreToolUse（Bash / PowerShell）: 公開リポジトリで取り返しのつかない git 操作を止める。
// - git push の強制（--force / -f / --force-with-lease / +refspec）
// - リモートのブランチを消す・書き換える push（--delete / -d / :branch / --mirror / --prune）
// - 秘密情報になりうるファイルの git add（.env*、.claude/settings.local.json）と、git add -f
// 止めたいときは permissionDecision: "deny" を返す（理由は Claude に伝わる）。
// このスクリプトが失敗したとき（起動できない・入力が壊れている等）は、settings.json の
// onFailure: "block" によりコマンドを止める（失敗で素通りさせない）。
//
// コマンドはシェルと同じように読む（splitCommands）。引用符の中・heredoc / here-string の本文・
// # 以降のコメントはコマンドとして扱わないので、コミットメッセージの中で触れただけの操作は止めない。
// sh -c "…" / pwsh -Command "…" / cmd /c / eval などで包んだコマンドは、中身を取り出して同じように調べる
// （innerCommand）。git の別名・xargs・スクリプトの中身・gh コマンドは見ない。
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
// 包んだコマンドをたどる深さの上限。これより深いものは中身を確かめられないので止める
const MAX_DEPTH = 5

// コマンド名（パスと .exe を除き、小文字にしたもの）
const commandName = (word) =>
  word
    .replace(/^.*[\\/]/, '')
    .replace(/\.exe$/i, '')
    .toLowerCase()

// sh -c "…" などで包んだコマンドの中身を返す。包んでいなければ null
function innerCommand(words) {
  const name = commandName(words[0])
  const rest = words.slice(1)
  if (['sh', 'bash', 'zsh', 'dash'].includes(name)) {
    // -c / -lc / -ec など（-c を含む短いオプションの組）の次の語。オプションの前で終わったらスクリプトの実行
    for (let j = 0; j < rest.length && rest[j].startsWith('-'); j++) {
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(rest[j])) return rest[j + 1] ?? null
    }
    return null
  }
  if (name === 'pwsh' || name === 'powershell') {
    // -Command は省略形（-c / -com …）も使える。それ以降のすべての語がコマンド。
    // -EncodedCommand（-e / -ec / -enc …）は Base64（UTF-16LE）なので戻して読む
    for (let j = 0; j < rest.length; j++) {
      const option = rest[j].startsWith('-') ? rest[j].slice(1).toLowerCase() : ''
      if (option && 'command'.startsWith(option)) return rest.slice(j + 1).join(' ')
      if (option === 'ec' || (option && 'encodedcommand'.startsWith(option))) {
        return Buffer.from(rest[j + 1] ?? '', 'base64').toString('utf16le')
      }
    }
    return null
  }
  if (name === 'cmd') {
    const j = rest.findIndex((w) => /^\/[ck]$/i.test(w))
    return j === -1 ? null : rest.slice(j + 1).join(' ')
  }
  if (['eval', 'iex', 'invoke-expression'].includes(name)) return rest.join(' ')
  return null
}

// コマンド文字列を調べ、止める理由（止めないなら null）を返す
function check(text, depth = 0) {
  if (depth > MAX_DEPTH) {
    return `コマンドの入れ子が深すぎて中身を確かめられないので止めました（${MAX_DEPTH} 段まで）。入れ子を減らすか、ユーザーに手で実行してもらってください。`
  }
  for (const words of splitCommands(text)) {
    const reason = reasonFor(words, depth)
    if (reason) return reason
  }
  return null
}

function reasonFor(words, depth) {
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
  if (i >= words.length) return null
  const inner = innerCommand(words.slice(i))
  if (inner !== null) return check(inner, depth + 1)
  if (!GIT.test(words[i])) return null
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
    // --delete / -d / -ud など。:branch（コロンの前が空）も削除。コロンだけの ":" は一致するブランチの push なので除く
    if (args.some((a) => a === '--delete' || /^-[a-zA-Z]*d[a-zA-Z]*$/.test(a) || /^:./.test(a))) {
      return 'リモートのブランチを消す push は禁止です（公開リポジトリのため）。必要ならユーザーに手で実行してもらってください。'
    }
    if (args.some((a) => a === '--mirror' || a === '--prune')) {
      return 'git push --mirror / --prune は禁止です（リモートのブランチを消したり書き換えたりするため）。必要ならユーザーに手で実行してもらってください。'
    }
  }
  if (sub === 'add') {
    if (args.some((a) => /^(-f|--force|-[a-zA-Z]*f[a-zA-Z]*)$/.test(a))) {
      return 'git add -f は禁止です（gitignore 済みの .env などを公開リポジトリに入れないため）。'
    }
    // 見本の .env.example だけは通す（.gitignore の !.env.example と同じ範囲。値は書かず変数名だけを書く）
    const secret = args.find(
      (a) => /(^|[\\/])\.env(\.|$)|settings\.local\.json$/.test(a) && !/(^|[\\/])\.env\.example$/.test(a),
    )
    if (secret) {
      return `${secret} は秘密情報を含みうるので git add しないでください（公開リポジトリのため）。`
    }
  }
  return null
}

const reason = check(command)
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
}
process.exit(0)
