import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { AuthError } from '../api/client.js'
import { confirmPasswordReset } from '../api/passwordReset.js'
import { AuthContext } from '../auth/AuthContext.js'
import ResetPasswordPage from './ResetPasswordPage.jsx'

vi.mock('../api/passwordReset.js', () => ({
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
}))

const TOKEN = 'reset-token-123'
const NEW_PASSWORD = 'newpassword'
const INVALID_LINK_MESSAGE =
  'リンクが無効か、有効期限が切れています。もう一度再設定を申請してください。'
const MISSING_TOKEN_MESSAGE =
  'このページはメールのリンクから開いてください。リンクを開き直すか、再設定を申請し直してください。'

function CurrentLocation() {
  const { pathname, search } = useLocation()
  return <p>現在の URL: {pathname + search}</p>
}

function BackButton() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)}>
      戻る
    </button>
  )
}

/**
 * entries: 履歴（最後が現在のページ）。文字列なら 1 件だけ
 * status: ログイン状態（表示の出し分けだけを見るので Context の値を直接渡す）
 */
function setup(entries = `/reset-password?token=${TOKEN}`, { status = 'unauthenticated' } = {}) {
  const user = userEvent.setup()
  const initialEntries = Array.isArray(entries) ? entries : [entries]
  render(
    <AuthContext value={{ status, user: null, login: vi.fn(), logout: vi.fn(), retry: vi.fn() }}>
      <MemoryRouter initialEntries={initialEntries} initialIndex={initialEntries.length - 1}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<p>ログイン画面</p>} />
          <Route path="/window-size" element={<p>トップ画面</p>} />
          <Route path="/forgot-password" element={<p>再設定申請画面</p>} />
          <Route path="/previous" element={<p>前のページ</p>} />
        </Routes>
        <CurrentLocation />
        <BackButton />
      </MemoryRouter>
    </AuthContext>,
  )
  return { user }
}

const getPassword = () => screen.getByLabelText('新しいパスワード')
const getConfirmation = () => screen.getByLabelText('新しいパスワード（確認）')
const getSubmit = () => screen.getByRole('button', { name: 'パスワードを変更' })

