// パスワード再設定 API クライアント。
import { apiFetch, AuthError } from './client.js'

const REQUEST_ENDPOINT = '/api/auth/password-reset/request'
const CONFIRM_ENDPOINT = '/api/auth/password-reset/confirm'

const jsonPost = (body) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/**
 * 再設定用リンクのメール送信を依頼する。
 * アカウントの有無を明かさないため、サーバーは存在しないアドレスでも成功（202）を返す。
 * @param {string} email
 * @throws {AuthError} kind: 'network' | 'server'
 */
export async function requestPasswordReset(email) {
  const response = await apiFetch(REQUEST_ENDPOINT, jsonPost({ email }))

  if (!response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }
}

/**
 * メールのリンクに含まれるトークンで、新しいパスワードを設定する。
 * @param {{ token: string, password: string }} params
 * @throws {AuthError} kind: 'invalid_token'（無効・期限切れ・使用済み） | 'network' | 'server'
 */
export async function confirmPasswordReset({ token, password }) {
  const response = await apiFetch(CONFIRM_ENDPOINT, jsonPost({ token, password }))

  if (response.ok) {
    return
  }
  if (response.status === 400) {
    let code
    try {
      code = (await response.json())?.code
    } catch {
      // 本文が JSON でなければ code は無いものとして扱う
    }
    if (code === 'invalid_token') {
      throw new AuthError('invalid_token', 'Invalid or expired reset token')
    }
  }
  throw new AuthError('server', `Unexpected status ${response.status}`)
}
