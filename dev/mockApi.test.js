// @vitest-environment node
// モック API を本物の Vite 開発サーバーに載せて起動し、fetch で叩いて確認する。
// 時間（セッション・トークンの期限）は Date だけを偽物にして進める（サーバーも同じプロセスで動くため効く）。
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { createServer } from 'vite'
import { INITIAL_MOCK_PASSWORD, MOCK_USER, mockApi } from './mockApi.js'

const NEW_PASSWORD = 'newpassword'

// 応答ごとに接続を閉じさせる（テスト専用）。
// Node の fetch は接続を使い回すため、テストごとにサーバーを作り直すと、閉じたサーバーと同じポートを
// 新しいサーバーが引き当てたときに古い接続が使われて「other side closed」で失敗することがあった。
const closeConnectionAfterResponse = {
  name: 'test-connection-close',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      res.setHeader('Connection', 'close')
      next()
    })
  },
}

async function startServer(options = {}) {
  const server = await createServer({
    configFile: false,
    appType: 'custom',
    logLevel: 'silent',
    plugins: [closeConnectionAfterResponse, mockApi({ simulateLatency: false, ...options })],
    server: { host: '127.0.0.1', port: 0 },
    optimizeDeps: { noDiscovery: true },
  })
  await server.listen()
  const base = server.resolvedUrls.local[0].replace(/\/$/, '')
  return { server, base }
}

function createClient(base) {
  const post = (path, body, headers = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body ?? {}),
    })
  const get = (path, headers = {}) => fetch(`${base}${path}`, { headers })

  const login = (password = INITIAL_MOCK_PASSWORD, extra = {}) =>
    post('/api/auth/login', { email: MOCK_USER.email, password, ...extra })
  /** Set-Cookie から Cookie ヘッダーに送る値（session=...）を取り出す */
  const sessionCookie = (res) => res.headers.getSetCookie()[0].split(';')[0]
  const me = (cookie) => get('/api/auth/me', cookie ? { Cookie: cookie } : {})
  const resetLinks = async () => (await (await get('/__mock/reset-links')).json()).links
  const tokenOf = (link) => new URL(link).searchParams.get('token')

  return { post, get, login, sessionCookie, me, resetLinks, tokenOf }
}

