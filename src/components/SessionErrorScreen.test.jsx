import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../auth/AuthContext.js'
import SessionErrorScreen from './SessionErrorScreen.jsx'

function renderWith({ errorKind = 'network', nextRetryAt = null } = {}) {
  const retry = vi.fn()
  render(
    <AuthContext
      value={{
        status: 'error',
        user: null,
        errorKind,
        nextRetryAt,
        retry,
        login: vi.fn(),
        logout: vi.fn(),
      }}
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
    renderWith({ errorKind })

    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })

  it('「再試行」ボタンで retry() を呼ぶ', async () => {
    const user = userEvent.setup()
    const { retry } = renderWith()

    await user.click(screen.getByRole('button', { name: '再試行' }))

    expect(retry).toHaveBeenCalledTimes(1)
  })

  describe('自動再試行の表示', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('次の自動再試行までの秒数を 1 秒ごとに減らして表示する', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(10_000)
      renderWith({ nextRetryAt: 14_000 })

      expect(screen.getByText('4秒後に自動で再試行します')).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
      expect(screen.getByText('3秒後に自動で再試行します')).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000)
      })
      // 予定の時刻ちょうどで 0 になる
      expect(screen.getByText('0秒後に自動で再試行します')).toBeInTheDocument()
    })

    // 普段は自動再試行（予定の時刻ちょうどに動く）が先に動くので、表示が予定の時刻を過ぎることは無い。
    // スリープからの復帰や、裏に回ったタブでタイマーが間引かれたときは、時計だけが先に進み、
    // 再試行より先に表示が更新されることがある
    it('予定の時刻を過ぎても（再試行が遅れても）0 未満にしない', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(10_000)
      renderWith({ nextRetryAt: 14_000 })

      // タイマーを動かさずに時刻だけを予定より 6 秒先へ進めてから、1 秒ごとの更新を 1 回動かす
      vi.setSystemTime(20_000)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })

      expect(screen.getByText('0秒後に自動で再試行します')).toBeInTheDocument()
    })

    it('端数は切り上げて表示する', () => {
      vi.useFakeTimers()
      vi.setSystemTime(10_000)
      renderWith({ nextRetryAt: 11_500 })

      expect(screen.getByText('2秒後に自動で再試行します')).toBeInTheDocument()
    })

    it('カウントダウンは alert の外に置く（毎秒読み上げさせない）', () => {
      vi.useFakeTimers()
      vi.setSystemTime(0)
      renderWith({ nextRetryAt: 2000 })

      expect(screen.getByRole('alert')).not.toHaveTextContent('自動で再試行')
    })

    it('自動再試行をやめた後（nextRetryAt が null）は停止した旨を出す', () => {
      renderWith({ nextRetryAt: null })

      expect(screen.getByText('自動での再試行を停止しました')).toBeInTheDocument()
      expect(screen.queryByText(/秒後に自動で再試行します/)).not.toBeInTheDocument()
    })
  })
})
