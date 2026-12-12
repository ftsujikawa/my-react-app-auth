import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { PATHS } from '../paths.js'
import './Header.css'

function Header() {
  const { status, user, logout } = useAuth()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  const handleLogout = async () => {
    setLoggingOut(true)
    setLogoutError('')
    try {
      await logout()
      // もう入れないページを履歴に残さないよう置き換える（「戻る」でログイン必須ページへ戻らない）
      navigate(PATHS.login, { replace: true })
    } catch {
      setLogoutError('ログアウトに失敗しました。もう一度お試しください')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <header className="header">
      <nav className="header__nav" aria-label="メインナビゲーション">
        <Link to={PATHS.root} className="header__brand">
          my-react-app-auth
        </Link>

        {/* 判定中は何も出さない（ログイン/ログアウト表示のちらつき防止） */}
        {status === 'unauthenticated' && (
          <ul className="header__links">
            <li>
              <NavLink to={PATHS.login} className="header__link">
                ログイン
              </NavLink>
            </li>
          </ul>
        )}

        {status === 'authenticated' && (
          <div className="header__menu">
            <ul className="header__links">
              <li>
                <NavLink to={PATHS.home} className="header__link">
                  ウィンドウサイズ
                </NavLink>
              </li>
            </ul>
            <span className="header__user" title={user.email}>
              {user.email}
            </span>
            <button
              type="button"
              className="header__logout"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'ログアウト中…' : 'ログアウト'}
            </button>
          </div>
        )}
      </nav>

      {logoutError && (
        <p className="header__error" role="alert">
          {logoutError}
        </p>
      )}
    </header>
  )
}

export default Header
