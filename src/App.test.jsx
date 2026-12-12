import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { AuthError, fetchCurrentUser, login, logout } from './api/auth.js'
import { confirmPasswordReset, requestPasswordReset } from './api/passwordReset.js'
import AuthProvider from './auth/AuthProvider.jsx'
import App from './App.jsx'

vi.mock('./api/auth.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, fetchCurrentUser: vi.fn(), login: vi.fn(), logout: vi.fn() }
})
vi.mock('./api/passwordReset.js', () => ({
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
}))

const USER = { id: 1, email: 'user@example.com' }
const LOGIN_HEADING = { name: 'ログイン' }
const WINDOW_SIZE_TEXT = /^ウィンドウの幅: \d+px$/

function CurrentLocation() {
  const { pathname, search } = useLocation()
  return <p>現在の URL: {pathname + search}</p>
}

// ブラウザの「戻る」の代わり
function BackButton() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)}>
      ブラウザの戻る
    </button>
  )
}

/**
 * path: 開くパス。配列なら履歴として扱い、最後の要素を現在のページにする
 * currentUser: null なら未ログイン、オブジェクトならログイン中として起動する
 * meError: 指定すると最初の /me がそのエラーで失敗する（再試行以降は currentUser を返す）
 */
function renderAt(path, { currentUser = null, meError } = {}) {
  fetchCurrentUser.mockResolvedValue(currentUser)
  if (meError) {
    fetchCurrentUser.mockRejectedValueOnce(meError)
  }
  const user = userEvent.setup()
  const entries = Array.isArray(path) ? path : [path]
  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <AuthProvider>
        <App />
        <CurrentLocation />
        <BackButton />
      </AuthProvider>
    </MemoryRouter>,
  )
  return { user }
}

const getNav = () => within(screen.getByRole('navigation', { name: 'メインナビゲーション' }))

// 画面遷移の結合テストでは 1 文字ずつの入力（user.type）は不要で、App 全体の再描画が
// 文字数ぶん走って遅くなる（負荷が高いとタイムアウトする）。貼り付けで一度に入力する。
// 入力欄そのものの挙動は各画面のテストで user.type を使って確認している。
async function fillIn(user, field, value) {
  await user.click(field)
  await user.paste(value)
}

async function submitLogin(user) {
  await fillIn(user, screen.getByLabelText('メールアドレス'), USER.email)
  await fillIn(user, screen.getByLabelText('パスワード'), 'password123')
  await user.click(screen.getByRole('button', { name: 'ログイン' }))
}

// イベントを発火する前に、保留中の useEffect（リスナー登録）を act で済ませる。
// findBy* は描画を待つだけで effect までは待たないため、そのまま発火すると登録前に捨てられることがある。
async function dispatchAfterEffects(target, type) {
  await act(async () => {})
  await act(async () => {
    target.dispatchEvent(new Event(type))
  })
}

