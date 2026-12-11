import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AuthError } from '../api/client.js'
import { requestPasswordReset } from '../api/passwordReset.js'
import ForgotPasswordPage from './ForgotPasswordPage.jsx'

vi.mock('../api/passwordReset.js', () => ({
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
}))

const EMAIL = 'user@example.com'
const SENT_MESSAGE = `${EMAIL} 宛てに、パスワード再設定用のリンクを送信しました。メールが届かない場合は、アドレスを確認して再度お試しください。`

function setup() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/forgot-password']}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/login" element={<p>ログイン画面</p>} />
      </Routes>
    </MemoryRouter>,
  )
  return {
    user,
    email: screen.getByLabelText('メールアドレス'),
    submit: screen.getByRole('button', { name: '再設定リンクを送信' }),
  }
}

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    vi.mocked(requestPasswordReset).mockReset()
  })

  it('見出し、入力欄、送信ボタン、ログイン画面へのリンクが表示される', () => {
    const { email, submit } = setup()

    expect(screen.getByRole('heading', { name: 'パスワードの再設定' })).toBeInTheDocument()
    expect(email).toHaveAttribute('type', 'email')
    expect(submit).toBeEnabled()
    expect(screen.getByRole('link', { name: 'ログイン画面へ戻る' })).toHaveAttribute(
      'href',
      '/login',
    )
  })

  it.each([
    ['', 'メールアドレスを入力してください'],
    ['abc', 'メールアドレスの形式が正しくありません'],
  ])('"%s" で送信するとエラーが出て API は呼ばれない', async (value, message) => {
    const { user, email, submit } = setup()

    if (value) {
      await user.type(email, value)
    }
    await user.click(submit)

    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription(message)
    expect(requestPasswordReset).not.toHaveBeenCalled()
  })

  it('入力し直すとエラーが消える', async () => {
    const { user, email, submit } = setup()

    await user.click(submit)
    await user.type(email, 'u')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('前後の空白を除いたアドレスで API を呼び、送信完了の案内を出す', async () => {
    requestPasswordReset.mockResolvedValue(undefined)
    const { user, email, submit } = setup()

    await user.type(email, `  ${EMAIL} `)
    await user.click(submit)

    expect(requestPasswordReset).toHaveBeenCalledWith(EMAIL)
    expect(await screen.findByRole('heading', { name: 'メールを確認してください' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(SENT_MESSAGE)
    expect(screen.queryByLabelText('メールアドレス')).not.toBeInTheDocument()
  })

  it('送信中はボタンが無効になり「送信中…」と表示され、二重送信されない', async () => {
    const pending = deferred()
    requestPasswordReset.mockReturnValue(pending.promise)
    const { user, email, submit } = setup()

    await user.type(email, EMAIL)
    await user.click(submit)

    const busy = screen.getByRole('button', { name: '送信中…' })
    expect(busy).toBeDisabled()
    expect(busy.form).toHaveAttribute('aria-busy', 'true')
    await user.type(email, '{Enter}')
    expect(requestPasswordReset).toHaveBeenCalledTimes(1)

    pending.resolve()
    expect(await screen.findByRole('status')).toHaveTextContent(SENT_MESSAGE)
  })

  it.each([
    ['network', '通信に失敗しました。ネットワーク接続を確認してください'],
    ['server', '送信に失敗しました。時間をおいて再度お試しください'],
  ])('失敗（%s）したらメッセージを出し、フォームに留まる', async (kind, message) => {
    requestPasswordReset.mockRejectedValue(new AuthError(kind, 'x'))
    const { user, email, submit } = setup()

    await user.type(email, EMAIL)
    await user.click(submit)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: '再設定リンクを送信' })).toBeEnabled()
    expect(screen.getByLabelText('メールアドレス')).toHaveValue(EMAIL)
  })

  it('「別のアドレスで再送信する」で空のフォームに戻る', async () => {
    requestPasswordReset.mockResolvedValue(undefined)
    const { user, email, submit } = setup()
    await user.type(email, EMAIL)
    await user.click(submit)
    await screen.findByRole('status')

    await user.click(screen.getByRole('button', { name: '別のアドレスで再送信する' }))

    expect(screen.getByLabelText('メールアドレス')).toHaveValue('')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('送信完了画面からログイン画面へ戻れる', async () => {
    requestPasswordReset.mockResolvedValue(undefined)
    const { user, email, submit } = setup()
    await user.type(email, EMAIL)
    await user.click(submit)
    await screen.findByRole('status')

    await user.click(screen.getByRole('link', { name: 'ログイン画面へ戻る' }))

    expect(screen.getByText('ログイン画面')).toBeInTheDocument()
  })
})
