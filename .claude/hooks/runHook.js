// フックのテスト用：フックと同じように node でスクリプトを起動し、標準入力に JSON を渡す。
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const HOOKS_DIR = path.dirname(fileURLToPath(import.meta.url))
export const PROJECT_ROOT = path.resolve(HOOKS_DIR, '..', '..')

// input がオブジェクトなら JSON にして渡す。文字列ならそのまま渡す（壊れた入力の確認用）
export function runHook(script, input, { projectDir = PROJECT_ROOT } = {}) {
  const result = spawnSync(process.execPath, [path.join(HOOKS_DIR, script)], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

// runHook の非同期版。起動に時間のかかるフック（ESLint）を複数同時に走らせるために使う
export function runHookAsync(script, input, { projectDir = PROJECT_ROOT } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(HOOKS_DIR, script)], {
      env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, stdout, stderr }))
    child.stdin.end(typeof input === 'string' ? input : JSON.stringify(input))
  })
}
