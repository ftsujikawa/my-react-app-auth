import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { apiFetch, AuthError, setUnauthorizedHandler, startNewSessionGeneration } from './client.js'

const response = (status) => ({ ok: status >= 200 && status < 300, status })

describe('apiFetch', () => {
  let fetchMock
  let unregister

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    unregister?.()
    unregister = undefined
    vi.unstubAllGlobals()
  })

  it('credentials: include を付け、渡したオプションはそのまま fetch に渡す', async () => {
    fetchMock.mockResolvedValue(response(200))

    await apiFetch('/api/x', { method: 'POST', headers: { A: '1' } })

    expect(fetchMock).toHaveBeenCalledWith('/api/x', {
      credentials: 'include',
      method: 'POST',
      headers: { A: '1' },
    })
  })

  it('notifyUnauthorized は fetch に渡さない', async () => {
    fetchMock.mockResolvedValue(response(200))

    await apiFetch('/api/x', { notifyUnauthorized: false })

    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('notifyUnauthorized')
  })

  it('レスポンスをそのまま返す', async () => {
    const res = response(500)
    fetchMock.mockResolvedValue(res)

    await expect(apiFetch('/api/x')).resolves.toBe(res)
  })

  it('通信に失敗したら kind=network の AuthError を投げる', async () => {
    const cause = new TypeError('Failed to fetch')
    fetchMock.mockRejectedValue(cause)

    const error = await apiFetch('/api/x').catch((e) => e)

    expect(error).toBeInstanceOf(AuthError)
    expect(error.kind).toBe('network')
    expect(error.cause).toBe(cause)
  })

  describe('401 の通知', () => {
    it('401 なら登録したハンドラーを 1 回呼ぶ', async () => {
      const handler = vi.fn()
      unregister = setUnauthorizedHandler(handler)
      fetchMock.mockResolvedValue(response(401))

      await apiFetch('/api/x')

      expect(handler).toHaveBeenCalledTimes(1)
    })

    it.each([200, 403, 500])('%i では呼ばない', async (status) => {
      const handler = vi.fn()
      unregister = setUnauthorizedHandler(handler)
      fetchMock.mockResolvedValue(response(status))

      await apiFetch('/api/x')

      expect(handler).not.toHaveBeenCalled()
    })

    it('notifyUnauthorized: false なら 401 でも呼ばない', async () => {
      const handler = vi.fn()
      unregister = setUnauthorizedHandler(handler)
      fetchMock.mockResolvedValue(response(401))

      await apiFetch('/api/x', { notifyUnauthorized: false })

      expect(handler).not.toHaveBeenCalled()
    })

    it('ハンドラー未登録でも 401 でエラーにならない', async () => {
      fetchMock.mockResolvedValue(response(401))

      await expect(apiFetch('/api/x')).resolves.toMatchObject({ status: 401 })
    })

    it('登録解除するとハンドラーは呼ばれない', async () => {
      const handler = vi.fn()
      setUnauthorizedHandler(handler)()
      fetchMock.mockResolvedValue(response(401))

      await apiFetch('/api/x')

      expect(handler).not.toHaveBeenCalled()
    })

    it('古い登録の解除関数は、後から登録したハンドラーを消さない', async () => {
      const oldHandler = vi.fn()
      const newHandler = vi.fn()
      const unregisterOld = setUnauthorizedHandler(oldHandler)
      unregister = setUnauthorizedHandler(newHandler)
      unregisterOld()
      fetchMock.mockResolvedValue(response(401))

      await apiFetch('/api/x')

      expect(oldHandler).not.toHaveBeenCalled()
      expect(newHandler).toHaveBeenCalledTimes(1)
    })
  })

  describe('セッションの世代', () => {
    // 応答を保留できる fetch。resolve で 401 を返す
    function pendingFetch() {
      let resolve
      fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
      return () => resolve(response(401))
    }

    it('送った後にセッションが入れ替わったら、その 401 は通知しない', async () => {
      const handler = vi.fn()
      unregister = setUnauthorizedHandler(handler)
      const respond401 = pendingFetch()

      const request = apiFetch('/api/x')
      startNewSessionGeneration()
      respond401()
      await request

      expect(handler).not.toHaveBeenCalled()
    })

    it('入れ替わった後に送ったリクエストの 401 は通知する', async () => {
      const handler = vi.fn()
      unregister = setUnauthorizedHandler(handler)
      startNewSessionGeneration()
      fetchMock.mockResolvedValue(response(401))

      await apiFetch('/api/x')

      expect(handler).toHaveBeenCalledTimes(1)
    })

    it('入れ替わりが無ければ、応答を待っている間の 401 も通知する', async () => {
      const handler = vi.fn()
      unregister = setUnauthorizedHandler(handler)
      const respond401 = pendingFetch()

      const request = apiFetch('/api/x')
      respond401()
      await request

      expect(handler).toHaveBeenCalledTimes(1)
    })

    it('入れ替わっても、401 以外の応答はそのまま返す', async () => {
      let resolve
      fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
      const res = response(200)

      const request = apiFetch('/api/x')
      startNewSessionGeneration()
      resolve(res)

      await expect(request).resolves.toBe(res)
    })
  })
})
