import { test, expect } from '@playwright/test'
import { USER, login, resetMock, submitLogin, toHex } from './helpers.js'

test.beforeEach(async ({ request }) => {
  await resetMock(request)
})

test('未入力で送信すると、入力エラーが出て入力欄が赤枠になる', async ({ page }) => {
  await page.goto('/login')

  await page.getByRole('button', { name: 'ログイン', exact: true }).click()

  const email = page.getByLabel('メールアドレス')
  await expect(page.getByText('メールアドレスを入力してください')).toBeVisible()
  await expect(page.getByText('パスワードを入力してください')).toBeVisible()
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  // 赤枠は index.css の --color-error（ライトモードは #cf222e）
  const borderColor = await email.evaluate((el) => getComputedStyle(el).borderTopColor)
  expect(toHex(borderColor)).toBe('#cf222e')
})

test('パスワードを間違えると、送信中の表示のあとエラーが出てログイン画面に留まる', async ({ page }) => {
  await page.goto('/login')

  await submitLogin(page, { password: 'wrong-password' })

  // モックは約 500ms 遅れて応答するので、その間は送信中の表示になる
  await expect(page.getByRole('button', { name: 'ログイン中…' })).toBeDisabled()
  await expect(page.getByRole('alert')).toHaveText(
    'メールアドレスまたはパスワードが正しくありません',
  )
  await expect(page).toHaveURL(/\/login$/)
})

test('ログインするとトップへ進み、リロードしてもログイン状態が保たれる', async ({ page }) => {
  await login(page)
  const nav = page.getByRole('navigation', { name: 'メインナビゲーション' })
  await expect(nav.getByText(USER.email)).toBeVisible()

  await page.reload()

  await expect(page).toHaveURL(/\/window-size$/)
  await expect(page.getByText(/^ウィンドウの幅: \d+px$/)).toBeVisible()
  await expect(nav.getByText(USER.email)).toBeVisible()
})

test('未ログインでログイン必須ページを開くとログイン画面へ送られ、ログイン後に元のページへ戻る', async ({
  page,
}) => {
  await page.goto('/window-size?from=bookmark')
  await expect(page).toHaveURL(/\/login$/)

  await submitLogin(page)

  await expect(page).toHaveURL(/\/window-size\?from=bookmark$/)
})

test('ログアウトするとログイン画面へ移り、ログイン必須ページには入れない', async ({ page }) => {
  await login(page)

  await page.getByRole('button', { name: 'ログアウト' }).click()
  await expect(page).toHaveURL(/\/login$/)

  await page.goto('/window-size')
  await expect(page).toHaveURL(/\/login$/)
})
