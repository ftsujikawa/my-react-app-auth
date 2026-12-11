import { useEffect, useState } from 'react'
import {
  AuthError,
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
} from '../api/auth.js'
import { setUnauthorizedHandler } from '../api/client.js'
import { AuthContext } from './AuthContext.js'

const LOADING = { status: 'loading', user: null, expired: false, errorKind: null }
const UNAUTHENTICATED = { status: 'unauthenticated', user: null, expired: false, errorKind: null }
const EXPIRED = { ...UNAUTHENTICATED, expired: true }
const authenticated = (user) => ({ status: 'authenticated', user, expired: false, errorKind: null })
const failed = (error) => ({
  status: 'error',
  user: null,
  expired: false,
  // 判定できなかった理由。network 以外（server や想定外の例外）は server として扱う
  errorKind: error instanceof AuthError && error.kind === 'network' ? 'network' : 'server',
})

// ログイン中のときだけセッション切れにする（未ログイン・判定中・エラー中の 401 は無視）
const expireIfAuthenticated = (prev) => (prev.status === 'authenticated' ? EXPIRED : prev)

function AuthProvider({ children }) {
  const [state, setState] = useState(LOADING)
  // 増やすと下の effect が再実行され、/me を呼び直す
  const [attempt, setAttempt] = useState(0)

  // 起動時（と再試行時）に Cookie からログイン状態を復元する
  useEffect(() => {
    let ignore = false

    const settle = (next) => {
      if (ignore) {
        return
      }
      // /me の応答より先に login() / logout() が完了していたら、そちらを優先する
      setState((prev) => (prev.status === 'loading' ? next : prev))
    }

    fetchCurrentUser()
      .then((user) => settle(user ? authenticated(user) : UNAUTHENTICATED))
      // 通信エラー等で判定できない場合は、未ログインと区別してエラー状態にする（再試行できる）
      .catch((error) => settle(failed(error)))

    return () => {
      ignore = true
    }
  }, [attempt])

  const retry = () => {
    setState(LOADING)
    setAttempt((prev) => prev + 1)
  }

  // エラー中は、通信が回復したら自動で再試行する
  useEffect(() => {
    if (state.status !== 'error') {
      return
    }
    const handleOnline = () => {
      setState(LOADING)
      setAttempt((prev) => prev + 1)
    }
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('online', handleOnline)
    }
  }, [state.status])

  // どの API でも 401 が返ったらセッション切れとして扱う
  useEffect(() => {
    return setUnauthorizedHandler(() => setState(expireIfAuthenticated))
  }, [])

  // ログイン中は、タブが再表示されたときにセッションが生きているか確認する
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
          if (!ignore && !user) {
            setState(expireIfAuthenticated)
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
    return user
  }

  const logout = async () => {
    // 失敗したらサーバー側のセッションが残っているので、状態は変えずにエラーを投げる
    await logoutRequest()
    setState(UNAUTHENTICATED)
  }

  return <AuthContext value={{ ...state, login, logout, retry }}>{children}</AuthContext>
}

export default AuthProvider
