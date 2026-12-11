import { useState } from 'react'
import { Link } from 'react-router'
import { AuthError } from '../api/client.js'
import { requestPasswordReset } from '../api/passwordReset.js'
import { validateEmail } from '../lib/validation.js'
import './PasswordReset.css'

const SERVER_ERROR_MESSAGES = {
  network: '通信に失敗しました。ネットワーク接続を確認してください',
  server: '送信に失敗しました。時間をおいて再度お試しください',
}

function toServerErrorMessage(error) {
  const kind = error instanceof AuthError ? error.kind : 'server'
  return SERVER_ERROR_MESSAGES[kind] ?? SERVER_ERROR_MESSAGES.server
}

/** パスワード再設定の申請画面。メールアドレス宛てに再設定用リンクを送る */
function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // 送信に成功したアドレス。セットされている間は完了画面を出す
  const [sentTo, setSentTo] = useState('')

  const handleChange = (event) => {
    setEmail(event.target.value)
    setEmailError('')
    setServerError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) {
      return
    }

    const error = validateEmail(email)
    setEmailError(error ?? '')
    setServerError('')
    if (error) {
      return
    }

    const trimmed = email.trim()
    setSubmitting(true)
    try {
      await requestPasswordReset(trimmed)
      setSentTo(trimmed)
    } catch (requestError) {
      setServerError(toServerErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  const handleRetry = () => {
    setSentTo('')
    setEmail('')
  }

  if (sentTo) {
    return (
      <main className="reset">
        <div className="reset__card">
          <h1 className="reset__title">メールを確認してください</h1>
          {/* アカウントの有無を明かさないため、登録の有無にかかわらず同じ文言にする */}
          <p className="reset__message" role="status">
            {sentTo} 宛てに、パスワード再設定用のリンクを送信しました。メールが届かない場合は、アドレスを確認して再度お試しください。
          </p>
          <button type="button" className="reset__secondary" onClick={handleRetry}>
            別のアドレスで再送信する
          </button>
          <p className="reset__footer">
            <Link to="/login" className="reset__link">
              ログイン画面へ戻る
            </Link>
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="reset">
      <form className="reset__card" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
        <h1 className="reset__title">パスワードの再設定</h1>
        <p className="reset__lead">
          登録したメールアドレスを入力してください。再設定用のリンクを送信します。
        </p>

        <div className="reset__field">
          <label htmlFor="forgot-email" className="reset__label">
            メールアドレス
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            className="reset__input"
            value={email}
            onChange={handleChange}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? 'forgot-email-error' : undefined}
            placeholder="you@example.com"
          />
          {emailError && (
            <p id="forgot-email-error" className="reset__error" role="alert">
              {emailError}
            </p>
          )}
        </div>

        {serverError && (
          <p className="reset__server-error" role="alert">
            {serverError}
          </p>
        )}

        <button type="submit" className="reset__submit" disabled={submitting}>
          {submitting ? '送信中…' : '再設定リンクを送信'}
        </button>

        <p className="reset__footer">
          <Link to="/login" className="reset__link">
            ログイン画面へ戻る
          </Link>
        </p>
      </form>
    </main>
  )
}

export default ForgotPasswordPage
