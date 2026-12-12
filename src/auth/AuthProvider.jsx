import { useEffect, useRef, useState } from 'react'
import {
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
} from '../api/auth.js'
import {
  ApiError,
  getSessionGeneration,
  setUnauthorizedHandler,
  startNewSessionGeneration,
} from '../api/client.js'
import { AuthContext } from './AuthContext.js'
import { AUTH_CHANNEL_NAME } from './authChannel.js'
import { AUTO_RETRY_DELAYS_MS } from './autoRetry.js'

// signOutReason: 未ログインになった理由（'expired' | 'other_tab'）。それ以外は null
// autoRetries: 判定エラーが続いている間に自動再試行した回数（判定に成功したら 0 に戻る）
// nextRetryAt: 次の自動再試行の時刻（ミリ秒）。自動再試行しない・やめたときは null
const BASE = {
  user: null,
  signOutReason: null,
  errorKind: null,
  autoRetries: 0,
  nextRetryAt: null,
}
const loading = (autoRetries = 0) => ({ ...BASE, status: 'loading', autoRetries })
const UNAUTHENTICATED = { ...BASE, status: 'unauthenticated' }
const EXPIRED = { ...UNAUTHENTICATED, signOutReason: 'expired' }
const SIGNED_OUT_IN_OTHER_TAB = { ...UNAUTHENTICATED, signOutReason: 'other_tab' }
const authenticated = (user) => ({ ...BASE, status: 'authenticated', user })
const failed = (error, autoRetries, now) => {
  const delay = AUTO_RETRY_DELAYS_MS[autoRetries]
  return {
    ...BASE,
    status: 'error',
    // 判定できなかった理由。network 以外（server や想定外の例外）は server として扱う
    errorKind: error instanceof ApiError && error.kind === 'network' ? 'network' : 'server',
    autoRetries,
    nextRetryAt: delay === undefined ? null : now + delay,
  }
}

// ログイン中のときだけセッション切れにする（未ログイン・判定中・エラー中の 401 は無視）
const expireIfAuthenticated = (prev) => (prev.status === 'authenticated' ? EXPIRED : prev)

/**
 * サーバーに問い合わせた現在のユーザーを状態に反映する（タブ復帰時・他タブでのログイン時）。
 * ユーザーが返れば（別のユーザーでも）そのユーザーでログイン中にし、null ならログイン中のときだけ期限切れにする。
 */
const applyServerUser = (user) => (prev) => {
  if (!user) {
    return expireIfAuthenticated(prev)
  }
  if (prev.status === 'authenticated' && prev.user?.id === user.id) {
    return prev
  }
  return authenticated(user)
}

/**
 * /me による判定を最初からやり直す（自動再試行の回数も数え直す）。
 * 「再試行」ボタン（retry）と online イベントで共通に使う。setAttempt を増やすと /me の effect が再実行される。
 */
function restartSessionCheck(setState, setAttempt) {
  setState(loading())
  setAttempt((prev) => prev + 1)
}

