// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { devServerApi } from './devServerApi.js'

describe('devServerApi', () => {
  const setup = (env) => {
    const plugin = { name: 'mock-api' }
    const createMock = vi.fn(() => plugin)
    return { result: devServerApi(env, { createMock }), createMock, plugin }
  }

  it('API_PROXY_TARGET が無ければモックを使い、転送はしない', () => {
    const { result, createMock, plugin } = setup({})

    expect(result).toEqual({ plugins: [plugin], server: undefined })
    expect(createMock).toHaveBeenCalledWith({ sessionTtlSeconds: undefined, meFailures: 0 })
  })

  it('MOCK_* を数値にしてモックに渡す', () => {
    const { createMock } = setup({ MOCK_SESSION_TTL_SECONDS: '30', MOCK_ME_FAILURES: '2' })

    expect(createMock).toHaveBeenCalledWith({ sessionTtlSeconds: 30, meFailures: 2 })
  })

  it('MOCK_* が数値でなければ既定値にする', () => {
    const { createMock } = setup({ MOCK_SESSION_TTL_SECONDS: 'abc', MOCK_ME_FAILURES: '' })

    expect(createMock).toHaveBeenCalledWith({ sessionTtlSeconds: undefined, meFailures: 0 })
  })

  it('API_PROXY_TARGET があれば /api をそこへ転送し、モックは使わない', () => {
    const { result, createMock } = setup({
      API_PROXY_TARGET: 'http://localhost:8080',
      MOCK_ME_FAILURES: '2',
    })

    expect(result).toEqual({
      plugins: [],
      server: { proxy: { '/api': { target: 'http://localhost:8080', changeOrigin: true } } },
    })
    expect(createMock).not.toHaveBeenCalled()
  })
})
