import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { AuthError } from '../api/auth.js'
import { useAuth } from '../auth/AuthContext.js'
import { validateEmail, validatePassword } from '../lib/validation.js'
import '../styles/auth-form.css'
import './LoginPage.css'

const SERVER_ERROR_MESSAGES = {
  invalid_credentials: 'メールアドレスまたはパスワードが正しくありません',
  network: '通信に失敗しました。ネットワーク接続を確認してください',
  server: 'ログインに失敗しました。時間をおいて再度お試しください',
}

function validate({ email, password }) {
  const errors = {}
  const emailError = validateEmail(email)
  const passwordError = validatePassword(password)
  if (emailError) {
    errors.email = emailError
  }
  if (passwordError) {
    errors.password = passwordError
  }
  return errors
}

function toServerErrorMessage(error) {
  const kind = error instanceof AuthError ? error.kind : 'server'
  return SERVER_ERROR_MESSAGES[kind] ?? SERVER_ERROR_MESSAGES.server
}

// GuestOnly ルートの下で使う。ログインに成功すると認証状態が変わり、GuestOnly が画面遷移させる。
function LoginPage() {
  const { login, expired } = useAuth()
  // パスワード再設定画面から遷移してきた場合に true
  const passwordReset = useLocation().state?.passwordReset === true
  const [values, setValues] = useState({ email: '', password: '', remember: false })
  const [errors, setErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState('')

  const handleChange = (event) => {
    const { name, type, value, checked } = event.target
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    // 入力し直したら、その項目のエラーとサーバーエラーを消す
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }))
    }
    setServerError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) {
      return
    }

    const nextErrors = validate(values)
    setErrors(nextErrors)
    setServerError('')
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      await login({
        email: values.email.trim(),
        password: values.password,
        remember: values.remember,
      })
      // 成功時はこのコンポーネントがアンマウントされるので、submitting は戻さない
    } catch (error) {
      setServerError(toServerErrorMessage(error))
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-form">
      <form className="auth-form__card" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
        <h1 className="auth-form__title">ログイン</h1>
        <p className="auth-form__lead">アカウント情報を入力してください</p>

        {expired && (
          <p className="auth-form__notice" role="status">
            セッションの有効期限が切れました。もう一度ログインしてください
          </p>
        )}
        {passwordReset && (
          <p className="auth-form__notice" role="status">
            パスワードを変更しました。新しいパスワードでログインしてください
          </p>
        )}

        <div className="auth-form__field">
          <label htmlFor="login-email" className="auth-form__label">
            メールアドレス
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            className="auth-form__input"
            value={values.email}
            onChange={handleChange}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            placeholder="you@example.com"
          />
          {errors.email && (
            <p id="login-email-error" className="auth-form__error" role="alert">
              {errors.email}
            </p>
          )}
        </div>

        <div className="auth-form__field">
          <label htmlFor="login-password" className="auth-form__label">
            パスワード
          </label>
          <div className="login__password">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className="auth-form__input"
              value={values.password}
              onChange={handleChange}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
            />
            <button
              type="button"
              className="login__toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-pressed={showPassword}
              aria-controls="login-password"
            >
              {showPassword ? '隠す' : '表示'}
            </button>
          </div>
          {errors.password && (
            <p id="login-password-error" className="auth-form__error" role="alert">
              {errors.password}
            </p>
          )}
        </div>

        <div className="login__options">
          <label className="login__remember">
            <input
              type="checkbox"
              name="remember"
              checked={values.remember}
              onChange={handleChange}
            />
            ログイン状態を保持する
          </label>
          <Link to="/forgot-password" className="auth-form__link">
            パスワードをお忘れですか？
          </Link>
        </div>

        {serverError && (
          <p className="auth-form__server-error" role="alert">
            {serverError}
          </p>
        )}

        <button type="submit" className="auth-form__submit" disabled={submitting}>
          {submitting ? 'ログイン中…' : 'ログイン'}
        </button>
      </form>
    </main>
  )
}

export default LoginPage
