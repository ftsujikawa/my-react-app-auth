// PreToolUse（Bash / PowerShell）: 公開リポジトリで取り返しのつかない git 操作を止める。
// - git push の強制（--force / -f / --force-with-lease / +refspec）
// - 秘密情報になりうるファイルの git add（.env*、.claude/settings.local.json）と、git add -f
// 止めたいときは permissionDecision: "deny" を返す（理由は Claude に伝わる）。
// このスクリプトが失敗したとき（起動できない・入力が壊れている等）は、settings.json の
// onFailure: "block" によりコマンドを止める（失敗で素通りさせない）。
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const command = input.tool_input?.command ?? ''

// && || ; | 改行 で区切った各コマンドを個別に見る（bash と PowerShell で共通の区切り）
const segments = command.split(/&&|\|\||[;|\n]/).map((s) => s.trim())

// git / git.exe / C:\...\git.exe（PowerShell の呼び出し演算子 `& git …` の & は別の語になる）。
// & 'C:\Program Files\Git\cmd\git.exe' のように引用符で囲んだパスは、空白で分けた最後の語の引用符を外して見る
const GIT = /^(.*[\\/])?git(\.exe)?$/i
const unquote = (w) => w.replace(/^['"]|['"]$/g, '')

function reasonFor(segment) {
  const words = segment.split(/\s+/)
  const gitAt = words.findIndex((w) => GIT.test(unquote(w)))
  if (gitAt === -1) return null
  // git -C dir push … のようなグローバルオプションを飛ばす
  let i = gitAt + 1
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
    const secret = args.find((a) => /(^|[\\/])\.env(\.|$)|settings\.local\.json$/.test(a.replace(/^['"]|['"]$/g, '')))
    if (secret) {
      return `${secret} は秘密情報を含みうるので git add しないでください（公開リポジトリのため）。`
    }
  }
  return null
}

for (const segment of segments) {
  const reason = reasonFor(segment)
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
