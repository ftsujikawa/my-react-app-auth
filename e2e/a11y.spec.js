// axe による自動アクセシビリティ検査。重大度 serious / critical の違反が無いことを確認する
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'
import { login, resetMock } from './helpers.js'

async function seriousViolations(page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  // 失敗時に何が問題かすぐ分かるよう、ルール ID と該当要素だけにまとめる
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ rule: v.id, impact: v.impact, help: v.help, targets: v.nodes.map((n) => n.target.join(' ')) }))
}

for (const colorScheme of ['light', 'dark']) {
  test.describe(`${colorScheme} モード`, () => {
    test.use({ colorScheme })

    test.beforeEach(async ({ request }) => {
      await resetMock(request)
    })

    const publicPages = [
      ['ログイン', '/login', 'ログイン'],
      ['パスワード再設定の申請', '/forgot-password', 'パスワードの再設定'],
      ['新しいパスワードの設定', '/reset-password?token=x', '新しいパスワードの設定'],
      ['無効なリンク', '/reset-password', 'パスワードの再設定'],
      ['404', '/no-such-page', 'ページが見つかりません'],
    ]

    for (const [name, path, heading] of publicPages) {
      test(`${name}（${path}）`, async ({ page }) => {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: heading })).toBeVisible()

        expect(await seriousViolations(page)).toEqual([])
      })
    }

    test('ログイン画面（入力エラー表示中）', async ({ page }) => {
      await page.goto('/login')
      await page.getByRole('button', { name: 'ログイン', exact: true }).click()
      await expect(page.getByText('メールアドレスを入力してください')).toBeVisible()

      expect(await seriousViolations(page)).toEqual([])
    })

    test('ログイン後のトップ（ヘッダーにメールアドレスとログアウト）', async ({ page }) => {
      await login(page)

      expect(await seriousViolations(page)).toEqual([])
    })

    test('ログイン状態の判定エラー画面', async ({ page, request }) => {
      await resetMock(request, { meFailures: 1000 })
      await page.goto('/window-size')
      await expect(page.getByRole('button', { name: '再試行' })).toBeVisible()

      expect(await seriousViolations(page)).toEqual([])
    })
  })
}
