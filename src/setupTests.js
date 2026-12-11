import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// globals を無効にしているため、Testing Library の自動クリーンアップが効かない。明示的に行う。
afterEach(() => {
  cleanup()
})
