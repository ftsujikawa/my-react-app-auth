import { describe, it, expect } from 'vitest'
import { AuthError } from '../api/client.js'
import { NETWORK_ERROR_MESSAGE, toServerErrorMessage } from './serverErrorMessage.js'

const MESSAGES = {
  invalid_credentials: 'パスワード誤り',
  server: '画面ごとの失敗メッセージ',
}

describe('toServerErrorMessage', () => {
  it('kind に対応する画面ごとの文言を返す', () => {
    expect(toServerErrorMessage(new AuthError('invalid_credentials', 'x'), MESSAGES)).toBe(
      'パスワード誤り',
    )
    expect(toServerErrorMessage(new AuthError('server', 'x'), MESSAGES)).toBe(
      '画面ごとの失敗メッセージ',
    )
  })

  it('network は共通の文言を使う', () => {
    expect(NETWORK_ERROR_MESSAGE).toBe('通信に失敗しました。ネットワーク接続を確認してください')
    expect(toServerErrorMessage(new AuthError('network', 'x'), MESSAGES)).toBe(
      NETWORK_ERROR_MESSAGE,
    )
  })

  it('画面側で network を指定すれば、そちらを優先する', () => {
    const messages = { ...MESSAGES, network: '独自の通信エラー' }

    expect(toServerErrorMessage(new AuthError('network', 'x'), messages)).toBe('独自の通信エラー')
  })

  it('画面が想定していない kind は server の文言にする', () => {
    expect(toServerErrorMessage(new AuthError('invalid_token', 'x'), MESSAGES)).toBe(
      '画面ごとの失敗メッセージ',
    )
  })

  it('AuthError 以外の例外は server の文言にする', () => {
    expect(toServerErrorMessage(new Error('unexpected'), MESSAGES)).toBe(
      '画面ごとの失敗メッセージ',
    )
    expect(toServerErrorMessage(undefined, MESSAGES)).toBe('画面ごとの失敗メッセージ')
  })
})
