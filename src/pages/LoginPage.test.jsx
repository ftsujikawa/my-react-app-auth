import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LoginPage from './LoginPage.jsx'

function setup() {
  const user = userEvent.setup()
  render(<LoginPage />)
  return {
    user,
    email: screen.getByLabelText('メールアドレス'),
    password: screen.getByLabelText('パスワード'),
    submit: screen.getByRole('button', { name: 'ログイン' }),
  }
}

describe('LoginPage', () => {
  describe('表示', () => {
    it('見出しと入力項目、ボタン、リンクが表示される', () => {
      const { email, password, submit } = setup()

      expect(screen.getByRole('heading', { name: 'ログイン' })).toBeInTheDocument()
      expect(email).toHaveAttribute('type', 'email')
      expect(password).toHaveAttribute('type', 'password')
      expect(screen.getByRole('checkbox', { name: 'ログイン状態を保持する' })).not.toBeChecked()
      expect(screen.getByRole('link', { name: 'パスワードをお忘れですか？' })).toBeInTheDocument()
      expect(submit).toBeInTheDocument()
    })

    it('初期状態ではエラーも完了メッセージも出ていない', () => {
      setup()

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('バリデーション', () => {
    it('未入力で送信すると両方の必須エラーが出る', async () => {
      const { user, email, password, submit } = setup()

      await user.click(submit)

      expect(screen.getByText('メールアドレスを入力してください')).toBeInTheDocument()
      expect(screen.getByText('パスワードを入力してください')).toBeInTheDocument()
      expect(email).toHaveAttribute('aria-invalid', 'true')
      expect(password).toHaveAttribute('aria-invalid', 'true')
      expect(email).toHaveAccessibleDescription('メールアドレスを入力してください')
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('空白だけのメールアドレスは未入力として扱う', async () => {
      const { user, email, submit } = setup()

      await user.type(email, '   ')
      await user.click(submit)

      expect(screen.getByText('メールアドレスを入力してください')).toBeInTheDocument()
    })

    it.each(['abc', 'abc@', 'abc@example', 'a b@example.com'])(
      'メールアドレス "%s" は形式エラーになる',
      async (value) => {
        const { user, email, submit } = setup()

        await user.type(email, value)
        await user.click(submit)

        expect(screen.getByText('メールアドレスの形式が正しくありません')).toBeInTheDocument()
      },
    )

    it('パスワードが7文字だとエラー、8文字だと通る', async () => {
      const { user, email, password, submit } = setup()
      await user.type(email, 'user@example.com')

      await user.type(password, '1234567')
      await user.click(submit)
      expect(screen.getByText('パスワードは8文字以上で入力してください')).toBeInTheDocument()

      await user.type(password, '8')
      await user.click(submit)
      expect(screen.queryByText('パスワードは8文字以上で入力してください')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toBeInTheDocument()
    })

    it('エラーのある項目を入力し直すと、その項目のエラーだけ消える', async () => {
      const { user, email, password, submit } = setup()

      await user.click(submit)
      await user.type(email, 'u')

      expect(screen.queryByText('メールアドレスを入力してください')).not.toBeInTheDocument()
      expect(email).toHaveAttribute('aria-invalid', 'false')
      expect(screen.getByText('パスワードを入力してください')).toBeInTheDocument()
      expect(password).toHaveAttribute('aria-invalid', 'true')
    })
  })

  describe('送信', () => {
    it('正しい入力で送信すると完了メッセージが出る', async () => {
      const { user, email, password, submit } = setup()

      await user.type(email, 'user@example.com')
      await user.type(password, 'password123')
      await user.click(submit)

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('API 連携は未実装です')
    })

    it('Enter キーでも送信できる', async () => {
      const { user, email, password } = setup()

      await user.type(email, 'user@example.com')
      await user.type(password, 'password123{Enter}')

      expect(screen.getByRole('status')).toBeInTheDocument()
    })

    it('送信後に入力を変更すると完了メッセージが消える', async () => {
      const { user, email, password, submit } = setup()

      await user.type(email, 'user@example.com')
      await user.type(password, 'password123')
      await user.click(submit)
      await user.type(password, 'x')

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('操作', () => {
    it('表示ボタンでパスワードの表示・非表示を切り替えられる', async () => {
      const { user, password } = setup()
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
      const { user } = setup()

      await user.click(screen.getByRole('button', { name: '表示' }))

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('ログイン状態を保持するのチェックを切り替えられる', async () => {
      const { user } = setup()
      const remember = screen.getByRole('checkbox', { name: 'ログイン状態を保持する' })

      await user.click(remember)
      expect(remember).toBeChecked()

      await user.click(remember)
      expect(remember).not.toBeChecked()
    })
  })
})
