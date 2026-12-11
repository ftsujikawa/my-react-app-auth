import { Link, NavLink } from 'react-router'
import './Header.css'

function Header() {
  return (
    <header className="header">
      <nav className="header__nav" aria-label="メインナビゲーション">
        <Link to="/" className="header__brand">
          my-react-app
        </Link>
        <ul className="header__links">
          <li>
            <NavLink to="/login" className="header__link">
              ログイン
            </NavLink>
          </li>
          <li>
            <NavLink to="/window-size" className="header__link">
              ウィンドウサイズ
            </NavLink>
          </li>
        </ul>
      </nav>
    </header>
  )
}

export default Header
