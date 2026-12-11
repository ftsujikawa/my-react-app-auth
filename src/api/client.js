// API 呼び出しの共通処理。
// - Cookie 認証のため credentials: 'include' を付ける
// - 通信失敗を AuthError('network') に変換する
// - 401 を受け取ったら、登録されたハンドラーに通知する（セッション切れの検知に使う）

/**
 * API 呼び出しの失敗を表すエラー。
 * kind:
 *   - 'invalid_credentials' … ログイン時の 401（メールアドレスまたはパスワードの誤り）
 *   - 'invalid_token'       … パスワード再設定トークンが無効・期限切れ・使用済み
 *   - 'network'             … 通信自体に失敗した
 *   - 'server'              … 上記以外の失敗（4xx/5xx、不正なレスポンス）
 */
export class AuthError extends Error {
  constructor(kind, message, options) {
    super(message, options)
    this.name = 'AuthError'
    this.kind = kind
  }
}

let unauthorizedHandler = null

/**
 * 401 を受け取ったときに呼ぶ関数を登録する（AuthProvider が使う）。
 * @param {() => void} handler
 * @returns {() => void} 登録解除する関数。別のハンドラーに置き換わっていたら何もしない
 */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null
    }
  }
}

/**
 * @param {string} url
 * @param {RequestInit & { notifyUnauthorized?: boolean }} [options]
 *   notifyUnauthorized: false にすると 401 をセッション切れとして通知しない
 *   （ログインの 401 は「パスワード誤り」、ログアウトの 401 は「既にセッションが無い」のため）
 * @returns {Promise<Response>}
 * @throws {AuthError} 通信自体に失敗したとき（kind: 'network'）
 */
export async function apiFetch(url, { notifyUnauthorized = true, ...options } = {}) {
  let response
  try {
    response = await fetch(url, { credentials: 'include', ...options })
  } catch (error) {
    throw new AuthError('network', 'Network request failed', { cause: error })
  }

  if (response.status === 401 && notifyUnauthorized) {
    unauthorizedHandler?.()
  }
  return response
}
