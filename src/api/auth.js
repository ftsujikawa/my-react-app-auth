// 認証 API クライアント。
// 認証は Cookie 方式：サーバーが HttpOnly のセッション Cookie を発行し、フロントはトークンを持たない。
import { apiFetch, AuthError, startNewSessionGeneration } from './client.js'

// 既存の import 先（auth.js）を変えずに使えるよう再 export する
export { AuthError }

const LOGIN_ENDPOINT = '/api/auth/login'
const ME_ENDPOINT = '/api/auth/me'
const LOGOUT_ENDPOINT = '/api/auth/logout'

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
  const response = await apiFetch(LOGIN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, remember }),
    // ここでの 401 はパスワード誤りで、セッション切れではない
    notifyUnauthorized: false,
  })

  if (response.status === 401) {
    throw new AuthError('invalid_credentials', 'Invalid email or password')
  }
  if (!response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }
  const user = await readUser(response)
  // 新しいセッションになった。これより前に送ったリクエストの 401 はセッション切れとして扱わない
  startNewSessionGeneration()
  return user
}

/**
 * セッション Cookie から現在のユーザーを取得する。
 * 401 はセッション切れとしても通知される（ログイン中でなければ AuthProvider が無視する）。
 * @returns {Promise<{ id: number | string, email: string } | null>} 未ログインなら null
 * @throws {AuthError}
 */
export async function fetchCurrentUser() {
  const response = await apiFetch(ME_ENDPOINT, { method: 'GET' })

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
 * 401（既にセッションが無い）はログアウト済みとみなして成功扱いにする。
 * @throws {AuthError}
 */
export async function logout() {
  const response = await apiFetch(LOGOUT_ENDPOINT, {
    method: 'POST',
    notifyUnauthorized: false,
  })

  if (response.status !== 401 && !response.ok) {
    throw new AuthError('server', `Unexpected status ${response.status}`)
  }
  // 成功・401（既にセッションが無い）のどちらでも、以降は別のセッションとして扱う
  startNewSessionGeneration()
}
