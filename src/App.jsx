import { Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout.jsx'
import LoginPage from './pages/LoginPage.jsx'
import WindowSizePage from './pages/WindowSizePage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'

// Router 本体（BrowserRouter）は main.jsx 側に置く。テストでは MemoryRouter に差し替える。
function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/window-size" element={<WindowSizePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App