describe('App', () => {
  beforeEach(() => {
    vi.mocked(fetchCurrentUser).mockReset()
    vi.mocked(login).mockReset()
    vi.mocked(logout).mockReset()
  })

  describe('未ログイン', () => {
    it.each(['/', '/login'])('%s ではログイン画面が表示される', async (path) => {
      renderAt(path)

      expect(await screen.findByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /login')).toBeInTheDocument()
    })

    it('/window-size はログイン画面にリダイレクトされる', async () => {
      renderAt('/window-size')

      expect(await screen.findByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /login')).toBeInTheDocument()
      expect(screen.queryByText(WINDOW_SIZE_TEXT)).not.toBeInTheDocument()
    })

    it('リダイレクトされた後にログインすると、元のページ（クエリ含む）に戻る', async () => {
      login.mockResolvedValue(USER)
      const { user } = renderAt('/window-size?from=bookmark')
      await screen.findByRole('heading', LOGIN_HEADING)

      await submitLogin(user)

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /window-size?from=bookmark')).toBeInTheDocument()
    })

    it('ログイン画面から直接ログインすると /window-size に移動する', async () => {
      login.mockResolvedValue(USER)
      const { user } = renderAt('/login')
      await screen.findByRole('heading', LOGIN_HEADING)

      await submitLogin(user)

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /window-size')).toBeInTheDocument()
    })

    it('ヘッダーには「ログイン」リンクだけが出る', async () => {
      renderAt('/login')
      await screen.findByRole('heading', LOGIN_HEADING)

      expect(getNav().getByRole('link', { name: 'ログイン' })).toBeInTheDocument()
      expect(getNav().queryByRole('link', { name: 'ウィンドウサイズ' })).not.toBeInTheDocument()
    })
  })

  describe('ログイン中', () => {
    it('/window-size が表示される', async () => {
      renderAt('/window-size', { currentUser: USER })

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
    })

    it.each(['/', '/login'])('%s は /window-size にリダイレクトされる', async (path) => {
      renderAt(path, { currentUser: USER })

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /window-size')).toBeInTheDocument()
      expect(screen.queryByRole('heading', LOGIN_HEADING)).not.toBeInTheDocument()
    })

    it('ヘッダーにメールアドレスとログアウトボタンが出る', async () => {
      renderAt('/window-size', { currentUser: USER })
      await screen.findByText(WINDOW_SIZE_TEXT)

      expect(getNav().getByText(USER.email)).toBeInTheDocument()
      expect(getNav().getByRole('button', { name: 'ログアウト' })).toBeInTheDocument()
      expect(getNav().queryByRole('link', { name: 'ログイン' })).not.toBeInTheDocument()
    })

    it('ログアウトするとログイン画面に移動し、/window-size には入れなくなる', async () => {
      logout.mockResolvedValue(undefined)
      const { user } = renderAt('/window-size', { currentUser: USER })
      await screen.findByText(WINDOW_SIZE_TEXT)

      await user.click(getNav().getByRole('button', { name: 'ログアウト' }))

      expect(await screen.findByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
      expect(getNav().getByRole('link', { name: 'ログイン' })).toBeInTheDocument()
      expect(getNav().queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
    })

    it('ログアウト後に「戻る」と、ログイン必須ページではなくその前のページに戻る（履歴を置き換える）', async () => {
      logout.mockResolvedValue(undefined)
      const { user } = renderAt(['/no-such-page', '/window-size'], { currentUser: USER })
      await screen.findByText(WINDOW_SIZE_TEXT)
      await user.click(getNav().getByRole('button', { name: 'ログアウト' }))
      await screen.findByRole('heading', LOGIN_HEADING)

      await user.click(screen.getByRole('button', { name: 'ブラウザの戻る' }))

      expect(screen.getByText('現在の URL: /no-such-page')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()
    })
  })

  describe('セッション切れ', () => {
    afterEach(() => {
      delete document.visibilityState
    })

    it('タブ復帰時にセッション切れが分かると /login に移動して案内を出し、再ログインで元のページに戻る', async () => {
      fetchCurrentUser.mockResolvedValueOnce(USER).mockResolvedValueOnce(null)
      login.mockResolvedValue(USER)
      const { user } = renderAt('/window-size?tab=1', { currentUser: USER })
      await screen.findByText(WINDOW_SIZE_TEXT)

      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      await dispatchAfterEffects(document, 'visibilitychange')

      expect(await screen.findByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /login')).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent(
        'セッションの有効期限が切れました。もう一度ログインしてください',
      )
      expect(getNav().getByRole('link', { name: 'ログイン' })).toBeInTheDocument()

      await submitLogin(user)

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /window-size?tab=1')).toBeInTheDocument()
    })
  })

  describe('パスワード再設定', () => {
    beforeEach(() => {
      vi.mocked(requestPasswordReset).mockReset()
      vi.mocked(confirmPasswordReset).mockReset()
    })

    it('ログイン画面のリンクから申請画面へ行き、申請してログイン画面へ戻れる', async () => {
      requestPasswordReset.mockResolvedValue(undefined)
      const { user } = renderAt('/login')
      await screen.findByRole('heading', LOGIN_HEADING)

      await user.click(screen.getByRole('link', { name: 'パスワードをお忘れですか？' }))
      expect(screen.getByRole('heading', { name: 'パスワードの再設定' })).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /forgot-password')).toBeInTheDocument()

      await fillIn(user, screen.getByLabelText('メールアドレス'), USER.email)
      await user.click(screen.getByRole('button', { name: '再設定リンクを送信' }))
      await screen.findByRole('heading', { name: 'メールを確認してください' })

      await user.click(screen.getByRole('link', { name: 'ログイン画面へ戻る' }))
      expect(screen.getByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
    })

    async function submitNewPassword(user) {
      await fillIn(user, await screen.findByLabelText('新しいパスワード'), 'newpassword')
      await fillIn(user, screen.getByLabelText('新しいパスワード（確認）'), 'newpassword')
      await user.click(screen.getByRole('button', { name: 'パスワードを変更' }))
    }

    it('メールのリンクから新しいパスワードを設定すると、完了を案内し、ログイン画面へ進める', async () => {
      confirmPasswordReset.mockResolvedValue(undefined)
      const { user } = renderAt('/reset-password?token=abc')

      await submitNewPassword(user)

      expect(
        await screen.findByRole('heading', { name: 'パスワードを変更しました' }),
      ).toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: 'ログイン画面へ' }))

      expect(screen.getByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /login')).toBeInTheDocument()
      // ログイン画面には変更完了の案内を持ち越さない（リロードで出続ける問題の原因だった）
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('ログイン中に新しいパスワードを設定しても完了を案内し、トップへ進める', async () => {
      confirmPasswordReset.mockResolvedValue(undefined)
      const { user } = renderAt('/reset-password?token=abc', { currentUser: USER })
      await getNav().findByRole('button', { name: 'ログアウト' })

      await submitNewPassword(user)

      expect(
        await screen.findByRole('heading', { name: 'パスワードを変更しました' }),
      ).toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: 'トップへ' }))

      expect(screen.getByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
    })

    it('ログイン中に /forgot-password を開くと /window-size にリダイレクトされる', async () => {
      renderAt('/forgot-password', { currentUser: USER })

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /window-size')).toBeInTheDocument()
    })

    it('ログイン中でも /reset-password は表示される（メールのリンクから開くため）', async () => {
      renderAt('/reset-password?token=abc', { currentUser: USER })
      // 判定の完了を待つ（ヘッダーにログアウトボタンが出る）
      await getNav().findByRole('button', { name: 'ログアウト' })

      expect(screen.getByRole('heading', { name: '新しいパスワードの設定' })).toBeInTheDocument()
      // トークンは表示時に URL から消える
      expect(screen.getByText('現在の URL: /reset-password')).toBeInTheDocument()
    })
  })

  describe('ログイン状態の判定エラー', () => {
    const NETWORK_MESSAGE =
      'ログイン状態を確認できませんでした。ネットワーク接続を確認して、もう一度お試しください'
    const networkError = () => new AuthError('network', 'x')

    it('/window-size では、ログイン画面に飛ばさずエラー画面を出し、再試行で表示できる', async () => {
      const { user } = renderAt('/window-size', { currentUser: USER, meError: networkError() })

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(screen.getByText('現在の URL: /window-size')).toBeInTheDocument()
      expect(screen.queryByRole('heading', LOGIN_HEADING)).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: '再試行' }))

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('/login でもエラー画面を出し、再試行で未ログインと分かればログイン画面を出す', async () => {
      const { user } = renderAt('/login', { meError: networkError() })

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(screen.queryByLabelText('メールアドレス')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: '再試行' }))

      expect(await screen.findByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
    })

    it('/login で再試行してログイン中と分かれば /window-size へ進む', async () => {
      const { user } = renderAt('/login', { currentUser: USER, meError: networkError() })
      await screen.findByRole('alert')

      await user.click(screen.getByRole('button', { name: '再試行' }))

      expect(await screen.findByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /window-size')).toBeInTheDocument()
    })

    it('/reset-password はログイン状態に関係なく表示する', async () => {
      renderAt('/reset-password?token=abc', { meError: networkError() })
      await waitFor(() => expect(fetchCurrentUser).toHaveBeenCalled())

      expect(screen.getByRole('heading', { name: '新しいパスワードの設定' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '再試行' })).not.toBeInTheDocument()
    })

    it('待っていれば自動で再試行され、判定できたら本来の画面に進む', async () => {
      vi.useFakeTimers()
      try {
        renderAt('/window-size', { currentUser: USER, meError: networkError() })
        await act(async () => {
          await vi.advanceTimersByTimeAsync(0)
        })
        expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
        expect(screen.getByText('2秒後に自動で再試行します')).toBeInTheDocument()

        await act(async () => {
          await vi.advanceTimersByTimeAsync(2000)
        })

        expect(screen.getByText(WINDOW_SIZE_TEXT)).toBeInTheDocument()
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        expect(fetchCurrentUser).toHaveBeenCalledTimes(2)
      } finally {
        vi.useRealTimers()
      }
    })

    it('ヘッダーにはログインリンクもログアウトボタンも出さない', async () => {
      renderAt('/window-size', { meError: networkError() })
      await screen.findByRole('alert')

      expect(getNav().getAllByRole('link')).toHaveLength(1)
      expect(getNav().queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
    })
  })

  describe('判定中', () => {
    it.each(['/login', '/window-size'])(
      '%s では「読み込み中…」を出し、リダイレクトしない',
      async (path) => {
        fetchCurrentUser.mockReturnValue(new Promise(() => {}))
        render(
          <MemoryRouter initialEntries={[path]}>
            <AuthProvider>
              <App />
              <CurrentLocation />
            </AuthProvider>
          </MemoryRouter>,
        )

        expect(screen.getByRole('status')).toHaveTextContent('読み込み中…')
        expect(screen.getByText(`現在の URL: ${path}`)).toBeInTheDocument()
        expect(screen.queryByRole('heading', LOGIN_HEADING)).not.toBeInTheDocument()
        expect(screen.queryByText(WINDOW_SIZE_TEXT)).not.toBeInTheDocument()
      },
    )
  })

  describe('共通', () => {
    it('存在しないパスでは 404 ページが表示され、ログイン画面に戻れる', async () => {
      const { user } = renderAt('/no-such-page')

      expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()

      await user.click(screen.getByRole('link', { name: 'ログイン画面へ戻る' }))

      expect(await screen.findByRole('heading', LOGIN_HEADING)).toBeInTheDocument()
    })

    it.each(['/', '/login', '/window-size', '/no-such-page'])(
      '%s でもヘッダーのナビゲーションが表示される',
      async (path) => {
        renderAt(path)

        expect(getNav().getByRole('link', { name: 'my-react-app' })).toBeInTheDocument()
        // 状態判定の完了を待ってから終える
        expect(await getNav().findByRole('link', { name: 'ログイン' })).toBeInTheDocument()
      },
    )
  })
})
