import { describe, it, expect } from 'vitest'
import { PASSWORD_MIN_LENGTH, validateEmail, validatePassword } from './validation.js'

describe('validateEmail', () => {
  it.each(['', '   '])('"%s" は未入力エラー', (value) => {
    expect(validateEmail(value)).toBe('メールアドレスを入力してください')
  })

  it.each(['abc', 'abc@', 'abc@example', 'a b@example.com', '@example.com'])(
    '"%s" は形式エラー',
    (value) => {
      expect(validateEmail(value)).toBe('メールアドレスの形式が正しくありません')
    },
  )

  it.each(['user@example.com', '  user@example.com  ', 'a.b+c@sub.example.co.jp'])(
    '"%s" は OK',
    (value) => {
      expect(validateEmail(value)).toBeUndefined()
    },
  )
})

describe('validatePassword', () => {
  it('最小文字数は 8', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8)
  })

  it('未入力はエラー', () => {
    expect(validatePassword('')).toBe('パスワードを入力してください')
  })

  it('7 文字はエラー、8 文字は OK', () => {
    expect(validatePassword('1234567')).toBe('パスワードは8文字以上で入力してください')
    expect(validatePassword('12345678')).toBeUndefined()
  })

  it('label で項目名を変えられる', () => {
    expect(validatePassword('', { label: '新しいパスワード' })).toBe(
      '新しいパスワードを入力してください',
    )
    expect(validatePassword('short', { label: '新しいパスワード' })).toBe(
      '新しいパスワードは8文字以上で入力してください',
    )
  })
})
