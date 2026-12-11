import { Outlet } from 'react-router'
import Header from './Header.jsx'
import './Layout.css'

// 各ページが <main> を持つため、ここでは <main> を使わない
function Layout() {
  return (
    <div className="layout">
      <Header />
      <div className="layout__content">
        <Outlet />
      </div>
    </div>
  )
}

export default Layout
