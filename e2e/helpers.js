// E2E テストの共通処理
import { expect } from '@playwright/test'

export const USER = { email: 'user@example.com', password: 'password123' }

/**
 * モック API の状態を初期化する（各テストの前に呼ぶ）。
 * overrides: { meFailures, sessionTtlSeconds } で失敗の注入やセッション期限の短縮ができる
 */
export async function resetMock(request, overrides = {}) {
  const res = await request.post('/__mock/reset', { data: overrides })
  expect(res.status()).toBe(204)
}

/** ログイン画面でメールアドレスとパスワードを入力して送信する */
export async function submitLogin(page, { email = USER.email, password = USER.password } = {}) {
  await page.getByLabel('メールアドレス').fill(email)
  await page.getByLabel('パスワード', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'ログイン', exact: true }).click()
}

/** ログインしてトップ画面（/window-size）まで進む */
export async function login(page, credentials) {
  await page.goto('/login')
  await submitLogin(page, credentials)
  await expect(page).toHaveURL(/\/window-size$/)
}

/** ブラウザが計算した CSS の色（rgb(...)）を 16 進に直す。見た目の確認に使う */
export function toHex(rgb) {
  const [r, g, b] = rgb.match(/\d+/g).map(Number)
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}
