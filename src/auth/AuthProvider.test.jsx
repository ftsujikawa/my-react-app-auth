import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fetchCurrentUser, login, logout } from '../api/auth.js'
import { ApiError, apiFetch } from '../api/client.js'
import { useAuth } from './AuthContext.js'
import AuthProvider from './AuthProvider.jsx'
import { AUTH_CHANNEL_NAME } from './authChannel.js'
import { AUTO_RETRY_DELAYS_MS } from './autoRetry.js'
import { deferred, dispatchAfterEffects } from '../test/helpers.js'

vi.mock('../api/auth.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, fetchCurrentUser: vi.fn(), login: vi.fn(), logout: vi.fn() }
})

const USER = { id: 1, email: 'user@example.com' }
const CREDENTIALS = { email: USER.email, password: 'password123', remember: false }

function Consumer() {
  const auth = useAuth()
  const [error, setError] = useState('')
  return (
    <div>
      <p>状態: {auth.status}</p>
      <p>ユーザー: {auth.user?.email ?? 'なし'}</p>
      <p>期限切れ: {String(auth.signOutReason === 'expired')}</p>
      <p>理由: {auth.signOutReason ?? 'なし'}</p>
      <p>判定エラー: {auth.errorKind ?? 'なし'}</p>
      <p>次の自動再試行: {auth.nextRetryAt ?? 'なし'}</p>
      <button type="button" onClick={() => auth.login(CREDENTIALS).catch((e) => setError(e.kind))}>
        login
      </button>
      <button type="button" onClick={() => auth.logout().catch((e) => setError(e.kind))}>
        logout
      </button>
      <button type="button" onClick={auth.retry}>
        retry
      </button>
      {error && <p>エラー: {error}</p>}
    </div>
  )
}

function setup() {
  const user = userEvent.setup()
  const { unmount } = render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  )
  return { user, unmount }
}

// 認証が必要な何らかの API が 401 を返した状況を、本物の apiFetch で再現する
async function receive401() {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
  await act(async () => {
    await apiFetch('/api/something')
  })
  vi.unstubAllGlobals()
}

