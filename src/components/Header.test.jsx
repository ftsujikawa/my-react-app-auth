import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import Header from './Header.jsx'

function CurrentPath() {
  return <p>現在のパス: {useLocation().pathname}</p>
}

function renderAt(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Header />
      <Routes>
        <Route path="*" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>,
  )
  return within(screen.getByRole('navigation', { name: 'メインナビゲーション' }))
}

describe('Header', () => {
  it('アプリ名と各ページへのリンクが表示される', () => {
    const nav = renderAt('/login')

    expect(nav.getByRole('link', { name: 'my-react-app' })).toHaveAttribute('href', '/')
    expect(nav.getByRole('link', { name: 'ログイン' })).toHaveAttribute('href', '/login')
    expect(nav.getByRole('link', { name: 'ウィンドウサイズ' })).toHaveAttribute(
      'href',
      '/window-size',
    )
  })

  it.each([
    ['/login', 'ログイン', 'ウィンドウサイズ'],
    ['/window-size', 'ウィンドウサイズ', 'ログイン'],
  ])('%s では「%s」だけが現在のページになる', (path, current, other) => {
    const nav = renderAt(path)

    expect(nav.getByRole('link', { name: current })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: other })).not.toHaveAttribute('aria-current')
  })

  it('どのナビ項目にも該当しないページでは aria-current が付かない', () => {
    const nav = renderAt('/no-such-page')

    for (const link of nav.getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current')
    }
  })

  it('リンクをクリックするとそのページに移動する', async () => {
    const user = userEvent.setup()
    const nav = renderAt('/login')

    await user.click(nav.getByRole('link', { name: 'ウィンドウサイズ' }))
    expect(screen.getByText('現在のパス: /window-size')).toBeInTheDocument()
    expect(nav.getByRole('link', { name: 'ウィンドウサイズ' })).toHaveAttribute('aria-current', 'page')

    await user.click(nav.getByRole('link', { name: 'ログイン' }))
    expect(screen.getByText('現在のパス: /login')).toBeInTheDocument()
  })
})
