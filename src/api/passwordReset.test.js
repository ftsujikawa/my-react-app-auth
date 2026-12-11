import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AuthError } from './client.js'
import { confirmPasswordReset, requestPasswordReset } from './passwordReset.js'

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) {
        throw new SyntaxError('no body')
      }
      return body
    },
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

let fetchMock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('requestPasswordReset', () => {
  it('POST /api/auth/password-reset/request に email を JSON で送る', async () => {
    fetchMock.mockResolvedValue(response(202))

    await requestPasswordReset('user@example.com')

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/password-reset/request')
    expect(options).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    })
    expect(JSON.parse(options.body)).toEqual({ email: 'user@example.com' })
  })

  it('202 なら完了する', async () => {
    fetchMock.mockResolvedValue(response(202))

    await expect(requestPasswordReset('user@example.com')).resolves.toBeUndefined()
  })

  it.each([400, 500])('%i なら kind=server の AuthError を投げる', async (status) => {
    fetchMock.mockResolvedValue(response(status, {}))

    const error = await captureError(requestPasswordReset('user@example.com'))

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe('server')
  })

  it('通信に失敗したら kind=network の AuthError を投げる', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await captureError(requestPasswordReset('user@example.com'))

    expect(error.kind).toBe('network')
  })
})

describe('confirmPasswordReset', () => {
  const params = { token: 'abc', password: 'newpassword' }

  it('POST /api/auth/password-reset/confirm に token と password を JSON で送る', async () => {
    fetchMock.mockResolvedValue(response(204))

    await confirmPasswordReset(params)

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/password-reset/confirm')
    expect(options).toMatchObject({ method: 'POST', credentials: 'include' })
    expect(JSON.parse(options.body)).toEqual(params)
  })

  it('204 なら完了する', async () => {
    fetchMock.mockResolvedValue(response(204))

    await expect(confirmPasswordReset(params)).resolves.toBeUndefined()
  })

  it('400 で code=invalid_token なら kind=invalid_token の AuthError を投げる', async () => {
    fetchMock.mockResolvedValue(response(400, { code: 'invalid_token' }))

    const error = await captureError(confirmPasswordReset(params))

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe('invalid_token')
  })

  it.each([
    ['400 で別の code', () => response(400, { code: 'invalid_password' })],
    ['400 で本文が JSON でない', () => response(400)],
    ['500', () => response(500, {})],
  ])('%s なら kind=server の AuthError を投げる', async (_label, makeResponse) => {
    fetchMock.mockResolvedValue(makeResponse())

    const error = await captureError(confirmPasswordReset(params))

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe('server')
  })

  it('通信に失敗したら kind=network の AuthError を投げる', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await captureError(confirmPasswordReset(params))

    expect(error.kind).toBe('network')
  })
})
