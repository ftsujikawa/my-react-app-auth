import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AuthError } from '../api/client.js'
import { useAuth } from '../auth/AuthContext.js'
import { confirmPasswordReset } from '../api/passwordReset.js'
import { PASSWORD_MIN_LENGTH, validatePassword } from '../lib/validation.js'
import '../styles/auth-form.css'

// ログイン中のトップ画面（GuestOnly のリダイレクト先と同じ）
const HOME_PATH = '/window-size'

const SERVER_ERROR_MESSAGES = {
  network: '通信に失敗しました。ネットワーク接続を確認してください',
  server: 'パスワードの変更に失敗しました。時間をおいて再度お試しください',
}

function toServerErrorMessage(error) {
  const kind = error instanceof AuthError ? error.kind : 'server'
  return SERVER_ERROR_MESSAGES[kind] ?? SERVER_ERROR_MESSAGES.server
}

function validate({ password, confirmation }) {
  const errors = {}
  const passwordError = validatePassword(password, { label: '新しいパスワード' })
  if (passwordError) {
    errors.password = passwordError
  }
  if (!confirmation) {
    errors.confirmation = '確認用のパスワードを入力してください'
  } else if (!passwordError && confirmation !== password) {
    errors.confirmation = 'パスワードが一致しません'
  }
  return errors
}

const INVALID_LINK_MESSAGES = {
  // URL にトークンが無い（直接開いた、またはトークンを消した後にリロードした）
  missing:
    'このページはメールのリンクから開いてください。リンクを開き直すか、再設定を申請し直してください。',
  // サーバーがトークンを受け付けなかった（無効・期限切れ・使用済み）
  invalid: 'リンクが無効か、有効期限が切れています。もう一度再設定を申請してください。',
}

function InvalidLink({ reason }) {
  return (
    <main className="auth-form">
      <div className="auth-form__card">
        <h1 className="auth-form__title auth-form__title--compact">パスワードの再設定</h1>
        <p className="auth-form__server-error" role="alert">
          {INVALID_LINK_MESSAGES[reason]}
        </p>
        <p className="auth-form__footer">
          <Link to="/forgot-password" className="auth-form__link">
            再設定を申請し直す
          </Link>
        </p>
      </div>
    </main>
  )
}

/** 変更完了の案内。ログイン中ならトップへ、そうでなければログイン画面へ案内する */
function Completed({ signedIn }) {
  return (
    <main className="auth-form">
      <div className="auth-form__card">
        <h1 className="auth-form__title auth-form__title--compact">パスワードを変更しました</h1>
        <p className="auth-form__message" role="status">
          {signedIn
            ? '次回から新しいパスワードでログインしてください。'
            : '新しいパスワードでログインしてください。'}
        </p>
        <p className="auth-form__footer">
          <Link to={signedIn ? HOME_PATH : '/login'} className="auth-form__link">
            {signedIn ? 'トップへ' : 'ログイン画面へ'}
          </Link>
        </p>
      </div>
    </main>
  )
}

/**
 * メールのリンク（/reset-password?token=...）から開く、新しいパスワードの設定画面。
 * 成功したらこの画面の中に完了の案内を出す（ログイン画面へ状態を渡さない）。
 * トークンは最初の描画で state に移し、アドレスバーと履歴に残らないよう URL から消す。
 */
function ResetPasswordPage() {
  const { status } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [token] = useState(() => searchParams.get('token') ?? '')

  const [values, setValues] = useState({ password: '', confirmation: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [tokenInvalid, setTokenInvalid] = useState(false)
  const [completed, setCompleted] = useState(false)

  // URL からトークンを消す。replace なので、トークン付きの URL は履歴にも残らない
  useEffect(() => {
    if (searchParams.has('token')) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.delete('token')
          return next
        },
        { replace: true },
      )
    }
  }, [searchParams, setSearchParams])

  if (completed) {
    return <Completed signedIn={status === 'authenticated'} />
  }
  if (!token) {
    return <InvalidLink reason="missing" />
  }
  if (tokenInvalid) {
    return <InvalidLink reason="invalid" />
  }

  const handleChange = (event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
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
      await confirmPasswordReset({ token, password: values.password })
      setCompleted(true)
    } catch (error) {
      if (error instanceof AuthError && error.kind === 'invalid_token') {
        setTokenInvalid(true)
      } else {
        setServerError(toServerErrorMessage(error))
      }
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-form">
      <form className="auth-form__card" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
        <h1 className="auth-form__title auth-form__title--compact">新しいパスワードの設定</h1>
        <p className="auth-form__lead">新しいパスワードを入力してください。</p>

        <div className="auth-form__field">
          <label htmlFor="reset-password" className="auth-form__label">
            新しいパスワード
          </label>
          <input
            id="reset-password"
            name="password"
            type="password"
            autoComplete="new-password"
            className="auth-form__input"
            value={values.password}
            onChange={handleChange}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'reset-password-error' : 'reset-password-hint'}
          />
          {errors.password ? (
            <p id="reset-password-error" className="auth-form__error" role="alert">
              {errors.password}
            </p>
          ) : (
            <p id="reset-password-hint" className="auth-form__hint">
              {PASSWORD_MIN_LENGTH}文字以上で入力してください
            </p>
          )}
        </div>

        <div className="auth-form__field">
          <label htmlFor="reset-confirmation" className="auth-form__label">
            新しいパスワード（確認）
          </label>
          <input
            id="reset-confirmation"
            name="confirmation"
            type="password"
            autoComplete="new-password"
            className="auth-form__input"
            value={values.confirmation}
            onChange={handleChange}
            aria-invalid={Boolean(errors.confirmation)}
            aria-describedby={errors.confirmation ? 'reset-confirmation-error' : undefined}
          />
          {errors.confirmation && (
            <p id="reset-confirmation-error" className="auth-form__error" role="alert">
              {errors.confirmation}
            </p>
          )}
        </div>

        {serverError && (
          <p className="auth-form__server-error" role="alert">
            {serverError}
          </p>
        )}

        <button type="submit" className="auth-form__submit" disabled={submitting}>
          {submitting ? '変更中…' : 'パスワードを変更'}
        </button>
      </form>
    </main>
  )
}

export default ResetPasswordPage
