import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import App from './App.jsx'

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

describe('App のルーティング', () => {
  it('/ はログイン画面にリダイレクトされる', () => {
    renderAt('/')

    expect(screen.getByRole('heading', { name: 'ログイン' })).toBeInTheDocument()
  })

  it('/login でログイン画面が表示される', () => {
    renderAt('/login')

    expect(screen.getByRole('heading', { name: 'ログイン' })).toBeInTheDocument()
  })

  it('/window-size でウィンドウサイズが表示される', () => {
    renderAt('/window-size')

    expect(screen.getByText(/^ウィンドウの幅: \d+px$/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ログイン' })).not.toBeInTheDocument()
  })

  it('存在しないパスでは 404 ページが表示され、ログイン画面に戻れる', async () => {
    const user = userEvent.setup()
    renderAt('/no-such-page')

    expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'ログイン画面へ戻る' }))

    expect(screen.getByRole('heading', { name: 'ログイン' })).toBeInTheDocument()
  })
})
