// @vitest-environment node
// .claude/settings.json のフックの登録の形を確かめる。
// シェルを通す書き方（"node \"$CLAUDE_PROJECT_DIR/…\""）は、Git Bash の無い Windows では PowerShell で動き、
// $CLAUDE_PROJECT_DIR が空の変数として扱われてスクリプトが見つからなくなる（ガードは onFailure: block で
// すべてのコマンドを止めてしまう）。args 形式なら node を直接起動するので、シェルに左右されない
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PROJECT_ROOT } from './runHook.js'

const settings = JSON.parse(readFileSync(path.join(PROJECT_ROOT, '.claude', 'settings.json'), 'utf8'))

// [イベント, matcher, フック] の一覧
const registered = Object.entries(settings.hooks).flatMap(([event, groups]) =>
  groups.flatMap((group) => group.hooks.map((hook) => [event, group.matcher, hook])),
)

describe('.claude/settings.json のフック', () => {
  it('3 つのフックが登録されている', () => {
    expect(registered.map(([event, matcher, hook]) => [event, matcher, path.basename(hook.args?.[0] ?? '')])).toEqual([
      ['PreToolUse', 'Bash|PowerShell', 'guard-git.mjs'],
      ['PostToolUse', 'Edit|Write', 'check-conventions.mjs'],
      ['PostToolUse', 'Edit|Write', 'lint-edited-file.mjs'],
    ])
  })

  it.each(registered.map(([event, , hook]) => [`${event}: ${path.basename(hook.args?.[0] ?? '?')}`, hook]))(
    '%s は args 形式で node を直接起動し、シェルの指定を持たない',
    (_, hook) => {
      expect(hook.type).toBe('command')
      expect(hook.command).toBe('node')
      expect(hook.args).toHaveLength(1)
      expect(hook.args[0]).toMatch(/^\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/hooks\/[\w-]+\.mjs$/)
      expect(hook).not.toHaveProperty('shell')
    },
  )

  it.each(registered.map(([, , hook]) => [hook.args?.[0] ?? '?']))('%s が実在する', (arg) => {
    expect(existsSync(arg.replace('${CLAUDE_PROJECT_DIR}', PROJECT_ROOT))).toBe(true)
  })

  it('ガードは失敗したらコマンドを止める（onFailure: block）', () => {
    const [, , guard] = registered.find(([event]) => event === 'PreToolUse')
    expect(guard.onFailure).toBe('block')
  })
})
