import { Navigate, Outlet, useLocation } from 'react-router'
import LoadingScreen from '../components/LoadingScreen.jsx'
import SessionErrorScreen from '../components/SessionErrorScreen.jsx'
import { PATHS } from '../paths.js'
import { useAuth } from './AuthContext.js'

/** ログイン必須ルート。未ログインなら /login へ送り、ログイン後に元のページへ戻れるよう from を渡す */
function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <LoadingScreen />
  }
  if (status === 'error') {
    return <SessionErrorScreen />
  }
  if (status === 'unauthenticated') {
    return <Navigate to={PATHS.login} replace state={{ from: location }} />
  }
  return <Outlet />
}

export default RequireAuth
