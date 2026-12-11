import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import './SessionErrorScreen.css'

const MESSAGES = {
  network: 'ログイン状態を確認できませんでした。ネットワーク接続を確認して、もう一度お試しください',
  server: 'ログイン状態を確認できませんでした。時間をおいて、もう一度お試しください',
}

/** 起動時の /me が失敗し、ログイン状態を判定できなかったときの画面（RequireAuth / GuestOnly が使う） */
function SessionErrorScreen() {
  const { errorKind, retry, nextRetryAt } = useAuth()
  const autoRetrying = nextRetryAt != null

  // カウントダウン表示用の現在時刻。自動再試行を待っている間だけ 1 秒ごとに更新する
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!autoRetrying) {
      return
    }
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearInterval(timer)
    }
  }, [autoRetrying])

  const secondsLeft = autoRetrying ? Math.max(0, Math.ceil((nextRetryAt - now) / 1000)) : 0

  return (
    <main className="session-error">
      <p className="session-error__message" role="alert">
        {MESSAGES[errorKind] ?? MESSAGES.server}
      </p>
      {/* 毎秒変わるので alert（ライブリージョン）の外に置き、読み上げを繰り返さない */}
      <p className="session-error__status">
        {autoRetrying
          ? `${secondsLeft}秒後に自動で再試行します`
          : '自動での再試行を停止しました'}
      </p>
      <button type="button" className="session-error__retry" onClick={retry}>
        再試行
      </button>
    </main>
  )
}

export default SessionErrorScreen
