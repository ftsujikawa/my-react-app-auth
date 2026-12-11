import { useEffect, useState } from 'react'
import {
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
} from '../api/auth.js'
import { setUnauthorizedHandler } from '../api/client.js'
import { AuthContext } from './AuthContext.js'

const UNAUTHENTICATED = { status: 'unauthenticated', user: null, expired: false }
const EXPIRED = { status: 'unauthenticated', user: null, expired: true }

// ログイン中のときだけセッション切れにする（未ログイン・判定中の 401 は無視）
const expireIfAuthenticated = (prev) => (prev.status === 'authenticated' ? EXPIRED : prev)

function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, expired: false })

  // 起動時に Cookie からログイン状態を復元する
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
      .then((user) => settle(user ? { status: 'authenticated', user, expired: false } : UNAUTHENTICATED))
      // 通信エラー等で判定できない場合は未ログインとして扱う（ログイン画面で再試行できる）
      .catch(() => settle(UNAUTHENTICATED))

    return () => {
      ignore = true
    }
  }, [])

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
    setState({ status: 'authenticated', user, expired: false })
    return user
  }

  const logout = async () => {
    // 失敗したらサーバー側のセッションが残っているので、状態は変えずにエラーを投げる
    await logoutRequest()
    setState(UNAUTHENTICATED)
  }

  return <AuthContext value={{ ...state, login, logout }}>{children}</AuthContext>
}

export default AuthProvider
