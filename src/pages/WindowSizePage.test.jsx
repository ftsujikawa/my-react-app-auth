import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import WindowSizePage from './WindowSizePage.jsx'

function resizeTo(width, height) {
  act(() => {
    window.innerWidth = width
    window.innerHeight = height
    window.dispatchEvent(new Event('resize'))
  })
}

describe('WindowSizePage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('リサイズすると幅と高さの表示が更新される', () => {
    render(<WindowSizePage />)

    resizeTo(800, 600)

    expect(screen.getByText('ウィンドウの幅: 800px')).toBeInTheDocument()
    expect(screen.getByText('ウィンドウの高さ: 600px')).toBeInTheDocument()
  })

  it('アンマウント時に登録したのと同じ resize リスナーを解除する', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    const { unmount } = render(<WindowSizePage />)
    const handler = addSpy.mock.calls.find(([type]) => type === 'resize')[1]

    unmount()

    expect(removeSpy).toHaveBeenCalledWith('resize', handler)
  })
})
