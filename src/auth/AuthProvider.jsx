import { useEffect, useState } from 'react'
import {
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
} from '../api/auth.js'
import { AuthContext } from './AuthContext.js'

const UNAUTHENTICATED = { status: 'unauthenticated', user: null }

function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null })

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
      .then((user) => settle(user ? { status: 'authenticated', user } : UNAUTHENTICATED))
      // 通信エラー等で判定できない場合は未ログインとして扱う（ログイン画面で再試行できる）
      .catch(() => settle(UNAUTHENTICATED))

    return () => {
      ignore = true
    }
  }, [])

  const login = async (credentials) => {
    const user = await loginRequest(credentials)
    setState({ status: 'authenticated', user })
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
