// 開発サーバー専用のモック API（`npm run dev` のときだけ有効。本番ビルドには含まれない）。
// 仕様は CLAUDE.md の「API」を参照。
import { randomUUID } from 'node:crypto'

export const MOCK_USER = { id: 1, email: 'user@example.com' }
// 初期パスワード。パスワード再設定で変更でき、開発サーバーを再起動すると戻る
export const INITIAL_MOCK_PASSWORD = 'password123'

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000
const RESET_DELAY_MS = 500

const SESSION_COOKIE_NAME = 'session'
// Cookie の値は `mock-session.<有効期限のミリ秒>`。サーバー側の有効期限を模擬する
const SESSION_TOKEN_PREFIX = 'mock-session.'
const DEFAULT_SESSION_TTL_SECONDS = 30 * 60
const REMEMBER_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

// 送信中・読み込み中の表示を確認できるよう、少し遅らせて応答する（simulateLatency: false で無効）
const LOGIN_DELAY_MS = 500
const ME_DELAY_MS = 300

// GET /__mock/reset-links で返す、直近に発行した再設定リンクの数
const RESET_LINKS_KEPT = 10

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

/** POST の JSON 本文を読む。メソッド違い・不正な JSON なら応答を返して null を返す */
async function readPostJson(req, res) {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, 'POST')
    return null
  }
  try {
    return await readJson(req)
  } catch {
    sendJson(res, 400, { message: 'Invalid JSON' })
    return null
  }
}

async function handleLogin(req, res, context) {
  const body = await readPostJson(req, res)
  if (!body) {
    return
  }

  await context.wait(LOGIN_DELAY_MS)

  if (body.email !== MOCK_USER.email || body.password !== context.password) {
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
      'Set-Cookie': `${SESSION_COOKIE_NAME}=${createSessionToken(context.sessionTtlSeconds)}; Path=/; HttpOnly; SameSite=Lax${maxAge}`,
    },
  )
}

async function handleMe(req, res, context) {
  if (req.method !== 'GET') {
    sendMethodNotAllowed(res, 'GET')
    return
  }

  await context.wait(ME_DELAY_MS)

  // 動作確認用：最初の N 回はサーバーエラーにする（MOCK_ME_FAILURES）
  if (context.meFailuresLeft > 0) {
    context.meFailuresLeft -= 1
    sendJson(res, 500, { message: 'Mock failure' })
    return
  }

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

async function handlePasswordResetRequest(req, res, context) {
  const body = await readPostJson(req, res)
  if (!body) {
    return
  }

  await context.wait(RESET_DELAY_MS)

  // 登録済みのアドレスのときだけトークンを発行する。メールの代わりにターミナルへリンクを出す
  if (typeof body.email === 'string' && body.email.trim() === MOCK_USER.email) {
    const token = randomUUID()
    context.resetTokens.set(token, Date.now() + RESET_TOKEN_TTL_MS)
    const origin = (context.server?.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/').replace(
      /\/$/,
      '',
    )
    const link = `${origin}/reset-password?token=${token}`
    context.resetLinks = [...context.resetLinks, link].slice(-RESET_LINKS_KEPT)
    context.server?.config.logger.info(
      `[mock-api] パスワード再設定リンク（${MOCK_USER.email}）: ${link}`,
      { timestamp: true },
    )
  }

  // アカウントの有無を明かさないため、常に同じ応答を返す
  res.statusCode = 202
  res.end()
}

async function handlePasswordResetConfirm(req, res, context) {
  const body = await readPostJson(req, res)
  if (!body) {
    return
  }

  await context.wait(RESET_DELAY_MS)

  const expiresAt = context.resetTokens.get(body.token)
  if (!expiresAt || expiresAt <= Date.now()) {
    context.resetTokens.delete(body.token)
    sendJson(res, 400, { code: 'invalid_token', message: 'Invalid or expired token' })
    return
  }
  if (typeof body.password !== 'string' || body.password.length < 8) {
    sendJson(res, 400, { code: 'invalid_password', message: 'Password is too short' })
    return
  }

  // トークンは 1 回限り
  context.resetTokens.delete(body.token)
  context.password = body.password
  res.statusCode = 204
  res.end()
}

// ---- テスト・動作確認用（モックにしか無い。本物の API には作らない） ----

// 直近に発行したパスワード再設定リンク。メールの代わりに、E2E テストがここからリンクを受け取る
function handleMockResetLinks(req, res, context) {
  if (req.method !== 'GET') {
    sendMethodNotAllowed(res, 'GET')
    return
  }
  sendJson(res, 200, { links: context.resetLinks })
}

// モックの状態（パスワード・再設定トークン等）を初期状態に戻す。各 E2E テストの前に呼ぶ。
// 本文で meFailures / sessionTtlSeconds を指定すると、その値で始める
async function handleMockReset(req, res, context) {
  const body = await readPostJson(req, res)
  if (!body) {
    return
  }
  context.reset(body)
  res.statusCode = 204
  res.end()
}

const routes = {
  '/api/auth/login': handleLogin,
  '/api/auth/me': handleMe,
  '/api/auth/logout': handleLogout,
  '/api/auth/password-reset/request': handlePasswordResetRequest,
  '/api/auth/password-reset/confirm': handlePasswordResetConfirm,
  '/__mock/reset-links': handleMockResetLinks,
  '/__mock/reset': handleMockReset,
}

/**
 * Vite プラグイン：開発サーバーに認証 API のモックを生やす
 * @param {{ sessionTtlSeconds?: number, meFailures?: number, simulateLatency?: boolean }} [options]
 *   sessionTtlSeconds: セッションの有効期限（秒）。既定 30 分。セッション切れの確認用に短くできる
 *   meFailures: 起動後、最初の N 回の /me を 500 にする。ログイン状態の判定エラーの確認用
 *   simulateLatency: false にすると応答をわざと遅らせない（テスト用）。既定 true
 */
export function mockApi({
  sessionTtlSeconds = DEFAULT_SESSION_TTL_SECONDS,
  meFailures = 0,
  simulateLatency = true,
} = {}) {
  // 開発サーバーが動いている間だけ保持する状態
  const context = {
    server: null,
    wait: (ms) => (simulateLatency ? delay(ms) : Promise.resolve()),
    // 以下は reset() で初期化する
    sessionTtlSeconds,
    meFailuresLeft: meFailures,
    password: INITIAL_MOCK_PASSWORD,
    resetTokens: new Map(), // token -> 有効期限（ミリ秒）
    resetLinks: [],
    /** 状態を初期値に戻す。overrides で meFailures / sessionTtlSeconds を変えられる */
    reset(overrides = {}) {
      this.sessionTtlSeconds = Number(overrides.sessionTtlSeconds) || sessionTtlSeconds
      this.meFailuresLeft = Number(overrides.meFailures) || 0
      this.password = INITIAL_MOCK_PASSWORD
      this.resetTokens = new Map()
      this.resetLinks = []
    },
  }
  return {
    name: 'mock-api',
    apply: 'serve',
    configureServer(server) {
      context.server = server
      for (const [path, handler] of Object.entries(routes)) {
        server.middlewares.use(path, (req, res, next) => {
          Promise.resolve(handler(req, res, context)).catch(next)
        })
      }
    },
  }
}
