import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../auth/AuthContext.js'
import SessionErrorScreen from './SessionErrorScreen.jsx'

function renderWith(errorKind) {
  const retry = vi.fn()
  render(
    <AuthContext
      value={{ status: 'error', user: null, expired: false, errorKind, retry, login: vi.fn(), logout: vi.fn() }}
    >
      <SessionErrorScreen />
    </AuthContext>,
  )
  return { retry }
}

describe('SessionErrorScreen', () => {
  it.each([
    [
      'network',
      'ログイン状態を確認できませんでした。ネットワーク接続を確認して、もう一度お試しください',
    ],
    ['server', 'ログイン状態を確認できませんでした。時間をおいて、もう一度お試しください'],
    // 想定外の値でも何かしらのメッセージを出す
    ['unknown', 'ログイン状態を確認できませんでした。時間をおいて、もう一度お試しください'],
  ])('errorKind=%s のメッセージを alert で出す', (errorKind, message) => {
    renderWith(errorKind)

    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })

  it('「再試行」ボタンで retry() を呼ぶ', async () => {
    const user = userEvent.setup()
    const { retry } = renderWith('network')

    await user.click(screen.getByRole('button', { name: '再試行' }))

    expect(retry).toHaveBeenCalledTimes(1)
  })
})