// タブの表示状態を変えて visibilitychange を発火する
async function changeVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  await dispatchAfterEffects(document, 'visibilitychange')
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.mocked(fetchCurrentUser).mockReset()
    vi.mocked(login).mockReset()
    vi.mocked(logout).mockReset()
  })

  describe('起動時の状態復元', () => {
    it('判定中は loading で、/me がユーザーを返したら authenticated になる', async () => {
      const me = deferred()
      fetchCurrentUser.mockReturnValue(me.promise)
      setup()

      expect(screen.getByText('状態: loading')).toBeInTheDocument()

      me.resolve(USER)
      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText(`ユーザー: ${USER.email}`)).toBeInTheDocument()
    })

    it('/me が null（未ログイン）なら unauthenticated になる', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      setup()

      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('ユーザー: なし')).toBeInTheDocument()
    })

    it.each([
      ['通信エラー', () => new ApiError('network', 'x'), 'network'],
      ['サーバーエラー', () => new ApiError('server', 'x'), 'server'],
      ['想定外の例外', () => new Error('unexpected'), 'server'],
    ])('/me が%sなら、未ログインと区別して error になり、理由を errorKind に持つ', async (_label, makeError, kind) => {
      fetchCurrentUser.mockRejectedValue(makeError())
      setup()

      expect(await screen.findByText('状態: error')).toBeInTheDocument()
      expect(screen.getByText(`判定エラー: ${kind}`)).toBeInTheDocument()
      expect(screen.getByText('ユーザー: なし')).toBeInTheDocument()
    })

    it('正常に判定できたときは errorKind は null', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      setup()

      await screen.findByText('状態: authenticated')
      expect(screen.getByText('判定エラー: なし')).toBeInTheDocument()
    })

    it('/me の応答より先に login() が完了したら、login() の結果を優先する', async () => {
      const me = deferred()
      fetchCurrentUser.mockReturnValue(me.promise)
      login.mockResolvedValue(USER)
      const { user } = setup()

      await user.click(screen.getByRole('button', { name: 'login' }))
      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()

      // act() で包み、/me の結果による state 更新を反映させてから検証する
      await act(async () => {
        me.resolve(null)
      })
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })
  })

  describe('login()', () => {
    it('API を呼び、成功したら authenticated になる', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      login.mockResolvedValue(USER)
      const { user } = setup()
      await screen.findByText('状態: unauthenticated')

      await user.click(screen.getByRole('button', { name: 'login' }))

      expect(login).toHaveBeenCalledWith(CREDENTIALS)
      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText(`ユーザー: ${USER.email}`)).toBeInTheDocument()
    })

    it('失敗したらエラーを投げ、unauthenticated のまま', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      login.mockRejectedValue(new ApiError('invalid_credentials', 'x'))
      const { user } = setup()
      await screen.findByText('状態: unauthenticated')

      await user.click(screen.getByRole('button', { name: 'login' }))

      expect(await screen.findByText('エラー: invalid_credentials')).toBeInTheDocument()
      expect(screen.getByText('状態: unauthenticated')).toBeInTheDocument()
    })
  })

  describe('logout()', () => {
    it('API を呼び、成功したら unauthenticated になる', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      logout.mockResolvedValue(undefined)
      const { user } = setup()
      await screen.findByText('状態: authenticated')

      await user.click(screen.getByRole('button', { name: 'logout' }))

      expect(logout).toHaveBeenCalledTimes(1)
      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('ユーザー: なし')).toBeInTheDocument()
    })

    it('失敗したらエラーを投げ、authenticated のまま（サーバー側のセッションが残っているため）', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      logout.mockRejectedValue(new ApiError('server', 'x'))
      const { user } = setup()
      await screen.findByText('状態: authenticated')

      await user.click(screen.getByRole('button', { name: 'logout' }))

      expect(await screen.findByText('エラー: server')).toBeInTheDocument()
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })
  })

  describe('他のタブとの共有（BroadcastChannel）', () => {
    const OTHER_USER = { id: 2, email: 'other@example.com' }
    let otherTab
    let received

    beforeEach(() => {
      // 別のタブの代わり。AuthProvider と同じ名前のチャンネルを開く
      otherTab = new BroadcastChannel(AUTH_CHANNEL_NAME)
      received = []
      otherTab.onmessage = (event) => received.push(event.data)
    })

    afterEach(() => {
      otherTab.close()
    })

    // BroadcastChannel の配送は非同期なので、届いて状態が変わるまで待つ
    const postFromOtherTab = (message) =>
      act(async () => {
        otherTab.postMessage(message)
      })

    it('他のタブでログアウトしたら未ログインになり、理由は other_tab（期限切れではない）', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      setup()
      await screen.findByText('状態: authenticated')

      await postFromOtherTab({ type: 'logout' })

      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('理由: other_tab')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
    })

    it('未ログインのときに他のタブのログアウトが届いても、理由は付けない', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      setup()
      await screen.findByText('状態: unauthenticated')

      await postFromOtherTab({ type: 'logout' })
      await act(() => new Promise((r) => setTimeout(r, 30)))

      expect(screen.getByText('理由: なし')).toBeInTheDocument()
    })

    it('他のタブでログインしたら /me を呼び直してログイン中になる', async () => {
      fetchCurrentUser.mockResolvedValueOnce(null).mockResolvedValueOnce(USER)
      setup()
      await screen.findByText('状態: unauthenticated')

      await postFromOtherTab({ type: 'login' })

      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(fetchCurrentUser).toHaveBeenCalledTimes(2)
    })

    it('他のタブで別のユーザーがログインしたら、そのユーザーに切り替わる', async () => {
      fetchCurrentUser.mockResolvedValueOnce(USER).mockResolvedValueOnce(OTHER_USER)
      setup()
      await screen.findByText(`ユーザー: ${USER.email}`)

      await postFromOtherTab({ type: 'login' })

      expect(await screen.findByText(`ユーザー: ${OTHER_USER.email}`)).toBeInTheDocument()
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })

    it('ログインの問い合わせ中にログアウトが届いたら、古い問い合わせ結果でログイン中に戻さない', async () => {
      const me = deferred()
      fetchCurrentUser.mockResolvedValueOnce(USER).mockReturnValueOnce(me.promise)
      setup()
      await screen.findByText('状態: authenticated')

      await postFromOtherTab({ type: 'login' })
      await waitFor(() => expect(fetchCurrentUser).toHaveBeenCalledTimes(2))
      await postFromOtherTab({ type: 'logout' })
      await screen.findByText('理由: other_tab')
      await act(async () => {
        me.resolve(OTHER_USER)
      })

      expect(screen.getByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('理由: other_tab')).toBeInTheDocument()
    })

    it('このタブでログイン・ログアウトすると他のタブに知らせ、自分には届かない', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      login.mockResolvedValue(USER)
      logout.mockResolvedValue(undefined)
      const { user } = setup()
      await screen.findByText('状態: unauthenticated')

      await user.click(screen.getByRole('button', { name: 'login' }))
      await waitFor(() => expect(received).toEqual([{ type: 'login' }]))
      await user.click(screen.getByRole('button', { name: 'logout' }))
      await waitFor(() => expect(received).toEqual([{ type: 'login' }, { type: 'logout' }]))

      // 自分の知らせで /me を呼び直したり、理由を付けたりしない
      await act(() => new Promise((r) => setTimeout(r, 30)))
      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
      expect(screen.getByText('理由: なし')).toBeInTheDocument()
    })

    it('ログイン・ログアウトに失敗したら他のタブに知らせない', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      logout.mockRejectedValue(new ApiError('server', 'x'))
      const { user } = setup()
      await screen.findByText('状態: authenticated')

      await user.click(screen.getByRole('button', { name: 'logout' }))
      await screen.findByText('エラー: server')
      await act(() => new Promise((r) => setTimeout(r, 30)))

      expect(received).toEqual([])
    })

    it('アンマウントしたら他のタブの知らせを受け取らない（チャンネルを閉じている）', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      const { unmount } = setup()
      await screen.findByText('状態: unauthenticated')
      unmount()

      await postFromOtherTab({ type: 'login' })
      await act(() => new Promise((r) => setTimeout(r, 30)))

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })
  })

  describe('判定エラーの自動再試行', () => {
    // 時刻 0 から始まる偽のタイマー・時計で、待ち時間を正確に進める。
    // findBy* は偽のタイマー下では待てないので、act + advanceTimersByTimeAsync で進めて getBy* で確認する
    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(0)
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    const advance = (ms) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })
    const settle = () => advance(0)
    const renderProvider = () =>
      render(
        <AuthProvider>
          <Consumer />
        </AuthProvider>,
      )

    it('待ち時間を 2, 4, 8, 16, 30 秒と延ばしながら再試行し、5 回で止める', async () => {
      expect(AUTO_RETRY_DELAYS_MS).toEqual([2000, 4000, 8000, 16000, 30000])
      fetchCurrentUser.mockRejectedValue(new ApiError('network', 'x'))
      renderProvider()
      await settle()

      expect(screen.getByText('状態: error')).toBeInTheDocument()
      let elapsed = 0
      for (const [index, delay] of AUTO_RETRY_DELAYS_MS.entries()) {
        expect(screen.getByText(`次の自動再試行: ${elapsed + delay}`)).toBeInTheDocument()
        await advance(delay - 1)
        expect(fetchCurrentUser).toHaveBeenCalledTimes(index + 1)
        await advance(1)
        expect(fetchCurrentUser).toHaveBeenCalledTimes(index + 2)
        elapsed += delay
      }

      expect(screen.getByText('状態: error')).toBeInTheDocument()
      expect(screen.getByText('次の自動再試行: なし')).toBeInTheDocument()
      await advance(10 * 60 * 1000)
      expect(fetchCurrentUser).toHaveBeenCalledTimes(1 + AUTO_RETRY_DELAYS_MS.length)
    })

    it('自動再試行で判定できたら止まり、次のエラーでは待ち時間が 2 秒からやり直しになる', async () => {
      fetchCurrentUser
        .mockRejectedValueOnce(new ApiError('network', 'x'))
        .mockRejectedValueOnce(new ApiError('network', 'x'))
        .mockResolvedValueOnce(null)
      renderProvider()
      await settle()
      await advance(2000)
      await advance(4000)

      expect(screen.getByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('次の自動再試行: なし')).toBeInTheDocument()
      await advance(60 * 1000)
      expect(fetchCurrentUser).toHaveBeenCalledTimes(3)
    })

    it('止まった後に「再試行」すると、回数を数え直して 2 秒後から自動再試行する', async () => {
      fetchCurrentUser.mockRejectedValue(new ApiError('server', 'x'))
      renderProvider()
      await settle()
      for (const delay of AUTO_RETRY_DELAYS_MS) {
        await advance(delay)
      }
      expect(screen.getByText('次の自動再試行: なし')).toBeInTheDocument()
      const calls = fetchCurrentUser.mock.calls.length
      const retriedAt = Date.now()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'retry' }))
      })
      await settle()

      expect(fetchCurrentUser).toHaveBeenCalledTimes(calls + 1)
      expect(screen.getByText(`次の自動再試行: ${retriedAt + 2000}`)).toBeInTheDocument()
    })

    it('待っている間に online イベントが来たらすぐ再試行し、回数を数え直す（古いタイマーは消える）', async () => {
      fetchCurrentUser.mockRejectedValue(new ApiError('network', 'x'))
      renderProvider()
      await settle()
      await advance(2000) // 1 回目の自動再試行（t=2000）も失敗 → 次は t=6000 の予定
      expect(screen.getByText('次の自動再試行: 6000')).toBeInTheDocument()

      await advance(1000) // t=3000
      await dispatchAfterEffects(window, 'online')
      await settle()

      expect(fetchCurrentUser).toHaveBeenCalledTimes(3)
      expect(screen.getByText('次の自動再試行: 5000')).toBeInTheDocument()
      await advance(1999) // t=4999
      expect(fetchCurrentUser).toHaveBeenCalledTimes(3)
      await advance(1) // t=5000
      expect(fetchCurrentUser).toHaveBeenCalledTimes(4)
      await advance(1000) // t=6000：古い予定では呼ばない
      expect(fetchCurrentUser).toHaveBeenCalledTimes(4)
    })

    it('待っている間にログインしたら、予定していた自動再試行は行わない', async () => {
      fetchCurrentUser.mockRejectedValue(new ApiError('network', 'x'))
      login.mockResolvedValue(USER)
      renderProvider()
      await settle()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'login' }))
      })
      await settle()
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()

      await advance(60 * 1000)
      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })

    it('アンマウントしたら、予定していた自動再試行は行わない', async () => {
      fetchCurrentUser.mockRejectedValue(new ApiError('network', 'x'))
      const { unmount } = renderProvider()
      await settle()

      unmount()
      await advance(60 * 1000)

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })
  })

  describe('判定エラーからの再試行', () => {
    it('retry() で loading になって /me を呼び直し、成功すれば authenticated になる', async () => {
      const second = deferred()
      fetchCurrentUser
        .mockRejectedValueOnce(new ApiError('network', 'x'))
        .mockReturnValueOnce(second.promise)
      const { user } = setup()
      await screen.findByText('状態: error')

      await user.click(screen.getByRole('button', { name: 'retry' }))

      expect(screen.getByText('状態: loading')).toBeInTheDocument()
      expect(screen.getByText('判定エラー: なし')).toBeInTheDocument()
      expect(fetchCurrentUser).toHaveBeenCalledTimes(2)

      await act(async () => {
        second.resolve(USER)
      })
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })

    it('再試行で未ログインと分かれば unauthenticated になる', async () => {
      fetchCurrentUser.mockRejectedValueOnce(new ApiError('server', 'x')).mockResolvedValueOnce(null)
      const { user } = setup()
      await screen.findByText('状態: error')

      await user.click(screen.getByRole('button', { name: 'retry' }))

      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
    })

    it('再試行もまた失敗したら、その理由で error に戻る', async () => {
      fetchCurrentUser
        .mockRejectedValueOnce(new ApiError('network', 'x'))
        .mockRejectedValueOnce(new ApiError('server', 'x'))
      const { user } = setup()
      await screen.findByText('判定エラー: network')

      await user.click(screen.getByRole('button', { name: 'retry' }))

      expect(await screen.findByText('判定エラー: server')).toBeInTheDocument()
      expect(screen.getByText('状態: error')).toBeInTheDocument()
    })

    it('エラー中に online イベントが来たら自動で再試行する', async () => {
      fetchCurrentUser.mockRejectedValueOnce(new ApiError('network', 'x')).mockResolvedValueOnce(USER)
      setup()
      await screen.findByText('状態: error')

      await dispatchAfterEffects(window, 'online')

      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(fetchCurrentUser).toHaveBeenCalledTimes(2)
    })

    it.each([
      ['ログイン中', USER, '状態: authenticated'],
      ['未ログイン', null, '状態: unauthenticated'],
    ])('%sのときは online イベントで /me を呼ばない', async (_label, me, text) => {
      fetchCurrentUser.mockResolvedValue(me)
      setup()
      await screen.findByText(text)

      await dispatchAfterEffects(window, 'online')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })

    it('エラーから回復した後は online イベントで /me を呼ばない（リスナーを解除している）', async () => {
      fetchCurrentUser.mockRejectedValueOnce(new ApiError('network', 'x')).mockResolvedValue(USER)
      const { user } = setup()
      await screen.findByText('状態: error')
      await user.click(screen.getByRole('button', { name: 'retry' }))
      await screen.findByText('状態: authenticated')

      await dispatchAfterEffects(window, 'online')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(2)
    })

    it('エラー中に 401 を受け取っても期限切れにはしない', async () => {
      fetchCurrentUser.mockRejectedValue(new ApiError('network', 'x'))
      setup()
      await screen.findByText('状態: error')

      await receive401()

      expect(screen.getByText('状態: error')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
    })
  })

  describe('セッション切れ（API の 401）', () => {
    it('ログイン中に 401 を受け取ると、未ログイン（期限切れ）になる', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      setup()
      await screen.findByText('状態: authenticated')
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()

      await receive401()

      expect(screen.getByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('ユーザー: なし')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: true')).toBeInTheDocument()
    })

    it('未ログインのときに 401 を受け取っても期限切れにはしない', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      setup()
      await screen.findByText('状態: unauthenticated')

      await receive401()

      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
    })

    it('判定中に 401 を受け取っても無視し、/me の結果どおりになる', async () => {
      const me = deferred()
      fetchCurrentUser.mockReturnValue(me.promise)
      setup()

      await receive401()
      await act(async () => {
        me.resolve(USER)
      })

      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
    })

    it('期限切れの後に再ログインすると、未ログインになった理由（signOutReason）は消える', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      login.mockResolvedValue(USER)
      const { user } = setup()
      await screen.findByText('状態: authenticated')
      await receive401()

      await user.click(screen.getByRole('button', { name: 'login' }))

      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
      expect(screen.getByText('理由: なし')).toBeInTheDocument()
    })
  })

  describe('セッション切れ（タブ復帰時の再確認）', () => {
    afterEach(() => {
      // document 自身に定義したプロパティを消し、jsdom 本来の値に戻す
      delete document.visibilityState
    })

    it('ログイン中にタブが再表示されると /me を呼び、null なら期限切れになる', async () => {
      fetchCurrentUser.mockResolvedValueOnce(USER).mockResolvedValueOnce(null)
      setup()
      await screen.findByText('状態: authenticated')

      await changeVisibility('visible')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(2)
      expect(screen.getByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: true')).toBeInTheDocument()
    })

    it('/me がユーザーを返せばログイン中のまま', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      setup()
      await screen.findByText('状態: authenticated')

      await changeVisibility('visible')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(2)
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })

    it('/me が別のユーザーを返したら、そのユーザーに切り替える（他のブラウザ等で入れ替わった場合）', async () => {
      const OTHER_USER = { id: 2, email: 'other@example.com' }
      fetchCurrentUser.mockResolvedValueOnce(USER).mockResolvedValueOnce(OTHER_USER)
      setup()
      await screen.findByText(`ユーザー: ${USER.email}`)

      await changeVisibility('visible')

      expect(screen.getByText(`ユーザー: ${OTHER_USER.email}`)).toBeInTheDocument()
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText('理由: なし')).toBeInTheDocument()
    })

    it('/me が通信エラーならセッション切れと断定せず、ログイン中のまま', async () => {
      fetchCurrentUser
        .mockResolvedValueOnce(USER)
        .mockRejectedValueOnce(new ApiError('network', 'x'))
      setup()
      await screen.findByText('状態: authenticated')

      await changeVisibility('visible')

      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
    })

    it('タブが非表示になったときは /me を呼ばない', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      setup()
      await screen.findByText('状態: authenticated')

      await changeVisibility('hidden')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })

    it('未ログインのときはタブが再表示されても /me を呼ばない', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      setup()
      await screen.findByText('状態: unauthenticated')

      await changeVisibility('visible')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })

    it('ログアウト後はタブが再表示されても /me を呼ばない（リスナーを解除している）', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      logout.mockResolvedValue(undefined)
      const { user } = setup()
      await screen.findByText('状態: authenticated')
      await user.click(screen.getByRole('button', { name: 'logout' }))
      await screen.findByText('状態: unauthenticated')

      await changeVisibility('visible')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })

    it('アンマウント後はタブが再表示されても /me を呼ばない', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      const { unmount } = setup()
      await screen.findByText('状態: authenticated')
      unmount()

      await changeVisibility('visible')

      expect(fetchCurrentUser).toHaveBeenCalledTimes(1)
    })

    it('再確認中にログアウト→再ログインした場合、古い再確認の結果で新しいセッションを期限切れにしない', async () => {
      const recheck = deferred()
      fetchCurrentUser.mockResolvedValueOnce(USER).mockReturnValueOnce(recheck.promise)
      logout.mockResolvedValue(undefined)
      login.mockResolvedValue(USER)
      const { user } = setup()
      await screen.findByText('状態: authenticated')

      await changeVisibility('visible')
      await user.click(screen.getByRole('button', { name: 'logout' }))
      await screen.findByText('状態: unauthenticated')
      await user.click(screen.getByRole('button', { name: 'login' }))
      await screen.findByText('状態: authenticated')
      // 古いセッションに対する再確認の結果（401 → null）が遅れて届く
      await act(async () => {
        recheck.resolve(null)
      })

      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText('期限切れ: false')).toBeInTheDocument()
    })
  })

  it('Context が公開する値は決まった一覧だけ（内部状態の autoRetries や、廃止した expired は出さない）', async () => {
    fetchCurrentUser.mockResolvedValue(USER)
    function KeyProbe() {
      return <p>キー: {Object.keys(useAuth()).sort().join(',')}</p>
    }
    render(
      <AuthProvider>
        <KeyProbe />
      </AuthProvider>,
    )
    await act(async () => {})

    expect(screen.getByText(/^キー: /)).toHaveTextContent(
      `キー: ${['errorKind', 'login', 'logout', 'nextRetryAt', 'retry', 'signOutReason', 'status', 'user'].sort().join(',')}`,
    )
  })

  it('AuthProvider の外で useAuth() を使うとエラーになる', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => render(<Consumer />)).toThrow('useAuth must be used within <AuthProvider>')

    vi.mocked(console.error).mockRestore()
  })
})
