import { Navigate, Outlet, useLocation } from 'react-router'
import LoadingScreen from '../components/LoadingScreen.jsx'
import SessionErrorScreen from '../components/SessionErrorScreen.jsx'
import { useAuth } from './AuthContext.js'

const DEFAULT_REDIRECT = '/window-size'

/**
 * 未ログイン専用ルート（ログイン画面など）。
 * ログイン中なら、RequireAuth から渡された元のページ（なければ /window-size）へ送る。
 * ログイン成功後の画面遷移もこのリダイレクトで行う（LoginPage 自身は遷移しない）。
 */
function GuestOnly() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <LoadingScreen />
  }
  // 判定できないまま未ログイン扱いにすると、ログイン中の人までログイン画面に出てしまうため
  if (status === 'error') {
    return <SessionErrorScreen />
  }
  if (status === 'authenticated') {
    return <Navigate to={location.state?.from ?? DEFAULT_REDIRECT} replace />
  }
  return <Outlet />
}

export default GuestOnly
