// 認証 API クライアント。
// 認証は Cookie 方式：サーバーが HttpOnly のセッション Cookie を発行し、フロントはトークンを持たない。

const LOGIN_ENDPOINT = '/api/auth/login'
const ME_ENDPOINT = '/api/auth/me'
const LOGOUT_ENDPOINT = '/api/auth/logout'

/**
 * 認証 API の失敗を表すエラー。
 * kind:
 *   - 'invalid_credentials' … ログイン時の 401（メールアドレスまたはパスワードの誤り）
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

async function request(url, options) {
  try {
    return await fetch(url, { credentials: 'include', ...options })
  } catch (error) {
    throw new AuthError('network', 'Network request failed', { cause: error })
  }
}

async function readUser(response) {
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

/**
 * @param {{ email: string, password: string, remember: boolean }} credentials
 * @returns {Promise<{ id: number | string, email: string }>} ログインしたユーザー
 * @throws {AuthError}
 */
export async function login({ email, password, remember }) {
  const response = await request(LOGIN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, remember }),
  })

  if (response.status === 401) {
    throw new AuthError('invalid_credentials', 'Invalid email or password')
  }
  if (!response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }
  return readUser(response)
}

/**
 * セッション Cookie から現在のユーザーを取得する。
 * @returns {Promise<{ id: number | string, email: string } | null>} 未ログインなら null
 * @throws {AuthError}
 */
export async function fetchCurrentUser() {
  const response = await request(ME_ENDPOINT, { method: 'GET' })

  if (response.status === 401) {
    return null
  }
  if (!response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }
  return readUser(response)
}

/**
 * セッションを破棄する（サーバーが Cookie を削除する）。
 * @throws {AuthError}
 */
export async function logout() {
  const response = await request(LOGOUT_ENDPOINT, { method: 'POST' })

  if (!response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }
}
