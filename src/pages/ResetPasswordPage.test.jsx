import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { AuthError } from '../api/client.js'
import { confirmPasswordReset } from '../api/passwordReset.js'
import ResetPasswordPage from './ResetPasswordPage.jsx'

vi.mock('../api/passwordReset.js', () => ({
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
}))

const TOKEN = 'reset-token-123'
const NEW_PASSWORD = 'newpassword'
const INVALID_LINK_MESSAGE =
  'リンクが無効か、有効期限が切れています。もう一度再設定を申請してください。'

function LoginStub() {
  const { state } = useLocation()
  return <p>ログイン画面（passwordReset: {String(state?.passwordReset)}）</p>
}

function setup(path = `/reset-password?token=${TOKEN}`) {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/login" element={<LoginStub />} />
        <Route path="/forgot-password" element={<p>再設定申請画面</p>} />
      </Routes>
    </MemoryRouter>,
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
      'トークンが無い URL（%s）では無効なリンクの案内を出す',
      async (path) => {
        const { user } = setup(path)

        expect(screen.getByRole('alert')).toHaveTextContent(INVALID_LINK_MESSAGE)
        expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()

        await user.click(screen.getByRole('link', { name: '再設定を申請し直す' }))
        expect(screen.getByText('再設定申請画面')).toBeInTheDocument()
      },
    )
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
    it('トークンと新しいパスワードで API を呼び、成功したら変更完了の印を付けて /login へ移動する', async () => {
      confirmPasswordReset.mockResolvedValue(undefined)
      const { user } = setup()

      await fill(user, NEW_PASSWORD)
      await user.click(getSubmit())

      expect(confirmPasswordReset).toHaveBeenCalledWith({ token: TOKEN, password: NEW_PASSWORD })
      expect(await screen.findByText('ログイン画面（passwordReset: true）')).toBeInTheDocument()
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
      expect(await screen.findByText('ログイン画面（passwordReset: true）')).toBeInTheDocument()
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
