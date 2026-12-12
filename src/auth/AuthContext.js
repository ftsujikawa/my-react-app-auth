import { createContext, useContext } from 'react'

/**
 * ログイン状態の Context。値は AuthProvider が提供する:
 *   status: 'loading' | 'authenticated' | 'unauthenticated' | 'error'
 *           error は起動時の /me が通信エラー等で失敗し、ログイン状態を判定できなかったとき
 *   user:   ログイン中のユーザー（それ以外は null）
 *   signOutReason: 自分の操作以外で未ログインになった理由。それ以外は null（再ログイン・ログアウトで null に戻る）
 *           'expired'   … セッション切れ（API の 401、タブ復帰時の再確認で /me が 401）
 *           'other_tab' … 同じブラウザの別のタブでログアウトした
 *   errorKind: status が 'error' のときの理由（'network' | 'server'）。それ以外は null
 *   nextRetryAt: status が 'error' のとき、次に自動再試行する時刻（ミリ秒）。自動再試行をやめたら null
 *   login(credentials):  ログインして状態を更新する。失敗時は ApiError を投げる
 *   logout():            ログアウトして状態を更新する。失敗時は状態を変えず ApiError を投げる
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
