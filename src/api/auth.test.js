import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AuthError, fetchCurrentUser, login, logout } from './auth.js'
import { setUnauthorizedHandler } from './client.js'

const credentials = { email: 'user@example.com', password: 'password123', remember: true }
const user = { id: 1, email: 'user@example.com' }

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }
}

const brokenJsonResponse = () => ({
  ok: true,
  status: 200,
  json: async () => {
    throw new SyntaxError('bad')
  },
})

async function captureError(promise) {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('Expected promise to reject')
}

let fetchMock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('login', () => {
  it('POST /api/auth/login に JSON と Cookie 付きでリクエストする', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user }))

    await login(credentials)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/login')
    expect(options).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    })
    expect(JSON.parse(options.body)).toEqual(credentials)
  })

  it('200 ならユーザーを返す', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user }))

    await expect(login(credentials)).resolves.toEqual(user)
  })

  it.each([
    ['401', () => jsonResponse(401, { message: 'x' }), 'invalid_credentials'],
    ['400', () => jsonResponse(400, { message: 'x' }), 'server'],
    ['500', () => jsonResponse(500, {}), 'server'],
    ['200 だが JSON が壊れている', brokenJsonResponse, 'server'],
    ['200 だが user が無い', () => jsonResponse(200, {}), 'server'],
  ])('%s のとき kind=%s の AuthError を投げる', async (_label, makeResponse, kind) => {
    fetchMock.mockResolvedValue(makeResponse())

    const error = await captureError(login(credentials))

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe(kind)
  })

  it('通信に失敗したら kind=network の AuthError を投げ、元のエラーを cause に持つ', async () => {
    const cause = new TypeError('Failed to fetch')
    fetchMock.mockRejectedValue(cause)

    const error = await captureError(login(credentials))

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe('network')
    expect(error.cause).toBe(cause)
  })
})

describe('fetchCurrentUser', () => {
  it('GET /api/auth/me に Cookie 付きでリクエストする', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user }))

    await fetchCurrentUser()

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/me')
    expect(options).toMatchObject({ method: 'GET', credentials: 'include' })
  })

  it('200 ならユーザーを返す', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user }))

    await expect(fetchCurrentUser()).resolves.toEqual(user)
  })

  it('401（未ログイン）なら null を返す', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { message: 'x' }))

    await expect(fetchCurrentUser()).resolves.toBeNull()
  })

  it.each([
    ['500', () => jsonResponse(500, {}), 'server'],
    ['200 だが JSON が壊れている', brokenJsonResponse, 'server'],
    ['200 だが user が無い', () => jsonResponse(200, {}), 'server'],
  ])('%s のとき kind=%s の AuthError を投げる', async (_label, makeResponse, kind) => {
    fetchMock.mockResolvedValue(makeResponse())

    const error = await captureError(fetchCurrentUser())

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe(kind)
  })

  it('通信に失敗したら kind=network の AuthError を投げる', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await captureError(fetchCurrentUser())

    expect(error.kind).toBe('network')
  })
})

describe('logout', () => {
  it('POST /api/auth/logout に Cookie 付きでリクエストし、204 なら完了する', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204 })

    await expect(logout()).resolves.toBeUndefined()

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/logout')
    expect(options).toMatchObject({ method: 'POST', credentials: 'include' })
  })

  it('401（既にセッションが無い）はログアウト済みとして成功扱いにする', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, {}))

    await expect(logout()).resolves.toBeUndefined()
  })

  it('500 なら kind=server の AuthError を投げる', async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, {}))

    const error = await captureError(logout())

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe('server')
  })

  it('通信に失敗したら kind=network の AuthError を投げる', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await captureError(logout())

    expect(error.kind).toBe('network')
  })
})

describe('セッション切れの通知（401）', () => {
  let handler
  let unregister

  beforeEach(() => {
    handler = vi.fn()
    unregister = setUnauthorizedHandler(handler)
  })

  afterEach(() => {
    unregister()
  })

  it('fetchCurrentUser の 401 は通知する', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, {}))

    await fetchCurrentUser()

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('login の 401 はパスワード誤りなので通知しない', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, {}))

    await captureError(login(credentials))

    expect(handler).not.toHaveBeenCalled()
  })

  it('logout の 401 は通知しない', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, {}))

    await logout()

    expect(handler).not.toHaveBeenCalled()
  })
})

describe('セッションの世代（ログイン・ログアウトで入れ替わる）', () => {
  let handler
  let unregister
  let resolveStaleMe

  beforeEach(() => {
    handler = vi.fn()
    unregister = setUnauthorizedHandler(handler)
  })

  afterEach(() => {
    unregister()
  })

  // /me は応答を保留し、それ以外は与えた応答を返す fetch にする
  function stubWith(otherResponse) {
    fetchMock.mockImplementation((url) =>
      url === '/api/auth/me'
        ? new Promise((resolve) => (resolveStaleMe = () => resolve(jsonResponse(401, {}))))
        : Promise.resolve(otherResponse),
    )
  }

  // /me を送って保留にし、action の後で 401 を返したとき、通知されたか
  async function staleMe401NotifiedAfter(action) {
    const pending = fetchCurrentUser()
    await action().catch(() => {})
    resolveStaleMe()
    await pending
    return handler.mock.calls.length > 0
  }

  it.each([
    ['ログイン成功', jsonResponse(200, { user }), () => login(credentials)],
    ['ログアウト成功（204）', { ok: true, status: 204 }, () => logout()],
    ['ログアウトの 401（既にセッションが無い）', jsonResponse(401, {}), () => logout()],
  ])('%s の前に送ったリクエストの 401 は、セッション切れとして通知しない', async (_label, res, action) => {
    stubWith(res)

    expect(await staleMe401NotifiedAfter(action)).toBe(false)
  })

  it.each([
    ['ログイン失敗（401）', jsonResponse(401, {}), () => login(credentials)],
    ['ログイン失敗（500）', jsonResponse(500, {}), () => login(credentials)],
    ['ログイン成功だが応答が不正', jsonResponse(200, {}), () => login(credentials)],
    ['ログアウト失敗（500）', jsonResponse(500, {}), () => logout()],
  ])('%s ではセッションは入れ替わらず、その前に送ったリクエストの 401 も通知する', async (_label, res, action) => {
    stubWith(res)

    expect(await staleMe401NotifiedAfter(action)).toBe(true)
  })
})
