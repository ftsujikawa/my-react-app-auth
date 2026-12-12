// セッション切れ・ログイン状態の判定エラー
import { test, expect } from '@playwright/test'
import { login, resetMock } from './helpers.js'

test('セッションが切れた後にタブへ戻ると、案内付きでログイン画面へ送られる', async ({
  page,
  request,
}) => {
  await resetMock(request, { sessionTtlSeconds: 2 })
  await login(page)

  // サーバー側のセッション期限（2 秒）が過ぎるのを待つ
  await page.waitForTimeout(2500)
  // タブに戻った（表示状態になった）ことを通知する
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('status')).toHaveText(
    'セッションの有効期限が切れました。もう一度ログインしてください',
  )
})

test('ログイン状態を判定できないとエラー画面とカウントダウンを出し、「再試行」で先へ進める', async ({
  page,
  request,
}) => {
  await resetMock(request, { meFailures: 1000 })

  await page.goto('/window-size')

  await expect(page.getByRole('alert')).toHaveText(
    'ログイン状態を確認できませんでした。時間をおいて、もう一度お試しください',
  )
  await expect(page.getByText(/^\d+秒後に自動で再試行します$/)).toBeVisible()
  // ログイン画面には飛ばさない
  await expect(page).toHaveURL(/\/window-size$/)

  // サーバーが回復したとして再試行する（未ログインと判定され、ログイン画面へ）
  await resetMock(request)
  await page.getByRole('button', { name: '再試行' }).click()

  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'ログイン' })).toBeVisible()
})
