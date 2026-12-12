// 同じブラウザの 2 つのタブ（同じ context の 2 ページ）で、ログイン状態が共有されること
import { test, expect } from '@playwright/test'
import { login, resetMock, submitLogin } from './helpers.js'

test.beforeEach(async ({ request }) => {
  await resetMock(request)
})

test('片方のタブでログアウトすると、もう片方は「別のタブでログアウトしました」と案内してログイン画面へ', async ({
  context,
  page,
}) => {
  await login(page)
  const otherTab = await context.newPage()
  await otherTab.goto('/window-size')
  await expect(otherTab.getByText(/^ウィンドウの幅: \d+px$/)).toBeVisible()

  await page.getByRole('button', { name: 'ログアウト' }).click()

  await expect(otherTab).toHaveURL(/\/login$/)
  await expect(otherTab.getByRole('status')).toHaveText(
    '別のタブでログアウトしました。続けるにはもう一度ログインしてください',
  )
  // ログアウトした本人のタブには案内を出さない
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('片方のタブでログインすると、もう片方のログイン画面も先へ進む', async ({ context, page }) => {
  const otherTab = await context.newPage()
  await otherTab.goto('/login')
  await expect(otherTab.getByRole('heading', { name: 'ログイン' })).toBeVisible()

  await page.goto('/login')
  await submitLogin(page)
  await expect(page).toHaveURL(/\/window-size$/)

  await expect(otherTab).toHaveURL(/\/window-size$/)
})
