import { describe, it, expect } from 'vitest'
import { PATHS } from './paths.js'

describe('PATHS', () => {
  it('現在の URL 設計どおり', () => {
    expect(PATHS).toEqual({
      root: '/',
      login: '/login',
      forgotPassword: '/forgot-password',
      resetPassword: '/reset-password',
      home: '/window-size',
    })
  })

  it('すべて / で始まり、重複しない', () => {
    const values = Object.values(PATHS)

    expect(values.every((path) => path.startsWith('/'))).toBe(true)
    expect(new Set(values).size).toBe(values.length)
  })
})
