// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { runHook } from './runHook.js'

function decide(command, tool = 'Bash') {
  const { status, stdout } = runHook('guard-git.mjs', { tool_name: tool, tool_input: { command } })
  expect(status).toBe(0)
  if (stdout === '') return { decision: 'allow' }
  const output = JSON.parse(stdout).hookSpecificOutput
  return { decision: output.permissionDecision, reason: output.permissionDecisionReason, output }
}

describe('guard-git.mjs', () => {
  describe('Bash：止める', () => {
    it.each([
      'git push --force origin main',
      'git push -f',
      'git push --force-with-lease',
      'git push origin +main',
      'git -C . push -uf origin x',
      'git add .env',
      'git add .env.local src/a.js',
      'git add .claude/settings.local.json',
      'git add -f dist',
      'git status && git push --force',
    ])('%s', (command) => {
      expect(decide(command).decision).toBe('deny')
    })
  })

  describe('Bash：通す', () => {
    it.each([
      'git push -q origin main',
      'git push -u origin feature/x',
      'git add .claude/skills CLAUDE.md',
      'git add src/env.js',
      'git add .claude/settings.json',
      "git commit -m 'fix -f flag'",
      'npm run lint',
      'git log --format=%H -f',
    ])('%s', (command) => {
      expect(decide(command).decision).toBe('allow')
    })
  })

  describe('PowerShell：止める', () => {
    it.each([
      'git push --force origin main',
      'git.exe add -f dist',
      '& git push -f',
      "& 'C:\\Program Files\\Git\\cmd\\git.exe' push --force",
      'Set-Location C:\\repo; git add .env',
      'C:\\Progra~1\\Git\\cmd\\git.exe push origin +main',
    ])('%s', (command) => {
      expect(decide(command, 'PowerShell').decision).toBe('deny')
    })
  })

  describe('PowerShell：通す', () => {
    it.each(['git push -q origin main', 'git status; git log --oneline -1', 'Get-ChildItem .git'])(
      '%s',
      (command) => {
        expect(decide(command, 'PowerShell').decision).toBe('allow')
      },
    )
  })

  it('止めるときは PreToolUse の deny と理由を返す', () => {
    const { output } = decide('git push --force')
    expect(output).toEqual({
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        'git push の強制は禁止です（公開リポジトリの履歴を壊すため）。必要ならユーザーに手で実行してもらってください。',
    })
  })

  it('.env の add を止める理由にはファイル名が入る', () => {
    expect(decide('git add .env.production').reason).toBe(
      '.env.production は秘密情報を含みうるので git add しないでください（公開リポジトリのため）。',
    )
  })

  it('壊れた入力では 0 以外で終わる（settings.json の onFailure: block でコマンドが止まる）', () => {
    expect(runHook('guard-git.mjs', 'not json').status).not.toBe(0)
  })

  it('command が無い入力は通す', () => {
    expect(runHook('guard-git.mjs', {}).stdout).toBe('')
  })

  describe('触れただけのコマンドは止めない（引用符・heredoc・コメント）', () => {
    it.each([
      ['heredoc', 'git commit -F - <<EOF\nDocs\ngit push --force は禁止\nEOF'],
      ["heredoc（<<'EOF'）", "git commit -q -F - <<'EOF'\n- git add -f と .env の add を止める\nEOF\ngit log -1"],
      ['heredoc（<<-EOF、字下げした終わりの印）', 'cat <<-EOF\n\tgit push -f\n\tEOF'],
      ['heredoc（CRLF）', 'git commit -F - <<EOF\r\ngit push --force\r\nEOF\r\n'],
      ['引用符の中の ;', 'git commit -m "note; git add .env is blocked"'],
      ['引用符の中の &&', "git commit -m 'a && git push -f'"],
      ['引用符の中の改行', 'git commit -m "first\ngit push --force"'],
      ['コメント', 'git status # git push --force はしない'],
      // コメントを読み飛ばさないと ; で区切られて別のコマンドになる
      ['区切りを含むコメント', 'git status # 次は; git push -f'],
      ['git が最初の語でない', 'echo git push --force'],
      ['grep の検索語', 'grep -rn "git add -f" .claude'],
    ])('%s', (_, command) => {
      expect(decide(command).decision).toBe('allow')
    })

    it('PowerShell の here-string', () => {
      const command = "git commit -F - @'\ngit push --force は禁止\n'@\ngit log -1"
      expect(decide(command, 'PowerShell').decision).toBe('allow')
    })

    // here-string として読まないと、本文の ' で引用が閉じ、後ろの ; で別のコマンドになる
    it("PowerShell の here-string（本文に ' と ; がある）", () => {
      const command = "git commit -F - @'\nit's done; git push -f is not allowed\n'@"
      expect(decide(command, 'PowerShell').decision).toBe('allow')
    })
  })

  describe('読み方を変えても止める', () => {
    it.each([
      ['heredoc の後のコマンド', 'git commit -F - <<EOF\nmsg\nEOF\ngit push --force'],
      ['heredoc と同じ行の && の後', 'git commit -F - <<EOF && git push -f\nmsg\nEOF'],
      ['コミットの後の &&', 'git commit -m "x" && git push -f'],
      ['環境変数の代入', 'FOO=1 git push -f'],
      ['env', 'env X=1 git push -f'],
      ['env -i', 'env -i git push -f'],
      ['sudo', 'sudo git push --force'],
      ['引用符で囲んだ引数', 'git push "--force"'],
      ['引用符で囲んだファイル名', "git add 'config/.env'"],
      ['サブシェル', '(cd x && git push -f)'],
      ['コマンド置換', 'echo $(git push -f)'],
      ['行の継続', 'git push \\\n  --force'],
      ['閉じていない引用符', 'git push -f "unterminated'],
      ['コメントの後の行', 'git status # 確認\ngit push -f'],
    ])('%s', (_, command) => {
      expect(decide(command).decision).toBe('deny')
    })

    it('PowerShell の here-string の後のコマンド', () => {
      const command = "git commit -F - @'\nmsg\n'@\ngit push --force"
      expect(decide(command, 'PowerShell').decision).toBe('deny')
    })
  })

  // 既知の問題（フックのセルフレビュー）。直したら it.fails を it に変える
  describe('既知の問題', () => {
    it.fails('#6 見本の .env.example は add できる', () => {
      expect(decide('git add .env.example').decision).toBe('allow')
    })

    it.fails('#10 リモートの main の削除を止める', () => {
      expect(decide('git push origin --delete main').decision).toBe('deny')
    })
  })
})
