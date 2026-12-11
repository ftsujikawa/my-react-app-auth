// 開発サーバー専用のモック API（`npm run dev` のときだけ有効。本番ビルドには含まれない）。
// 仕様は CLAUDE.md の「API」を参照。

export const MOCK_USER = { id: 1, email: 'user@example.com' }
export const MOCK_PASSWORD = 'password123'

const SESSION_COOKIE_NAME = 'session'
const SESSION_TOKEN = 'mock-session-token'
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

function hasValidSession(req) {
  const cookies = (req.headers.cookie ?? '').split(';').map((part) => part.trim())
  return cookies.includes(`${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`)
}

async function handleLogin(req, res) {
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
      'Set-Cookie': `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}; Path=/; HttpOnly; SameSite=Lax${maxAge}`,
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

/** Vite プラグイン：開発サーバーに認証 API のモックを生やす */
export function mockApi() {
  return {
    name: 'mock-api',
    apply: 'serve',
    configureServer(server) {
      for (const [path, handler] of Object.entries(routes)) {
        server.middlewares.use(path, (req, res, next) => {
          Promise.resolve(handler(req, res)).catch(next)
        })
      }
    },
  }
}
