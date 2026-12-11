import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { AuthContext } from '../auth/AuthContext.js'
import Header from './Header.jsx'

const USER = { id: 1, email: 'user@example.com' }

function CurrentPath() {
  return <p>現在のパス: {useLocation().pathname}</p>
}

// Header 単体のテストなので AuthProvider は使わず、Context の値を直接渡す
function renderAt(path, auth) {
  const value = { user: null, login: vi.fn(), logout: vi.fn(), ...auth }
  render(
    <AuthContext value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Header />
        <Routes>
          <Route path="*" element={<CurrentPath />} />
        </Routes>
      </MemoryRouter>
    </AuthContext>,
  )
  const nav = within(screen.getByRole('navigation', { name: 'メインナビゲーション' }))
  return { nav, logout: value.logout, user: userEvent.setup() }
}

const authenticated = { status: 'authenticated', user: USER }
const unauthenticated = { status: 'unauthenticated' }

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('Header', () => {
  it('アプリ名は / へのリンク', () => {
    const { nav } = renderAt('/login', unauthenticated)

    expect(nav.getByRole('link', { name: 'my-react-app' })).toHaveAttribute('href', '/')
  })

  describe('ログイン状態による出し分け', () => {
    it.each(['loading', 'error'])(
      '%s のときはアプリ名以外のリンクもログアウトボタンも出さない',
      (status) => {
        const { nav } = renderAt('/login', { status })

        expect(nav.getAllByRole('link')).toHaveLength(1)
        expect(screen.queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
      },
    )

    it('未ログインなら「ログイン」リンクだけを出す', () => {
      const { nav } = renderAt('/login', unauthenticated)

      expect(nav.getByRole('link', { name: 'ログイン' })).toHaveAttribute('href', '/login')
      expect(nav.queryByRole('link', { name: 'ウィンドウサイズ' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
    })

    it('ログイン中なら「ウィンドウサイズ」リンク、メールアドレス、ログアウトボタンを出す', () => {
      const { nav } = renderAt('/window-size', authenticated)

      expect(nav.getByRole('link', { name: 'ウィンドウサイズ' })).toHaveAttribute(
        'href',
        '/window-size',
      )
      expect(nav.getByText(USER.email)).toBeInTheDocument()
      expect(nav.getByRole('button', { name: 'ログアウト' })).toBeEnabled()
      expect(nav.queryByRole('link', { name: 'ログイン' })).not.toBeInTheDocument()
    })
  })

  describe('現在のページ表示', () => {
    it.each([
      ['/login', unauthenticated, 'ログイン'],
      ['/window-size', authenticated, 'ウィンドウサイズ'],
    ])('%s では対応するナビ項目が現在のページになる', (path, auth, name) => {
      const { nav } = renderAt(path, auth)

      expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
      expect(nav.getByRole('link', { name: 'my-react-app' })).not.toHaveAttribute('aria-current')
    })

    it('どのナビ項目にも該当しないページでは aria-current が付かない', () => {
      const { nav } = renderAt('/no-such-page', authenticated)

      for (const link of nav.getAllByRole('link')) {
        expect(link).not.toHaveAttribute('aria-current')
      }
    })
  })

  describe('ログアウト', () => {
    it('ボタンで logout() を呼び、成功したら /login へ移動する', async () => {
      const { nav, logout, user } = renderAt('/window-size', authenticated)
      logout.mockResolvedValue(undefined)

      await user.click(nav.getByRole('button', { name: 'ログアウト' }))

      expect(logout).toHaveBeenCalledTimes(1)
      expect(await screen.findByText('現在のパス: /login')).toBeInTheDocument()
    })

    it('処理中はボタンが無効になり「ログアウト中…」と表示される', async () => {
      const { nav, logout, user } = renderAt('/window-size', authenticated)
      const pending = deferred()
      logout.mockReturnValue(pending.promise)

      await user.click(nav.getByRole('button', { name: 'ログアウト' }))

      expect(nav.getByRole('button', { name: 'ログアウト中…' })).toBeDisabled()

      pending.resolve()
      expect(await screen.findByText('現在のパス: /login')).toBeInTheDocument()
    })

    it('失敗したらエラーを出し、ページは移動しない', async () => {
      const { nav, logout, user } = renderAt('/window-size', authenticated)
      logout.mockRejectedValue(new Error('failed'))

      await user.click(nav.getByRole('button', { name: 'ログアウト' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'ログアウトに失敗しました。もう一度お試しください',
      )
      expect(screen.getByText('現在のパス: /window-size')).toBeInTheDocument()
      expect(nav.getByRole('button', { name: 'ログアウト' })).toBeEnabled()
    })
  })
})