async function fill(user, password, confirmation = password) {
  await user.type(getPassword(), password)
  await user.type(getConfirmation(), confirmation)
}

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    vi.mocked(confirmPasswordReset).mockReset()
  })

  describe('表示', () => {
    it('トークン付きの URL ではフォームが表示される', () => {
      setup()

      expect(screen.getByRole('heading', { name: '新しいパスワードの設定' })).toBeInTheDocument()
      expect(getPassword()).toHaveAttribute('type', 'password')
      expect(getPassword()).toHaveAttribute('autocomplete', 'new-password')
      expect(getPassword()).toHaveAccessibleDescription('8文字以上で入力してください')
      expect(getConfirmation()).toHaveAttribute('type', 'password')
      expect(getSubmit()).toBeEnabled()
    })

    it.each(['/reset-password', '/reset-password?token='])(
      'トークンが無い URL（%s）では、メールのリンクから開くよう案内する',
      async (path) => {
        const { user } = setup(path)

        expect(screen.getByRole('alert')).toHaveTextContent(MISSING_TOKEN_MESSAGE)
        expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()

        await user.click(screen.getByRole('link', { name: '再設定を申請し直す' }))
        expect(screen.getByText('再設定申請画面')).toBeInTheDocument()
      },
    )
  })

  describe('トークンを URL に残さない', () => {
    it('開くと URL からトークンが消え、フォームはそのまま使える', () => {
      setup()

      expect(screen.getByText('現在の URL: /reset-password')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: '新しいパスワードの設定' })).toBeInTheDocument()
    })

    it('トークン以外のクエリは残す', () => {
      setup(`/reset-password?token=${TOKEN}&lang=ja`)

      expect(screen.getByText('現在の URL: /reset-password?lang=ja')).toBeInTheDocument()
    })

    it('履歴も置き換えるので、「戻る」でトークン付きの URL に戻らない', async () => {
      const { user } = setup(['/previous', `/reset-password?token=${TOKEN}`])

      await user.click(screen.getByRole('button', { name: '戻る' }))

      expect(screen.getByText('前のページ')).toBeInTheDocument()
      expect(screen.getByText('現在の URL: /previous')).toBeInTheDocument()
    })

    it('URL から消した後も、送信には元のトークンを使う', async () => {
      confirmPasswordReset.mockResolvedValue(undefined)
      const { user } = setup()
      expect(screen.getByText('現在の URL: /reset-password')).toBeInTheDocument()

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      expect(confirmPasswordReset).toHaveBeenCalledWith({ token: TOKEN, password: NEW_PASSWORD })
    })
  })

  describe('バリデーション', () => {
    it('未入力で送信すると両方にエラーが出て、API は呼ばれない', async () => {
      const { user } = setup()

      await user.click(getSubmit())

      expect(screen.getByText('新しいパスワードを入力してください')).toBeInTheDocument()
      expect(screen.getByText('確認用のパスワードを入力してください')).toBeInTheDocument()
      expect(getPassword()).toHaveAttribute('aria-invalid', 'true')
      expect(getConfirmation()).toHaveAttribute('aria-invalid', 'true')
      expect(confirmPasswordReset).not.toHaveBeenCalled()
    })

    it('7 文字ではエラーになる', async () => {
      const { user } = setup()

      await fill(user, '1234567')
      await user.click(getSubmit())

      expect(screen.getByText('新しいパスワードは8文字以上で入力してください')).toBeInTheDocument()
      expect(confirmPasswordReset).not.toHaveBeenCalled()
    })

    it('確認用が一致しないとエラーになる', async () => {
      const { user } = setup()

      await fill(user, NEW_PASSWORD, 'different1')
      await user.click(getSubmit())

      expect(screen.getByRole('alert')).toHaveTextContent('パスワードが一致しません')
      expect(getConfirmation()).toHaveAccessibleDescription('パスワードが一致しません')
      expect(confirmPasswordReset).not.toHaveBeenCalled()
    })

    it('エラーのある項目を入力し直すと、その項目のエラーだけ消える', async () => {
      const { user } = setup()

      await user.click(getSubmit())
      await user.type(getPassword(), 'x')

      expect(screen.queryByText('新しいパスワードを入力してください')).not.toBeInTheDocument()
      expect(screen.getByText('確認用のパスワードを入力してください')).toBeInTheDocument()
    })
  })

  describe('送信', () => {
    it('トークンと新しいパスワードで API を呼び、成功したらこの画面で完了を案内し、ログイン画面へ進める', async () => {
      confirmPasswordReset.mockResolvedValue(undefined)
      const { user } = setup()

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      expect(confirmPasswordReset).toHaveBeenCalledWith({ token: TOKEN, password: NEW_PASSWORD })
      expect(
        await screen.findByRole('heading', { name: 'パスワードを変更しました' }),
      ).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('新しいパスワードでログインしてください。')
      // 自動では移動しない
      expect(screen.getByText('現在の URL: /reset-password')).toBeInTheDocument()
      expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()

      await user.click(screen.getByRole('link', { name: 'ログイン画面へ' }))
      expect(screen.getByText('ログイン画面')).toBeInTheDocument()
    })

    it('ログイン中に変更した場合は、ログイン画面ではなくトップへ案内する', async () => {
      confirmPasswordReset.mockResolvedValue(undefined)
      const { user } = setup(undefined, { status: 'authenticated' })

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      expect(
        await screen.findByRole('heading', { name: 'パスワードを変更しました' }),
      ).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent(
        '次回から新しいパスワードでログインしてください。',
      )
      expect(screen.queryByRole('link', { name: 'ログイン画面へ' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('link', { name: 'トップへ' }))
      expect(screen.getByText('トップ画面')).toBeInTheDocument()
    })

    it('送信中はボタンが無効になり「変更中…」と表示され、二重送信されない', async () => {
      const pending = deferred()
      confirmPasswordReset.mockReturnValue(pending.promise)
      const { user } = setup()

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      const busy = screen.getByRole('button', { name: '変更中…' })
      expect(busy).toBeDisabled()
      expect(busy.form).toHaveAttribute('aria-busy', 'true')
      await user.type(getConfirmation(), '{Enter}')
      expect(confirmPasswordReset).toHaveBeenCalledTimes(1)

      pending.resolve()
      expect(
        await screen.findByRole('heading', { name: 'パスワードを変更しました' }),
      ).toBeInTheDocument()
    })

    it('トークンが無効なら、無効なリンクの案内に切り替える', async () => {
      confirmPasswordReset.mockRejectedValue(new AuthError('invalid_token', 'x'))
      const { user } = setup()

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_LINK_MESSAGE)
      expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: '再設定を申請し直す' })).toBeInTheDocument()
    })

    it.each([
      ['network', '通信に失敗しました。ネットワーク接続を確認してください'],
      ['server', 'パスワードの変更に失敗しました。時間をおいて再度お試しください'],
    ])('失敗（%s）したらメッセージを出し、フォームに留まる', async (kind, message) => {
      confirmPasswordReset.mockRejectedValue(new AuthError(kind, 'x'))
      const { user } = setup()

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(getSubmit()).toBeEnabled()
      expect(getPassword()).toHaveValue(NEW_PASSWORD)
    })
  })
})
