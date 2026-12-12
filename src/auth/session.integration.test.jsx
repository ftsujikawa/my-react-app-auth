// AuthProvider と本物の API クライアント（auth.js → apiFetch）をつないだ結合テスト。
// 他のテストは API 関数を vi.mock で差し替えるため、apiFetch の 401 通知の経路を通らない。
// ここでは fetch だけを差し替え、その経路を含めて確認する。
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useAuth } from './AuthContext.js'
import AuthProvider from './AuthProvider.jsx'

const USER = { id: 1, email: 'user@example.com' }
const CREDENTIALS = { email: USER.email, password: 'password123', remember: false }

const json = (status, body = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

/**
 * エンドポイントごとの応答を順番に返す偽の fetch。
 * 値に関数を入れると、その応答は呼び出し側が resolve するまで保留になる（resolve 関数を渡す）。
 */
function stubFetch(responses) {
  const queues = Object.fromEntries(Object.entries(responses).map(([k, v]) => [k, [...v]]))
  const fetchMock = vi.fn((url) => {
    const next = queues[url]?.shift()
    if (next === undefined) {
      return Promise.reject(new Error(`unexpected fetch: ${url}`))
    }
    return typeof next === 'function' ? new Promise((resolve) => next(resolve)) : Promise.resolve(next)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function Probe() {
  const auth = useAuth()
  return (
    <div>
      <p>
        状態: {auth.status} / 期限切れ: {String(auth.signOutReason === 'expired')}
      </p>
      <p>
        理由: {auth.signOutReason ?? 'なし'} / ユーザー: {auth.user?.email ?? 'なし'}
      </p>
      <button type="button" onClick={() => auth.login(CREDENTIALS)}>
        login
      </button>
      <button type="button" onClick={() => auth.logout()}>
        logout
      </button>
    </div>
  )
}

// act 内で描画・Promise・effect をすべて済ませる（偽の fetch は即時か、明示的に resolve する）
const flush = () => act(async () => {})
const click = (name) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
const showTab = () =>
  act(async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
const stateText = () => screen.getByText(/^状態: /).textContent

function renderProvider() {
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete document.visibilityState
})

describe('AuthProvider + 本物の API クライアント', () => {
  it('起動時に /me でログイン状態を復元し、ログアウト・ログインで切り替わる', async () => {
    stubFetch({
      '/api/auth/me': [json(200, { user: USER })],
      '/api/auth/logout': [{ ok: true, status: 204 }],
      '/api/auth/login': [json(200, { user: USER })],
    })
    renderProvider()
    await flush()
    expect(stateText()).toBe('状態: authenticated / 期限切れ: false')

    await click('logout')
    expect(stateText()).toBe('状態: unauthenticated / 期限切れ: false')

    await click('login')
    expect(stateText()).toBe('状態: authenticated / 期限切れ: false')
  })

  it('同じセッションのまま 401 が返れば、セッション切れとして扱う', async () => {
    stubFetch({ '/api/auth/me': [json(200, { user: USER }), json(401)] })
    renderProvider()
    await flush()

    await showTab()

    expect(stateText()).toBe('状態: unauthenticated / 期限切れ: true')
  })

  it('再確認中にログアウト→再ログインした場合、古い /me の 401 で新しいセッションを期限切れにしない', async () => {
    let resolveStaleMe
    stubFetch({
      '/api/auth/me': [json(200, { user: USER }), (resolve) => (resolveStaleMe = resolve)],
      '/api/auth/logout': [{ ok: true, status: 204 }],
      '/api/auth/login': [json(200, { user: USER })],
    })
    renderProvider()
    await flush()

    await showTab() // 再確認の /me は保留のまま
    await click('logout')
    await click('login')
    expect(stateText()).toBe('状態: authenticated / 期限切れ: false')

    await act(async () => resolveStaleMe(json(401))) // 古いセッションに対する 401 が遅れて届く

    expect(stateText()).toBe('状態: authenticated / 期限切れ: false')
  })

  it('ログイン前に送った別の API の 401 が、ログイン後に届いても期限切れにしない', async () => {
    let resolveStaleMe
    stubFetch({
      '/api/auth/me': [json(401), (resolve) => (resolveStaleMe = resolve)],
      '/api/auth/login': [json(200, { user: USER })],
    })
    renderProvider()
    await flush()
    expect(stateText()).toBe('状態: unauthenticated / 期限切れ: false')

    // 未ログインのうちに送られたリクエスト（ここでは /me で代用）が保留になる
    const { fetchCurrentUser } = await import('../api/auth.js')
    let pending
    await act(async () => {
      pending = fetchCurrentUser()
    })
    await click('login')
    expect(stateText()).toBe('状態: authenticated / 期限切れ: false')

    await act(async () => {
      resolveStaleMe(json(401))
      await pending
    })

    expect(stateText()).toBe('状態: authenticated / 期限切れ: false')
  })
})

describe('2 つのタブ（同じブラウザ）', () => {
  // AuthProvider を 2 つ描画し、それぞれを別のタブに見立てる（BroadcastChannel で連携する）
  function renderTwoTabs() {
    const tabA = render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    const tabB = render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    return { a: within(tabA.container), b: within(tabB.container) }
  }
  const textOf = (tab, pattern) => tab.getByText(pattern).textContent

  it('タブ A でログアウトすると、タブ B は「別のタブでログアウト」として未ログインになる', async () => {
    stubFetch({
      '/api/auth/me': [json(200, { user: USER }), json(200, { user: USER })],
      '/api/auth/logout': [{ ok: true, status: 204 }],
    })
    const { a, b } = renderTwoTabs()
    await flush()
    expect(textOf(b, /^状態: /)).toBe('状態: authenticated / 期限切れ: false')

    await act(async () => {
      fireEvent.click(a.getByRole('button', { name: 'logout' }))
    })

    await waitFor(() =>
      expect(textOf(b, /^状態: /)).toBe('状態: unauthenticated / 期限切れ: false'),
    )
    expect(textOf(b, /^理由: /)).toBe('理由: other_tab / ユーザー: なし')
    // ログアウトした本人（タブ A）には理由を付けない
    expect(textOf(a, /^理由: /)).toBe('理由: なし / ユーザー: なし')
  })

  it('タブ A で別のユーザーがログインすると、タブ B もそのユーザーに切り替わる', async () => {
    const OTHER = { id: 2, email: 'other@example.com' }
    stubFetch({
      // 起動時の /me（A, B）→ ログイン後に B が呼び直す /me
      '/api/auth/me': [json(200, { user: USER }), json(200, { user: USER }), json(200, { user: OTHER })],
      '/api/auth/login': [json(200, { user: OTHER })],
    })
    const { a, b } = renderTwoTabs()
    await flush()
    expect(textOf(b, /^理由: /)).toBe(`理由: なし / ユーザー: ${USER.email}`)

    await act(async () => {
      fireEvent.click(a.getByRole('button', { name: 'login' }))
    })

    await waitFor(() => expect(textOf(b, /^理由: /)).toBe(`理由: なし / ユーザー: ${OTHER.email}`))
    expect(textOf(b, /^状態: /)).toBe('状態: authenticated / 期限切れ: false')
  })
})
