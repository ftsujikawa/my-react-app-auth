# my-react-app-auth

[![CI](https://github.com/ftsujikawa/my-react-app-auth/actions/workflows/ci.yml/badge.svg)](https://github.com/ftsujikawa/my-react-app-auth/actions/workflows/ci.yml)

React 19 + Vite で作った、ログインまわりの画面とクライアント側の認証処理の学習用アプリです。
バックエンドはまだ無く、開発サーバーに組み込んだ**モック API** で動きます。

## できること

- **ログイン**：入力チェック、送信中の表示、失敗理由ごとのエラーメッセージ
- **ログイン状態の管理**：Cookie（HttpOnly）方式。起動時に `/api/auth/me` で復元するので、リロードしてもログインが保たれる
- **ページの保護**：未ログインでログイン必須ページを開くと `/login` へ移動し、ログイン後に元のページへ戻る
- **セッション切れの検知**：API の 401、またはタブに戻ったときの再確認で検知し、案内付きでログイン画面へ戻す
- **タブ間の同期**：同じブラウザの別のタブでログイン・ログアウトすると、他のタブにもすぐ反映する（別のユーザーでログインした場合はそのユーザーに切り替わる）
- **ログイン状態を判定できないとき**（通信エラー等）：未ログイン扱いにせずエラー画面を出し、2 / 4 / 8 / 16 / 30 秒間隔で自動再試行（「再試行」ボタン、通信回復時の即時再試行もあり）
- **パスワード再設定**：メールアドレスで申請 → メールのリンクから新しいパスワードを設定
- ヘッダーのナビゲーション（ログイン状態で出し分け）、ダークモード対応

## 技術スタック

- React 19（React Compiler 有効）
- Vite 7
- React Router 7
- Vitest 5 + Testing Library + jsdom（単体・結合テスト）
- Playwright + axe（ブラウザでの E2E とアクセシビリティ検査）
- ESLint 10

JavaScript（JSX）のみで、TypeScript は使っていません。

## 必要な環境

- Node.js **22.12 以上**（Vitest の要件）

## はじめかた

```sh
npm install
npm run dev
```

http://localhost:5173 を開き、次のテスト用アカウントでログインできます。

| メールアドレス | パスワード |
|---|---|
| `user@example.com` | `password123` |

### パスワード再設定を試す

1. ログイン画面の「パスワードをお忘れですか？」から `user@example.com` で申請する
2. メールの代わりに、**`npm run dev` を実行しているターミナル**に再設定リンクが表示される（`[mock-api] パスワード再設定リンク…`）
3. そのリンクを開いて新しいパスワードを設定する

変更したパスワードは開発サーバーを再起動すると `password123` に戻ります。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー（モック API 付き） |
| `npm run build` | 本番ビルド（`dist/` に出力。モック API は含まれない） |
| `npm run preview` | ビルド結果の確認（モック API は無いので `/api` は 404） |
| `npm run lint` | ESLint |
| `npm test` | テスト（ファイル変更を監視して再実行） |
| `npm run test:run` | テストを 1 回だけ実行 |
| `npm run test:coverage` | テストとカバレッジ（`coverage/index.html`） |
| `npm run test:e2e` | ブラウザでの E2E とアクセシビリティ検査（初回は `npx playwright install chromium`） |

## 開発用の環境変数

`npm run dev` の前に指定するか、`.env.local` に書きます。

| 変数 | 内容 |
|---|---|
| `API_PROXY_TARGET` | 本物の API の URL（例 `http://localhost:8080`）。指定するとモックの代わりに `/api` をそこへ転送する |
| `MOCK_SESSION_TTL_SECONDS` | モックのセッション有効期限（秒、既定 1800）。セッション切れの確認用に短くできる |
| `MOCK_ME_FAILURES` | モックの `/me` を最初の N 回だけ 500 にする。判定エラー画面と自動再試行の確認用（開発時は `/me` が 2 回呼ばれるので 2 以上） |

```sh
# 例：30 秒でセッションが切れる
MOCK_SESSION_TTL_SECONDS=30 npm run dev
```

PowerShell では `$env:MOCK_SESSION_TTL_SECONDS = '30'; npm run dev` のように指定します。

## 画面

| パス | 内容 | アクセス |
|---|---|---|
| `/` | `/login` へリダイレクト | — |
| `/login` | ログイン | 未ログインのみ |
| `/forgot-password` | パスワード再設定の申請 | 未ログインのみ |
| `/reset-password?token=…` | 新しいパスワードの設定 | 誰でも（メールのリンクから開く） |
| `/window-size` | ウィンドウサイズ表示（ログイン後の画面） | ログイン必須 |

## API（仮仕様）

フロントは同一オリジンの `/api` を呼びます。バックエンドは未実装なので、以下はモック API が実装している仮仕様です。

| エンドポイント | 内容 |
|---|---|
| `POST /api/auth/login` | `{ email, password, remember }` → `200 { user }` + セッション Cookie / `401` |
| `GET /api/auth/me` | Cookie から現在のユーザー → `200 { user }` / 未ログインは `401` |
| `POST /api/auth/logout` | `204`、Cookie を削除 |
| `POST /api/auth/password-reset/request` | `{ email }` → アカウントの有無にかかわらず `202` |
| `POST /api/auth/password-reset/confirm` | `{ token, password }` → `204` / 無効なトークンは `400 { code: 'invalid_token' }` |

認証が必要な API は、セッションが無い・切れているときに `401` を返す前提です。

## ディレクトリ構成

```
src/
  api/          API クライアント（fetch の共通処理、認証、パスワード再設定）
  auth/         ログイン状態の管理（AuthProvider / useAuth）とルートの保護
  components/   ヘッダー、レイアウト、読み込み中・判定エラー画面
  pages/        各画面
  lib/          入力チェックなど React に依存しない処理
  styles/       複数画面で共有する CSS
dev/
  mockApi.js    開発サーバー専用のモック API（Vite プラグイン）
e2e/            Playwright の E2E・アクセシビリティ検査
.claude/
  skills/       Claude Code のスキル（見た目の比較、テストの検知力・安定性の確認）
  hooks/        Claude Code のフックのスクリプト（settings.json から呼ばれる）
```

テストは対象と同じディレクトリに `*.test.js(x)` として置いています。

## 開発者向け

設計の詳細、コーディング規約、テストの書き方は [CLAUDE.md](CLAUDE.md) にまとめています。
Claude Code に作業を頼むときの依頼文の例は [docs/claude-prompts.md](docs/claude-prompts.md) にあります。

### Claude Code のスキルとフック

このリポジトリで Claude Code を使うと、次のスキルとフックが自動で読み込まれます。

**スキル**（[.claude/skills/](.claude/skills/)）：繰り返し使う確認手順を、スクリプト付きでまとめたものです。該当する作業では Claude Code が自分から使います。

| スキル | 内容 | 必要なもの |
|---|---|---|
| [visual-diff](.claude/skills/visual-diff/SKILL.md) | 主要 8 画面をライト・ダークで撮影し、変更前後をピクセル単位で比べる | Google Chrome、Python 3 + Pillow |
| [test-robustness](.claude/skills/test-robustness/SKILL.md) | コードを一時的に壊してテストが失敗するか確かめる（必ず元に戻す）、全体テストを 4 並列 × 5 回走らせて失敗率を数える | Python 3、sh（Windows では Git Bash） |

**フック**（[.claude/settings.json](.claude/settings.json)、スクリプトは [.claude/hooks/](.claude/hooks/)。Node で動きます）：

- Claude Code がファイルを編集するたびに、そのファイルに ESLint と規約チェック（`index.css` 以外の CSS の 16 進の色・ダークモードの `@media`、`src/` のパスの直書き）をかけ、違反があればその場で直させます
- 強制 push、`git add -f`、`.env*` と `.claude/settings.local.json` の `git add` を止めます（公開リポジトリのため）。必要なときは自分で実行してください

フックの確認・無効化は Claude Code の `/hooks` から行えます。

## 未対応のこと

- バックエンド（認証 API は仮仕様。メール送信や申請回数の制限もバックエンド側で必要）
- タブを開いたまま操作しない間のセッション切れの即時検知（ポーリングはしていない）
- 判定エラーの自動再試行は約 1 分（5 回）で停止する

## ライセンス

[MIT License](LICENSE)
