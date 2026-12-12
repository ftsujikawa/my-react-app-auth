import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AuthError, fetchCurrentUser, login } from '../api/auth.js'
import { AuthContext } from '../auth/AuthContext.js'
import AuthProvider from '../auth/AuthProvider.jsx'
import GuestOnly from '../auth/GuestOnly.jsx'
import LoginPage from './LoginPage.jsx'

// API 呼び出し（fetch）は auth.test.js で検証する。ここでは API 関数だけ差し替え、
// AuthProvider と GuestOnly は本物を使う（ログイン成功後の遷移は GuestOnly が行うため）。
vi.mock('../api/auth.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, fetchCurrentUser: vi.fn(), login: vi.fn(), logout: vi.fn() }
})

const VALID_EMAIL = 'user@example.com'
const VALID_PASSWORD = 'password123'
const USER = { id: 1, email: VALID_EMAIL }

async function setup() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
          </Route>
          <Route path="/window-size" element={<p>ログイン後の画面</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
  // 起動時のログイン状態判定（/me）が終わるとフォームが出る
  const email = await screen.findByLabelText('メールアドレス')
  return {
    user,
    email,
    password: screen.getByLabelText('パスワード'),
    submit: screen.getByRole('button', { name: 'ログイン' }),
  }
}

async function fillValid(user, email, password) {
  await user.type(email, VALID_EMAIL)
  await user.type(password, VALID_PASSWORD)
}

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.mocked(fetchCurrentUser).mockReset().mockResolvedValue(null)
    vi.mocked(login).mockReset()
  })

  describe('表示', () => {
    it('見出しと入力項目、ボタン、リンクが表示される', async () => {
      const { email, password, submit } = await setup()

      expect(screen.getByRole('heading', { name: 'ログイン' })).toBeInTheDocument()
      expect(email).toHaveAttribute('type', 'email')
      expect(password).toHaveAttribute('type', 'password')
      expect(screen.getByRole('checkbox', { name: 'ログイン状態を保持する' })).not.toBeChecked()
      expect(screen.getByRole('link', { name: 'パスワードをお忘れですか？' })).toHaveAttribute(
        'href',
        '/forgot-password',
      )
      expect(submit).toBeEnabled()
    })

    it('初期状態ではエラーもセッション切れの案内も出ていない', async () => {
      await setup()

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    // 表示の出し分けだけを確認するため、Context の値を直接渡す
    function renderWith({ signOutReason = null, locationState } = {}) {
      render(
        <AuthContext
          value={{ status: 'unauthenticated', user: null, signOutReason, login: vi.fn(), logout: vi.fn() }}
        >
          <MemoryRouter initialEntries={[{ pathname: '/login', state: locationState }]}>
            <LoginPage />
          </MemoryRouter>
        </AuthContext>,
      )
    }

    it.each([
      ['expired', 'セッションの有効期限が切れました。もう一度ログインしてください'],
      ['other_tab', '別のタブでログアウトしました。続けるにはもう一度ログインしてください'],
    ])('未ログインになった理由が %s なら案内を表示する', (signOutReason, message) => {
      renderWith({ signOutReason })

      expect(screen.getByRole('status')).toHaveTextContent(message)
    })

    it('履歴の state に passwordReset があっても、変更完了の案内は出さない（再設定画面で案内する）', () => {
      renderWith({ locationState: { passwordReset: true } })

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('バリデーション', () => {
    it('未入力で送信すると両方の必須エラーが出て、API は呼ばれない', async () => {
      const { user, email, password, submit } = await setup()

      await user.click(submit)

      expect(screen.getByText('メールアドレスを入力してください')).toBeInTheDocument()
      expect(screen.getByText('パスワードを入力してください')).toBeInTheDocument()
      expect(email).toHaveAttribute('aria-invalid', 'true')
      expect(password).toHaveAttribute('aria-invalid', 'true')
      expect(email).toHaveAccessibleDescription('メールアドレスを入力してください')
      expect(login).not.toHaveBeenCalled()
    })

    it('空白だけのメールアドレスは未入力として扱う', async () => {
      const { user, email, submit } = await setup()

      await user.type(email, '   ')
      await user.click(submit)

      expect(screen.getByText('メールアドレスを入力してください')).toBeInTheDocument()
    })

    it.each(['abc', 'abc@', 'abc@example', 'a b@example.com'])(
      'メールアドレス "%s" は形式エラーになる',
      async (value) => {
        const { user, email, submit } = await setup()

        await user.type(email, value)
        await user.click(submit)

        expect(screen.getByText('メールアドレスの形式が正しくありません')).toBeInTheDocument()
      },
    )

    it('パスワードが7文字だとエラーで API は呼ばれず、8文字だと API が呼ばれる', async () => {
      login.mockReturnValue(new Promise(() => {}))
      const { user, email, password, submit } = await setup()
      await user.type(email, VALID_EMAIL)

      await user.type(password, '1234567')
      await user.click(submit)
      expect(screen.getByText('パスワードは8文字以上で入力してください')).toBeInTheDocument()
      expect(login).not.toHaveBeenCalled()

      await user.type(password, '8')
      await user.click(submit)
      expect(screen.queryByText('パスワードは8文字以上で入力してください')).not.toBeInTheDocument()
      expect(login).toHaveBeenCalledTimes(1)
    })

    it('エラーのある項目を入力し直すと、その項目のエラーだけ消える', async () => {
      const { user, email, password, submit } = await setup()

      await user.click(submit)
      await user.type(email, 'u')

      expect(screen.queryByText('メールアドレスを入力してください')).not.toBeInTheDocument()
      expect(email).toHaveAttribute('aria-invalid', 'false')
      expect(screen.getByText('パスワードを入力してください')).toBeInTheDocument()
      expect(password).toHaveAttribute('aria-invalid', 'true')
    })
  })

  describe('ログイン', () => {
    it('入力内容でログイン API を呼び、成功したら /window-size に移動する', async () => {
      login.mockResolvedValue(USER)
      const { user, email, password, submit } = await setup()

      await user.type(email, `  ${VALID_EMAIL} `)
      await user.type(password, VALID_PASSWORD)
      await user.click(submit)

      expect(login).toHaveBeenCalledWith({
        email: VALID_EMAIL,
        password: VALID_PASSWORD,
        remember: false,
      })
      expect(await screen.findByText('ログイン後の画面')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'ログイン' })).not.toBeInTheDocument()
    })

    it('「ログイン状態を保持する」をオンにすると remember=true で送る', async () => {
      login.mockResolvedValue(USER)
      const { user, email, password, submit } = await setup()

      await fillValid(user, email, password)
      await user.click(screen.getByRole('checkbox', { name: 'ログイン状態を保持する' }))
      await user.click(submit)

      expect(login).toHaveBeenCalledWith(expect.objectContaining({ remember: true }))
    })

    it('Enter キーでも送信できる', async () => {
      login.mockResolvedValue(USER)
      const { user, email, password } = await setup()

      await user.type(email, VALID_EMAIL)
      await user.type(password, `${VALID_PASSWORD}{Enter}`)

      expect(await screen.findByText('ログイン後の画面')).toBeInTheDocument()
    })

    it('送信中はボタンが無効になり「ログイン中…」と表示され、二重送信されない', async () => {
      const pending = deferred()
      login.mockReturnValue(pending.promise)
      const { user, email, password, submit } = await setup()

      await fillValid(user, email, password)
      await user.click(submit)

      const busyButton = screen.getByRole('button', { name: 'ログイン中…' })
      expect(busyButton).toBeDisabled()
      expect(busyButton.form).toHaveAttribute('aria-busy', 'true')

      await user.type(password, '{Enter}')
      expect(login).toHaveBeenCalledTimes(1)

      pending.resolve(USER)
      expect(await screen.findByText('ログイン後の画面')).toBeInTheDocument()
    })

    it.each([
      ['invalid_credentials', 'メールアドレスまたはパスワードが正しくありません'],
      ['network', '通信に失敗しました。ネットワーク接続を確認してください'],
      ['server', 'ログインに失敗しました。時間をおいて再度お試しください'],
    ])('失敗（%s）したらメッセージを出し、ログイン画面に留まる', async (kind, message) => {
      login.mockRejectedValue(new AuthError(kind, 'test'))
      const { user, email, password, submit } = await setup()

      await fillValid(user, email, password)
      await user.click(submit)

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByRole('button', { name: 'ログイン' })).toBeEnabled()
      expect(screen.queryByText('ログイン後の画面')).not.toBeInTheDocument()
    })

    it('AuthError 以外の例外でも汎用メッセージを出す', async () => {
      login.mockRejectedValue(new Error('unexpected'))
      const { user, email, password, submit } = await setup()

      await fillValid(user, email, password)
      await user.click(submit)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'ログインに失敗しました。時間をおいて再度お試しください',
      )
    })

    it('失敗メッセージは入力し直すと消え、再送信で成功できる', async () => {
      login.mockRejectedValueOnce(new AuthError('invalid_credentials', 'test'))
      login.mockResolvedValueOnce(USER)
      const { user, email, password, submit } = await setup()

      await fillValid(user, email, password)
      await user.click(submit)
      expect(await screen.findByRole('alert')).toBeInTheDocument()

      await user.type(password, 'x')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()

      await user.click(submit)
      expect(await screen.findByText('ログイン後の画面')).toBeInTheDocument()
      expect(login).toHaveBeenCalledTimes(2)
    })
  })

  describe('操作', () => {
    it('表示ボタンでパスワードの表示・非表示を切り替えられる', async () => {
      const { user, password } = await setup()
      const toggle = screen.getByRole('button', { name: '表示' })

      expect(toggle).toHaveAttribute('aria-pressed', 'false')

      await user.click(toggle)
      expect(password).toHaveAttribute('type', 'text')
      expect(toggle).toHaveTextContent('隠す')
      expect(toggle).toHaveAttribute('aria-pressed', 'true')

      await user.click(toggle)
      expect(password).toHaveAttribute('type', 'password')
      expect(toggle).toHaveTextContent('表示')
    })

    it('表示切り替えボタンを押してもフォームは送信されない', async () => {
      const { user } = await setup()

      await user.click(screen.getByRole('button', { name: '表示' }))

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(login).not.toHaveBeenCalled()
    })

    it('ログイン状態を保持するのチェックを切り替えられる', async () => {
      const { user } = await setup()
      const remember = screen.getByRole('checkbox', { name: 'ログイン状態を保持する' })

      await user.click(remember)
      expect(remember).toBeChecked()

      await user.click(remember)
      expect(remember).not.toBeChecked()
    })
  })
})
