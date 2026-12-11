import { useAuth } from '../auth/AuthContext.js'
import './SessionErrorScreen.css'

const MESSAGES = {
  network: 'ログイン状態を確認できませんでした。ネットワーク接続を確認して、もう一度お試しください',
  server: 'ログイン状態を確認できませんでした。時間をおいて、もう一度お試しください',
}

/** 起動時の /me が失敗し、ログイン状態を判定できなかったときの画面（RequireAuth / GuestOnly が使う） */
function SessionErrorScreen() {
  const { errorKind, retry } = useAuth()

  return (
    <main className="session-error">
      <p className="session-error__message" role="alert">
        {MESSAGES[errorKind] ?? MESSAGES.server}
      </p>
      <button type="button" className="session-error__retry" onClick={retry}>
        再試行
      </button>
    </main>
  )
}

export default SessionErrorScreen
