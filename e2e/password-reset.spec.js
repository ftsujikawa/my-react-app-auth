import { test, expect } from '@playwright/test'
import { USER, login, resetMock } from './helpers.js'

const NEW_PASSWORD = 'newpassword123'

test.beforeEach(async ({ request }) => {
  await resetMock(request)
})

/** モックが発行した最新の再設定リンク（メールの代わり） */
async function latestResetLink(request) {
  const res = await request.get('/__mock/reset-links')
  const { links } = await res.json()
  expect(links.length).toBeGreaterThan(0)
  return links.at(-1)
}

test('申請 → メールのリンク → 新しいパスワード設定 → 新しいパスワードでログイン', async ({
  page,
  request,
}) => {
  await page.goto('/login')
  await page.getByRole('link', { name: 'パスワードをお忘れですか？' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  // URL は先に変わり、画面の切り替えは遅れて起きる（React Router は startTransition で描画する）。
  // 待たずに入力すると、まだ残っているログイン画面の「メールアドレス」欄に入力してしまう（CI で発生）
  await expect(page.getByRole('heading', { name: 'パスワードの再設定' })).toBeVisible()

  await page.getByLabel('メールアドレス').fill(USER.email)
  await page.getByRole('button', { name: '再設定リンクを送信' }).click()
  await expect(page.getByRole('heading', { name: 'メールを確認してください' })).toBeVisible()

  // メールの代わりに、モックが発行したリンクを開く
  await page.goto(await latestResetLink(request))

  // トークンはアドレスバーから消える
  await expect(page).toHaveURL(/\/reset-password$/)
  await page.getByLabel('新しいパスワード', { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel('新しいパスワード（確認）').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'パスワードを変更' }).click()

  await expect(page.getByRole('heading', { name: 'パスワードを変更しました' })).toBeVisible()
  await page.getByRole('link', { name: 'ログイン画面へ' }).click()

  await login(page, { password: NEW_PASSWORD })
})

test('同じリンクを 2 回使うと、無効なリンクとして案内する', async ({ page, request }) => {
  await request.post('/api/auth/password-reset/request', { data: { email: USER.email } })
  const link = await latestResetLink(request)
  const token = new URL(link).searchParams.get('token')
  await request.post('/api/auth/password-reset/confirm', {
    data: { token, password: NEW_PASSWORD },
  })

  await page.goto(link)
  await page.getByLabel('新しいパスワード', { exact: true }).fill('another-password')
  await page.getByLabel('新しいパスワード（確認）').fill('another-password')
  await page.getByRole('button', { name: 'パスワードを変更' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    'リンクが無効か、有効期限が切れています。もう一度再設定を申請してください。',
  )
})
