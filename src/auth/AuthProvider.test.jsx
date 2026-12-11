import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthError, fetchCurrentUser, login, logout } from '../api/auth.js'
import { useAuth } from './AuthContext.js'
import AuthProvider from './AuthProvider.jsx'

vi.mock('../api/auth.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, fetchCurrentUser: vi.fn(), login: vi.fn(), logout: vi.fn() }
})

const USER = { id: 1, email: 'user@example.com' }
const CREDENTIALS = { email: USER.email, password: 'password123', remember: false }

function Consumer() {
  const auth = useAuth()
  const [error, setError] = useState('')
  return (
    <div>
      <p>状態: {auth.status}</p>
      <p>ユーザー: {auth.user?.email ?? 'なし'}</p>
      <button type="button" onClick={() => auth.login(CREDENTIALS).catch((e) => setError(e.kind))}>
        login
      </button>
      <button type="button" onClick={() => auth.logout().catch((e) => setError(e.kind))}>
        logout
      </button>
      {error && <p>エラー: {error}</p>}
    </div>
  )
}

function setup() {
  const user = userEvent.setup()
  render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  )
  return { user }
}

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.mocked(fetchCurrentUser).mockReset()
    vi.mocked(login).mockReset()
    vi.mocked(logout).mockReset()
  })

  describe('起動時の状態復元', () => {
    it('判定中は loading で、/me がユーザーを返したら authenticated になる', async () => {
      const me = deferred()
      fetchCurrentUser.mockReturnValue(me.promise)
      setup()

      expect(screen.getByText('状態: loading')).toBeInTheDocument()

      me.resolve(USER)
      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText(`ユーザー: ${USER.email}`)).toBeInTheDocument()
    })

    it('/me が null（未ログイン）なら unauthenticated になる', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      setup()

      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('ユーザー: なし')).toBeInTheDocument()
    })

    it('/me が失敗したら unauthenticated として扱う', async () => {
      fetchCurrentUser.mockRejectedValue(new AuthError('network', 'x'))
      setup()

      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
    })

    it('/me の応答より先に login() が完了したら、login() の結果を優先する', async () => {
      const me = deferred()
      fetchCurrentUser.mockReturnValue(me.promise)
      login.mockResolvedValue(USER)
      const { user } = setup()

      await user.click(screen.getByRole('button', { name: 'login' }))
      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()

      // act() で包み、/me の結果による state 更新を反映させてから検証する
      await act(async () => {
        me.resolve(null)
      })
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })
  })

  describe('login()', () => {
    it('API を呼び、成功したら authenticated になる', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      login.mockResolvedValue(USER)
      const { user } = setup()
      await screen.findByText('状態: unauthenticated')

      await user.click(screen.getByRole('button', { name: 'login' }))

      expect(login).toHaveBeenCalledWith(CREDENTIALS)
      expect(await screen.findByText('状態: authenticated')).toBeInTheDocument()
      expect(screen.getByText(`ユーザー: ${USER.email}`)).toBeInTheDocument()
    })

    it('失敗したらエラーを投げ、unauthenticated のまま', async () => {
      fetchCurrentUser.mockResolvedValue(null)
      login.mockRejectedValue(new AuthError('invalid_credentials', 'x'))
      const { user } = setup()
      await screen.findByText('状態: unauthenticated')

      await user.click(screen.getByRole('button', { name: 'login' }))

      expect(await screen.findByText('エラー: invalid_credentials')).toBeInTheDocument()
      expect(screen.getByText('状態: unauthenticated')).toBeInTheDocument()
    })
  })

  describe('logout()', () => {
    it('API を呼び、成功したら unauthenticated になる', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      logout.mockResolvedValue(undefined)
      const { user } = setup()
      await screen.findByText('状態: authenticated')

      await user.click(screen.getByRole('button', { name: 'logout' }))

      expect(logout).toHaveBeenCalledTimes(1)
      expect(await screen.findByText('状態: unauthenticated')).toBeInTheDocument()
      expect(screen.getByText('ユーザー: なし')).toBeInTheDocument()
    })

    it('失敗したらエラーを投げ、authenticated のまま（サーバー側のセッションが残っているため）', async () => {
      fetchCurrentUser.mockResolvedValue(USER)
      logout.mockRejectedValue(new AuthError('server', 'x'))
      const { user } = setup()
      await screen.findByText('状態: authenticated')

      await user.click(screen.getByRole('button', { name: 'logout' }))

      expect(await screen.findByText('エラー: server')).toBeInTheDocument()
      expect(screen.getByText('状態: authenticated')).toBeInTheDocument()
    })
  })

  it('AuthProvider の外で useAuth() を使うとエラーになる', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => render(<Consumer />)).toThrow('useAuth must be used within <AuthProvider>')

    vi.mocked(console.error).mockRestore()
  })
})
