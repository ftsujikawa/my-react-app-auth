import { Navigate, Route, Routes } from 'react-router'
import GuestOnly from './auth/GuestOnly.jsx'
import RequireAuth from './auth/RequireAuth.jsx'
import Layout from './components/Layout.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import WindowSizePage from './pages/WindowSizePage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import { PATHS } from './paths.js'

// Router 本体（BrowserRouter）と AuthProvider は main.jsx 側に置く。
// テストでは MemoryRouter と（API をモックした）AuthProvider で包む。
function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path={PATHS.root} element={<Navigate to={PATHS.login} replace />} />
        <Route element={<GuestOnly />}>
          <Route path={PATHS.login} element={<LoginPage />} />
          <Route path={PATHS.forgotPassword} element={<ForgotPasswordPage />} />
        </Route>
        {/* メールのリンクから開くので、ログイン中でも表示する */}
        <Route path={PATHS.resetPassword} element={<ResetPasswordPage />} />
        <Route element={<RequireAuth />}>
          <Route path={PATHS.home} element={<WindowSizePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App
