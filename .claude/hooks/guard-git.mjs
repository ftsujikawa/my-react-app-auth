// PreToolUse（Bash）: 公開リポジトリで取り返しのつかない git 操作を止める。
// - git push の強制（--force / -f / --force-with-lease / +refspec）
// - 秘密情報になりうるファイルの git add（.env*、.claude/settings.local.json）と、git add -f
// 止めたいときは permissionDecision: "deny" を返す（理由は Claude に伝わる）。
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const command = input.tool_input?.command ?? ''

// && ; | 改行 で区切った各コマンドを個別に見る
const segments = command.split(/&&|\|\||[;|\n]/).map((s) => s.trim())

function reasonFor(segment) {
  const words = segment.split(/\s+/)
  const gitAt = words.indexOf('git')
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