describe('mockApi', () => {
  let server
  let api

  beforeAll(async () => {
    const started = await startServer()
    server = started.server
    api = createClient(started.base)
  })

  afterAll(async () => {
    await server.close()
  })

  beforeEach(async () => {
    // 各テストの前に状態を初期化する（/__mock/reset 自体の確認も兼ねる）
    expect((await api.post('/__mock/reset', {})).status).toBe(204)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('POST /api/auth/login', () => {
    it('正しい認証情報なら 200 でユーザーを返し、HttpOnly のセッション Cookie を発行する', async () => {
      const res = await api.login()

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ user: MOCK_USER })
      const cookie = res.headers.getSetCookie()[0]
      expect(cookie).toMatch(/^session=mock-session\.\d+; Path=\/; HttpOnly; SameSite=Lax$/)
    })

    it('remember: true なら永続 Cookie（Max-Age 30 日）にする', async () => {
      const res = await api.login(INITIAL_MOCK_PASSWORD, { remember: true })

      expect(res.headers.getSetCookie()[0]).toMatch(/; Max-Age=2592000$/)
    })

    it.each([
      ['パスワード誤り', { email: MOCK_USER.email, password: 'wrong-pass' }],
      ['存在しないユーザー', { email: 'nobody@example.com', password: INITIAL_MOCK_PASSWORD }],
    ])('%s なら 401 で Cookie を発行しない', async (_label, body) => {
      const res = await api.post('/api/auth/login', body)

      expect(res.status).toBe(401)
      expect(res.headers.getSetCookie()).toEqual([])
    })

    it('不正な JSON なら 400', async () => {
      expect((await api.post('/api/auth/login', '{bad')).status).toBe(400)
    })

    it('GET なら 405（Allow: POST）', async () => {
      const res = await api.get('/api/auth/login')

      expect(res.status).toBe(405)
      expect(res.headers.get('allow')).toBe('POST')
    })
  })

  describe('GET /api/auth/me', () => {
    it('Cookie が無ければ 401', async () => {
      expect((await api.me()).status).toBe(401)
    })

    it('ログインで得た Cookie なら 200 でユーザーを返す', async () => {
      const cookie = api.sessionCookie(await api.login())

      const res = await api.me(cookie)

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ user: MOCK_USER })
    })

    it.each(['session=forged', 'session=mock-session.abc', 'other=mock-session.9999999999999'])(
      '偽の Cookie（%s）なら 401',
      async (cookie) => {
        expect((await api.me(cookie)).status).toBe(401)
      },
    )

    it('セッションの有効期限（既定 30 分）を過ぎたら 401', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const cookie = api.sessionCookie(await api.login())
      vi.setSystemTime(Date.now() + 30 * 60 * 1000 - 1000)
      expect((await api.me(cookie)).status).toBe(200)

      vi.setSystemTime(Date.now() + 2000)
      expect((await api.me(cookie)).status).toBe(401)
    })

    it('POST なら 405（Allow: GET）', async () => {
      const res = await api.post('/api/auth/me', {})

      expect(res.status).toBe(405)
      expect(res.headers.get('allow')).toBe('GET')
    })
  })

  describe('POST /api/auth/logout', () => {
    it('204 で Cookie を削除する（Max-Age=0）', async () => {
      const res = await api.post('/api/auth/logout', {})

      expect(res.status).toBe(204)
      expect(res.headers.getSetCookie()[0]).toBe('session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0')
    })

    it('GET なら 405', async () => {
      expect((await api.get('/api/auth/logout')).status).toBe(405)
    })
  })

  describe('パスワード再設定', () => {
    const requestReset = (email) => api.post('/api/auth/password-reset/request', { email })
    const confirm = (token, password = NEW_PASSWORD) =>
      api.post('/api/auth/password-reset/confirm', { token, password })

    it('存在しないアドレスでも 202 を返すが、リンクは発行しない（アカウントの有無を明かさない）', async () => {
      const res = await requestReset('nobody@example.com')

      expect(res.status).toBe(202)
      expect(await api.resetLinks()).toEqual([])
    })

    it('登録済みのアドレスなら 202 を返し、/reset-password?token=... のリンクを発行する', async () => {
      const res = await requestReset(` ${MOCK_USER.email} `)

      expect(res.status).toBe(202)
      const links = await api.resetLinks()
      expect(links).toHaveLength(1)
      expect(new URL(links[0]).pathname).toBe('/reset-password')
      expect(api.tokenOf(links[0])).toMatch(/^[0-9a-f-]{36}$/)
    })

    it('トークンで再設定すると 204。以後は新しいパスワードでだけログインできる', async () => {
      await requestReset(MOCK_USER.email)
      const [link] = await api.resetLinks()

      expect((await confirm(api.tokenOf(link))).status).toBe(204)

      expect((await api.login(INITIAL_MOCK_PASSWORD)).status).toBe(401)
      expect((await api.login(NEW_PASSWORD)).status).toBe(200)
    })

    it('トークンは 1 回しか使えない', async () => {
      await requestReset(MOCK_USER.email)
      const token = api.tokenOf((await api.resetLinks())[0])
      await confirm(token)

      const res = await confirm(token, 'another-password')

      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'invalid_token' })
    })

    it('存在しないトークンは 400 invalid_token', async () => {
      const res = await confirm('00000000-0000-0000-0000-000000000000')

      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'invalid_token' })
    })

    it('トークンは 30 分で期限切れ（400 invalid_token）', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      await requestReset(MOCK_USER.email)
      const token = api.tokenOf((await api.resetLinks())[0])

      vi.setSystemTime(Date.now() + 30 * 60 * 1000 + 1000)
      const res = await confirm(token)

      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'invalid_token' })
    })

    it('8 文字未満のパスワードは 400 invalid_password で、トークンは消費しない', async () => {
      await requestReset(MOCK_USER.email)
      const token = api.tokenOf((await api.resetLinks())[0])

      const short = await confirm(token, '1234567')
      expect(short.status).toBe(400)
      expect(await short.json()).toMatchObject({ code: 'invalid_password' })

      expect((await confirm(token)).status).toBe(204)
    })
  })

  describe('POST /__mock/reset（テスト用）', () => {
    it('パスワード・トークン・発行済みリンクを初期状態に戻す', async () => {
      await requestResetAndConfirm()
      expect((await api.login(NEW_PASSWORD)).status).toBe(200)

      await api.post('/__mock/reset', {})

      expect((await api.login(INITIAL_MOCK_PASSWORD)).status).toBe(200)
      expect(await api.resetLinks()).toEqual([])
    })

    it('meFailures を指定すると、その回数だけ /me が 500 になる', async () => {
      await api.post('/__mock/reset', { meFailures: 2 })

      expect((await api.me()).status).toBe(500)
      expect((await api.me()).status).toBe(500)
      expect((await api.me()).status).toBe(401)
    })

    it('sessionTtlSeconds を指定すると、その秒数でセッションが切れる', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      await api.post('/__mock/reset', { sessionTtlSeconds: 10 })
      const cookie = api.sessionCookie(await api.login())

      vi.setSystemTime(Date.now() + 11 * 1000)

      expect((await api.me(cookie)).status).toBe(401)
    })

    async function requestResetAndConfirm() {
      await api.post('/api/auth/password-reset/request', { email: MOCK_USER.email })
      const token = api.tokenOf((await api.resetLinks())[0])
      await api.post('/api/auth/password-reset/confirm', { token, password: NEW_PASSWORD })
    }
  })
})

describe('mockApi のオプション', () => {
  it('meFailures: 起動後の最初の N 回の /me だけ 500 にする', async () => {
    const { server, base } = await startServer({ meFailures: 1 })
    try {
      const api = createClient(base)
      expect((await api.me()).status).toBe(500)
      expect((await api.me()).status).toBe(401)
    } finally {
      await server.close()
    }
  })

  it('sessionTtlSeconds: セッションの有効期限を変えられる', async () => {
    const { server, base } = await startServer({ sessionTtlSeconds: 5 })
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const api = createClient(base)
      const cookie = api.sessionCookie(await api.login())
      vi.setSystemTime(Date.now() + 4000)
      expect((await api.me(cookie)).status).toBe(200)
      vi.setSystemTime(Date.now() + 2000)
      expect((await api.me(cookie)).status).toBe(401)
    } finally {
      vi.useRealTimers()
      await server.close()
    }
  })

  it('simulateLatency: 既定では応答をわざと遅らせる（ログインは約 500ms）', async () => {
    const { server, base } = await startServer({ simulateLatency: true })
    try {
      const started = performance.now()
      await createClient(base).login()
      expect(performance.now() - started).toBeGreaterThanOrEqual(450)
    } finally {
      await server.close()
    }
  })
})
