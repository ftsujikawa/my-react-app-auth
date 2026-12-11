// 認証 API クライアント。
// 認証は Cookie 方式：サーバーが HttpOnly のセッション Cookie を発行し、フロントはトークンを持たない。

const LOGIN_ENDPOINT = '/api/auth/login'

/**
 * ログイン失敗を表すエラー。
 * kind:
 *   - 'invalid_credentials' … 401（メールアドレスまたはパスワードの誤り）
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

/**
 * @param {{ email: string, password: string, remember: boolean }} credentials
 * @returns {Promise<{ id: number | string, email: string }>} ログインしたユーザー
 * @throws {AuthError}
 */
export async function login({ email, password, remember }) {
  let response
  try {
    response = await fetch(LOGIN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password, remember }),
    })
  } catch (error) {
    throw new AuthError('network', 'Network request failed', { cause: error })
  }

  if (response.status === 401) {
    throw new AuthError('invalid_credentials', 'Invalid email or password')
  }
  if (!response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }

  let data
  try {
    data = await response.json()
  } catch (error) {
    throw new AuthError('server', 'Invalid response body', { cause: error })
  }
  if (!data?.user) {
    throw new AuthError('server', 'Response has no user')
  }

  return data.user
}
