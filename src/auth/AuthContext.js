import { createContext, useContext } from 'react'

/**
 * ログイン状態の Context。値は AuthProvider が提供する:
 *   status: 'loading' | 'authenticated' | 'unauthenticated'
 *   user:   ログイン中のユーザー（それ以外は null）
 *   expired: セッション切れで未ログインになったら true（再ログイン・ログアウトで false に戻る）
 *   login(credentials):  ログインして状態を更新する。失敗時は AuthError を投げる
 *   logout():            ログアウトして状態を更新する。失敗時は状態を変えず AuthError を投げる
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
