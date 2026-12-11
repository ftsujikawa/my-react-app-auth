import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AuthError, login } from './auth.js'

const credentials = { email: 'user@example.com', password: 'password123', remember: true }

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }
}

async function captureError(promise) {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('Expected promise to reject')
}

describe('login', () => {
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('POST /api/auth/login に JSON と Cookie 付きでリクエストする', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user: { id: 1, email: 'user@example.com' } }))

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
    const user = { id: 1, email: 'user@example.com' }
    fetchMock.mockResolvedValue(jsonResponse(200, { user }))

    await expect(login(credentials)).resolves.toEqual(user)
  })

  it.each([
    ['401', () => jsonResponse(401, { message: 'x' }), 'invalid_credentials'],
    ['400', () => jsonResponse(400, { message: 'x' }), 'server'],
    ['500', () => jsonResponse(500, {}), 'server'],
    [
      '200 だが JSON が壊れている',
      () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad') } }),
      'server',
    ],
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