function AuthProvider({ children }) {
  const [state, setState] = useState(() => loading())
  // 増やすと下の effect が再実行され、/me を呼び直す
  const [attempt, setAttempt] = useState(0)
  // 他タブへ知らせるためのチャンネル。送信にも受信と同じオブジェクトを使う（自分の送信は自分に届かない）
  const channelRef = useRef(null)

  // 起動時（と再試行時）に Cookie からログイン状態を復元する
  useEffect(() => {
    let ignore = false

    // /me の応答より先に login() / logout() が完了していたら、そちらを優先する（loading のときだけ反映）
    const settle = (toNext) => {
      if (!ignore) {
        setState((prev) => (prev.status === 'loading' ? toNext(prev) : prev))
      }
    }

    fetchCurrentUser()
      .then((user) => settle(() => (user ? authenticated(user) : UNAUTHENTICATED)))
      // 通信エラー等で判定できない場合は、未ログインと区別してエラー状態にする（再試行できる）
      .catch((error) => {
        const now = Date.now()
        settle((prev) => failed(error, prev.autoRetries, now))
      })

    return () => {
      ignore = true
    }
  }, [attempt])

  // 手動の再試行（「再試行」ボタン）
  const retry = () => restartSessionCheck(setState, setAttempt)

  // エラー中は、待ち時間を延ばしながら自動で再試行する（回数を使い切ったら nextRetryAt が null になり止まる）
  useEffect(() => {
    if (state.status !== 'error' || state.nextRetryAt === null) {
      return
    }
    const timer = setTimeout(() => {
      setState((prev) => (prev.status === 'error' ? loading(prev.autoRetries + 1) : prev))
      setAttempt((prev) => prev + 1)
    }, state.nextRetryAt - Date.now())
    return () => {
      clearTimeout(timer)
    }
  }, [state.status, state.nextRetryAt])

  // エラー中は、通信が回復したらすぐに再試行する
  useEffect(() => {
    if (state.status !== 'error') {
      return
    }
    const handleOnline = () => restartSessionCheck(setState, setAttempt)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('online', handleOnline)
    }
  }, [state.status])

  // どの API でも 401 が返ったらセッション切れとして扱う
  useEffect(() => {
    return setUnauthorizedHandler(() => setState(expireIfAuthenticated))
  }, [])

  // 他のタブでのログイン・ログアウトを受け取る
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') {
      return
    }
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME)
    channelRef.current = channel

    channel.onmessage = (event) => {
      const type = event.data?.type
      if (type === 'logout') {
        // Cookie は他タブのログアウトで消えている。セッションが入れ替わったものとして扱う
        startNewSessionGeneration()
        setState((prev) => (prev.status === 'authenticated' ? SIGNED_OUT_IN_OTHER_TAB : prev))
      } else if (type === 'login') {
        // 他タブで（別のユーザーかもしれない）ログインがあった。新しいセッションのユーザーを問い合わせる
        startNewSessionGeneration()
        const generation = getSessionGeneration()
        fetchCurrentUser()
          .then((user) => {
            // 問い合わせ中にさらにセッションが入れ替わっていたら、古い応答は使わない
            if (generation === getSessionGeneration()) {
              setState(applyServerUser(user))
            }
          })
          // 判定できなければ状態は変えない（次のタブ復帰時や API 呼び出しで改めて分かる）
          .catch(() => {})
      }
    }

    return () => {
      channel.close()
      channelRef.current = null
    }
  }, [])

  // ログイン中は、タブが再表示されたときにセッションが生きているか・同じユーザーかを確認する
  useEffect(() => {
    if (state.status !== 'authenticated') {
      return
    }

    let ignore = false
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        return
      }
      fetchCurrentUser()
        .then((user) => {
          if (!ignore) {
            setState(applyServerUser(user))
          }
        })
        // 通信エラー等ではセッション切れと断定できないので、状態は変えない
        .catch(() => {})
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      ignore = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [state.status])

  const login = async (credentials) => {
    const user = await loginRequest(credentials)
    setState(authenticated(user))
    channelRef.current?.postMessage({ type: 'login' })
    return user
  }

  const logout = async () => {
    // 失敗したらサーバー側のセッションが残っているので、状態は変えずにエラーを投げる
    await logoutRequest()
    setState(UNAUTHENTICATED)
    channelRef.current?.postMessage({ type: 'logout' })
  }

  // 公開する値だけを渡す（autoRetries は自動再試行の内部状態なので出さない）
  const value = {
    status: state.status,
    user: state.user,
    signOutReason: state.signOutReason,
    errorKind: state.errorKind,
    nextRetryAt: state.nextRetryAt,
    login,
    logout,
    retry,
  }
  return <AuthContext value={value}>{children}</AuthContext>
}

export default AuthProvider
