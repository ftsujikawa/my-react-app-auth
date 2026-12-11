import { createContext, useContext } from 'react'

/**
 * ログイン状態の Context。値は AuthProvider が提供する:
 *   status: 'loading' | 'authenticated' | 'unauthenticated' | 'error'
 *           error は起動時の /me が通信エラー等で失敗し、ログイン状態を判定できなかったとき
 *   user:   ログイン中のユーザー（それ以外は null）
 *   expired: セッション切れで未ログインになったら true（再ログイン・ログアウトで false に戻る）
 *   errorKind: status が 'error' のときの理由（'network' | 'server'）。それ以外は null
 *   login(credentials):  ログインして状態を更新する。失敗時は AuthError を投げる
 *   logout():            ログアウトして状態を更新する。失敗時は状態を変えず AuthError を投げる
 *   retry():             /me を呼び直してログイン状態を判定し直す（status は loading になる）
 *
 * コンポーネント以外の export を .jsx に置くと react-refresh のルールに反するため、別ファイルにしている。
 */
export const AuthContext = createContext(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth must be used within <AuthProvider>')
  }
  return value
}
