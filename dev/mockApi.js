// 開発サーバー専用のモック API（`npm run dev` のときだけ有効。本番ビルドには含まれない）。
// 仕様は CLAUDE.md の「API」を参照。

export const MOCK_USER = { id: 1, email: 'user@example.com' }
export const MOCK_PASSWORD = 'password123'

const SESSION_COOKIE_NAME = 'session'
// Cookie の値は `mock-session.<有効期限のミリ秒>`。サーバー側の有効期限を模擬する
const SESSION_TOKEN_PREFIX = 'mock-session.'
const DEFAULT_SESSION_TTL_SECONDS = 30 * 60
const REMEMBER_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

// 送信中・読み込み中の表示を確認できるよう、少し遅らせて応答する
const LOGIN_DELAY_MS = 500
const ME_DELAY_MS = 300

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {})
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, data, headers = {}) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader(name, value)
  }
  res.end(JSON.stringify(data))
}

function sendMethodNotAllowed(res, allow) {
  sendJson(res, 405, { message: 'Method Not Allowed' }, { Allow: allow })
}

function createSessionToken(ttlSeconds) {
  return `${SESSION_TOKEN_PREFIX}${Date.now() + ttlSeconds * 1000}`
}

function hasValidSession(req) {
  const session = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`))
  const token = session?.slice(SESSION_COOKIE_NAME.length + 1) ?? ''
  if (!token.startsWith(SESSION_TOKEN_PREFIX)) {
    return false
  }
  const expiresAt = Number(token.slice(SESSION_TOKEN_PREFIX.length))
  return Number.isFinite(expiresAt) && expiresAt > Date.now()
}

async function handleLogin(req, res, { sessionTtlSeconds }) {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, 'POST')
    return
  }

  let body
  try {
    body = await readJson(req)
  } catch {
    sendJson(res, 400, { message: 'Invalid JSON' })
    return
  }

  await delay(LOGIN_DELAY_MS)

  if (body.email !== MOCK_USER.email || body.password !== MOCK_PASSWORD) {
    sendJson(res, 401, { message: 'Invalid email or password' })
    return
  }

  // remember=true なら永続 Cookie、false ならブラウザを閉じると消えるセッション Cookie
  const maxAge = body.remember ? `; Max-Age=${REMEMBER_MAX_AGE_SECONDS}` : ''
  sendJson(
    res,
    200,
    { user: MOCK_USER },
    {
      'Set-Cookie': `${SESSION_COOKIE_NAME}=${createSessionToken(sessionTtlSeconds)}; Path=/; HttpOnly; SameSite=Lax${maxAge}`,
    },
  )
}

async function handleMe(req, res) {
  if (req.method !== 'GET') {
    sendMethodNotAllowed(res, 'GET')
    return
  }

  await delay(ME_DELAY_MS)

  if (!hasValidSession(req)) {
    sendJson(res, 401, { message: 'Not authenticated' })
    return
  }
  sendJson(res, 200, { user: MOCK_USER })
}

function handleLogout(req, res) {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, 'POST')
    return
  }

  res.statusCode = 204
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  )
  res.end()
}

const routes = {
  '/api/auth/login': handleLogin,
  '/api/auth/me': handleMe,
  '/api/auth/logout': handleLogout,
}

/**
 * Vite プラグイン：開発サーバーに認証 API のモックを生やす
 * @param {{ sessionTtlSeconds?: number }} [options]
 *   sessionTtlSeconds: セッションの有効期限（秒）。既定 30 分。セッション切れの確認用に短くできる
 */
export function mockApi({ sessionTtlSeconds = DEFAULT_SESSION_TTL_SECONDS } = {}) {
  const context = { sessionTtlSeconds }
  return {
    name: 'mock-api',
    apply: 'serve',
    configureServer(server) {
      for (const [path, handler] of Object.entries(routes)) {
        server.middlewares.use(path, (req, res, next) => {
          Promise.resolve(handler(req, res, context)).catch(next)
        })
      }
    },
  }
}
