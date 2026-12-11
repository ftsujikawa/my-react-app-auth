// 開発サーバー専用のモック API（`npm run dev` のときだけ有効。本番ビルドには含まれない）。
// 仕様は CLAUDE.md の「API」を参照。

export const MOCK_USER = { id: 1, email: 'user@example.com' }
export const MOCK_PASSWORD = 'password123'

// 送信中表示を確認できるよう、少し遅らせて応答する
const RESPONSE_DELAY_MS = 500
const REMEMBER_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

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

async function handleLogin(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { message: 'Method Not Allowed' }, { Allow: 'POST' })
    return
  }

  let body
  try {
    body = await readJson(req)
  } catch {
    sendJson(res, 400, { message: 'Invalid JSON' })
    return
  }

  await new Promise((resolve) => setTimeout(resolve, RESPONSE_DELAY_MS))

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
    { 'Set-Cookie': `session=mock-session-token; Path=/; HttpOnly; SameSite=Lax${maxAge}` },
  )
}

/** Vite プラグイン：開発サーバーに /api/auth/login のモックを生やす */
export function mockApi() {
  return {
    name: 'mock-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/auth/login', (req, res, next) => {
        handleLogin(req, res).catch(next)
      })
    },
  }
}
