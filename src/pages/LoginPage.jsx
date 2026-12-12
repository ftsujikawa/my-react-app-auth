import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { useForm } from '../hooks/useForm.js'
import { validateEmail, validatePassword } from '../lib/validation.js'
import { PATHS } from '../paths.js'
import '../styles/auth-form.css'
import './LoginPage.css'

const SERVER_ERROR_MESSAGES = {
  invalid_credentials: 'メールアドレスまたはパスワードが正しくありません',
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

// 自分の操作以外で未ログインになったときの案内
const SIGN_OUT_NOTICES = {
  expired: 'セッションの有効期限が切れました。もう一度ログインしてください',
  other_tab: '別のタブでログアウトしました。続けるにはもう一度ログインしてください',
}

// GuestOnly ルートの下で使う。ログインに成功すると認証状態が変わり、GuestOnly が画面遷移させる。
function LoginPage() {
  const { login, signOutReason } = useAuth()
  const signOutNotice = SIGN_OUT_NOTICES[signOutReason]
  const [showPassword, setShowPassword] = useState(false)
  const { values, errors, serverError, submitting, handleChange, handleSubmit } = useForm({
    initialValues: { email: '', password: '', remember: false },
    validate,
    errorMessages: SERVER_ERROR_MESSAGES,
    // 成功すると認証状態が変わり、GuestOnly が画面を切り替える
    onSubmit: ({ email, password, remember }) => login({ email: email.trim(), password, remember }),
  })

  return (
    <main className="auth-form">
      <form className="auth-form__card" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
        <h1 className="auth-form__title">ログイン</h1>
        <p className="auth-form__lead">アカウント情報を入力してください</p>

        {signOutNotice && (
          <p className="auth-form__notice" role="status">
            {signOutNotice}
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
          <Link to={PATHS.forgotPassword} className="auth-form__link">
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
