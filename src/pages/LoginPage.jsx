import { useState } from 'react'
import './LoginPage.css'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PASSWORD_MIN_LENGTH = 8

function validate({ email, password }) {
  const errors = {}

  if (!email.trim()) {
    errors.email = 'メールアドレスを入力してください'
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'メールアドレスの形式が正しくありません'
  }

  if (!password) {
    errors.password = 'パスワードを入力してください'
  } else if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください`
  }

  return errors
}

function LoginPage() {
  const [values, setValues] = useState({ email: '', password: '', remember: false })
  const [errors, setErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const handleChange = (event) => {
    const { name, type, value, checked } = event.target
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    // 入力し直したら、その項目のエラーと送信済みメッセージを消す
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }))
    }
    setSubmitted(false)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const nextErrors = validate(values)
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      setSubmitted(false)
      return
    }

    // TODO: API 連携は未実装。ここでログイン API を呼び出す予定。
    setSubmitted(true)
  }

  return (
    <main className="login">
      <form className="login__card" onSubmit={handleSubmit} noValidate>
        <h1 className="login__title">ログイン</h1>
        <p className="login__lead">アカウント情報を入力してください</p>

        <div className="login__field">
          <label htmlFor="login-email" className="login__label">
            メールアドレス
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            className="login__input"
            value={values.email}
            onChange={handleChange}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            placeholder="you@example.com"
          />
          {errors.email && (
            <p id="login-email-error" className="login__error" role="alert">
              {errors.email}
            </p>
          )}
        </div>

        <div className="login__field">
          <label htmlFor="login-password" className="login__label">
            パスワード
          </label>
          <div className="login__password">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className="login__input"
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
            <p id="login-password-error" className="login__error" role="alert">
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
          <a href="#" className="login__link">
            パスワードをお忘れですか？
          </a>
        </div>

        <button type="submit" className="login__submit">
          ログイン
        </button>

        {submitted && (
          <p className="login__notice" role="status">
            入力内容に問題はありません（API 連携は未実装です）
          </p>
        )}
      </form>
    </main>
  )
}

export default LoginPage
