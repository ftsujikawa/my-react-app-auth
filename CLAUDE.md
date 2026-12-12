# CLAUDE.md

Vite + React の学習用アプリ。JavaScript（JSX）のみで、TypeScript は使っていない。

## 技術スタック

- React 19（`react-dom/client` の `createRoot`、`<StrictMode>` あり）
- Vite 7 + `@vitejs/plugin-react`
- **React Compiler 有効**（`babel-plugin-react-compiler`、[vite.config.js](vite.config.js)）
- React Router 7（`react-router` パッケージ、宣言的モード：`<BrowserRouter>` + `<Routes>`）
- ESLint 10 + `@eslint/js` 10（flat config、[eslint.config.js](eslint.config.js)）
- テスト：Vitest 5 + jsdom + Testing Library（react / jest-dom / user-event）、カバレッジは @vitest/coverage-v8
- E2E：Playwright（Chromium）+ @axe-core/playwright（アクセシビリティ検査）

## コマンド

```sh
npm run dev       # 開発サーバー（http://localhost:5173）。/api はモック API が応答する
npm run build     # 本番ビルド（dist/ に出力）
npm run preview   # ビルド結果の確認
npm run lint      # ESLint
npm test          # Vitest（ウォッチモード）
npm run test:run  # Vitest を 1 回だけ実行
npm run test:coverage  # Vitest + カバレッジ（coverage/index.html）
npm run test:e2e  # Playwright の E2E（開発サーバーを 5180 番で自動起動）。初回は npx playwright install chromium
npm run test:hooks  # Claude Code のフックのテスト（node のプロセスを起動するので、通常のテストと分けている）
```

変更後は `npm run lint` と `npm run test:run` を通すこと（`.claude/hooks/` を変えたら `npm run test:hooks` も）。`main` への push と PR では GitHub Actions（[.github/workflows/ci.yml](.github/workflows/ci.yml)）が Node 22 / 24 で `npm ci` → lint → テスト（Node 22 はカバレッジ付き）→ フックのテスト（`test:hooks`）→ ビルドを、別ジョブで E2E（Playwright + axe）を実行する。E2E が失敗したらレポートを成果物として 7 日間残す。依存パッケージと Actions の更新は Dependabot（[.github/dependabot.yml](.github/dependabot.yml)、毎週月曜 9:00 JST）が PR を作る。npm のマイナー・パッチは本番用・開発用ごとにまとめ、メジャーは個別 PR。脆弱性アラートとセキュリティ更新も有効。ビルド確認で作った `dist/` は gitignore 済み。

## ディレクトリ構成

```
index.html            # エントリー HTML（#root に /src/main.jsx を読み込む）
src/
  main.jsx            # ルート描画。<BrowserRouter> → <AuthProvider> → <App />
  App.jsx             # ルート定義（<Routes>）。Router と AuthProvider は持たない
  App.test.jsx        # ルーティング・アクセス制御のテスト（MemoryRouter + AuthProvider、API はモック）
  index.css           # グローバルスタイル。アプリ全体の色（--color-*、ダークモード含む）もここで定義
  paths.js            # アプリ内のパス（PATHS）。ルート定義・リンク・リダイレクトはここを参照する
  paths.test.js
  setupTests.js       # Vitest のセットアップ（jest-dom matcher と cleanup）
  test/
    helpers.js        # テスト用ヘルパー（deferred / dispatchAfterEffects）
    RouterProbes.jsx  # テスト用コンポーネント（CurrentLocation / BackButton）
  api/
    client.js         # API 共通処理 apiFetch()（Cookie 付与・通信エラー変換・401 通知・セッションの世代）と ApiError（API の失敗を表すエラー）
    client.test.js
    auth.js           # 認証 API（login() / fetchCurrentUser() / logout()）
    auth.test.js
    passwordReset.js  # パスワード再設定 API（requestPasswordReset() / confirmPasswordReset()）
    passwordReset.test.js
  auth/
    AuthContext.js    # Context と useAuth()（.jsx から分離：react-refresh のルールのため）
    AuthProvider.jsx  # ログイン状態の管理。起動時に /me で復元、login() / logout()、セッション切れ検知
    AuthProvider.test.jsx
    autoRetry.js      # 判定エラー時の自動再試行の待ち時間（AUTO_RETRY_DELAYS_MS）
    authChannel.js    # 他タブとの共有に使う BroadcastChannel の名前（AUTH_CHANNEL_NAME）
    session.integration.test.jsx  # AuthProvider + 本物の API クライアントの結合テスト（2 タブ含む）
    RequireAuth.jsx   # ログイン必須ルート（未ログインなら /login へ、from 付き）
    GuestOnly.jsx     # 未ログイン専用ルート（ログイン中なら from か PATHS.home へ）
  components/
    LoadingScreen.jsx # 「読み込み中…」表示（ログイン状態の判定中に使う）
    SessionErrorScreen.jsx   # ログイン状態を判定できなかったときのエラー表示、自動再試行のカウントダウン、「再試行」
    SessionErrorScreen.css
    SessionErrorScreen.test.jsx
    Layout.jsx        # 全ページ共通の枠（Header + <Outlet>）。ヘッダー下の領域で中央寄せ
    Layout.css
    Header.jsx        # ヘッダーのナビゲーション（ログイン状態で出し分け、ログアウトボタン）
    Header.css
    Header.test.jsx
  hooks/
    useForm.js        # 送信フォームの共通処理（入力値・入力エラー・サーバーエラー・送信中、二重送信の防止）
    useForm.test.js
  lib/
    validation.js     # 入力チェック（validateEmail / validatePassword、PASSWORD_MIN_LENGTH）
    validation.test.js
    serverErrorMessage.js    # API の失敗を画面の文言に変える（toServerErrorMessage、共通の通信エラー文言）
    serverErrorMessage.test.js
  pages/
    LoginPage.jsx     # ログイン画面（バリデーション → useAuth().login()。遷移は GuestOnly が行う）
    LoginPage.css     # ログイン画面固有のスタイル（パスワード表示切替・オプション行）
    LoginPage.test.jsx
    ForgotPasswordPage.jsx   # パスワード再設定の申請（メールアドレス入力 → 送信完了の案内）
    ForgotPasswordPage.test.jsx
    ResetPasswordPage.jsx    # 新しいパスワードの設定（?token=... を state に移して URL から消す。成功したら同じ画面で完了を案内）
    ResetPasswordPage.test.jsx
    WindowSizePage.jsx       # ウィンドウサイズ表示
    WindowSizePage.test.jsx
    NotFoundPage.jsx  # 404 ページ
  styles/
    auth-form.css     # 認証系画面（ログイン・パスワード再設定）共通のフォームスタイル（.auth-form__*）
dev/
  mockApi.js          # 開発サーバー専用のモック API（Vite プラグイン。本番ビルドには入らない）
  mockApi.test.js     # モックを本物の Vite 開発サーバーに載せて fetch で確認する（Node 環境）
  devServerApi.js     # 環境変数から /api の向き先（モック or 転送）を組み立てる（vite.config.js が使う）
  devServerApi.test.js
e2e/                  # Playwright の E2E（*.spec.js）。Vitest の対象外
  helpers.js          # resetMock / login / submitLogin など
playwright.config.js  # E2E の設定（workers: 1、retries: 0、開発サーバー 5180 番）
vitest.hooks.config.js  # npm run test:hooks 用（.claude/hooks/*.eslint.test.js だけを単独で走らせる）
.claude/
  settings.json       # Claude Code のフックの登録
  hooks/              # フックのスクリプト（*.mjs）とテスト（*.test.js、runHook.js）
  skills/             # Claude Code のスキル（visual-diff / test-robustness）
public/               # そのまま配信される静的ファイル
```

画面単位のコンポーネントは `src/pages/`、複数画面で使う部品（レイアウト、ヘッダー等）は `src/components/`、API 呼び出しは `src/api/`、認証状態とルートガードは `src/auth/`、React に依存しない共通処理（入力チェック等）は `src/lib/`、複数画面で使うフックは `src/hooks/`、複数画面で共有する CSS は `src/styles/` に置き、画面・部品固有の CSS とテストは対象と同じディレクトリに並べる。コンポーネントから `fetch` を直接呼ばない。**`src/api/` の関数も `fetch` ではなく `apiFetch()` を使う**（401 がセッション切れとして通知されるようにするため）。

## API

認証は **Cookie 方式**：サーバーが HttpOnly のセッション Cookie を発行し、フロントはトークンを保持しない。`fetch` には `credentials: 'include'` を付ける。API は同一オリジンの `/api` 配下を呼ぶ（CORS 不要）。

**仮仕様**（バックエンド未実装。確定したらここと `src/api/` / `dev/mockApi.js` を合わせて更新する）

| エンドポイント | リクエスト | 成功 | 失敗 |
|---|---|---|---|
| `POST /api/auth/login` | JSON `{ email, password, remember }` | `200 { user: { id, email } }` + `Set-Cookie`（`remember: true` なら永続 Cookie） | 認証失敗は `401 { message }` |
| `GET /api/auth/me` | （Cookie） | `200 { user }` | 未ログインは `401` |
| `POST /api/auth/logout` | （Cookie） | `204`、Cookie を削除（`Max-Age=0`） | — |
| `POST /api/auth/password-reset/request` | JSON `{ email }` | アカウントの有無にかかわらず `202`（再設定リンクをメール送信） | `5xx` |
| `POST /api/auth/password-reset/confirm` | JSON `{ token, password }` | `204` | トークンが無効・期限切れ・使用済みなら `400 { code: 'invalid_token' }` |

- 認証が必要な API は、セッションが無い・期限切れなら `401` を返す前提。
- API 関数は失敗時に `ApiError`（`src/api/client.js`。import もここから）を投げ、`kind` が `invalid_credentials`（login の 401）/ `invalid_token`（再設定トークンの 400）/ `network`（通信失敗）/ `server`（その他）のどれかになる。画面に出す文言への変換は画面側で行う。
- **パスワード再設定の申請は、アカウントの有無を画面でも明かさない**（登録の有無にかかわらず同じ「送信しました」表示）。
- `fetchCurrentUser()` は 401 を `null`（未ログイン）として返す。`logout()` は 401 を「既にセッションが無い」として成功扱いにする。
- `apiFetch()` は 401 を受け取ると `setUnauthorizedHandler()` で登録された関数を呼ぶ。401 がセッション切れを意味しない API（login のパスワード誤り、logout）は `notifyUnauthorized: false` を渡す。
- **セッションの世代**：`client.js` はセッションの世代番号を持ち、`login()` の成功時と `logout()` の成功時（401 を含む）に `startNewSessionGeneration()` で進める。`apiFetch()` は送った時点の世代を覚え、401 が返った時点で世代が変わっていれば通知しない（ログアウト→再ログインの前に送った古いリクエストの 401 で、新しいセッションを期限切れにしないため）。**セッションを変える API を追加したら、成功時に `startNewSessionGeneration()` を呼ぶ。**

**開発中の API の切り替え**
- 既定：`npm run dev` で [dev/mockApi.js](dev/mockApi.js) のモックが応答する。テスト用アカウントは `user@example.com` / `password123`。login は 500ms、me は 300ms 遅延させている。
- モックのセッションは Cookie `session=mock-session.<有効期限ミリ秒>` で表し、既定 30 分で切れる。`MOCK_SESSION_TTL_SECONDS=30 npm run dev`（または `.env.local`）で短くでき、セッション切れの動作確認に使える。
- `MOCK_ME_FAILURES=2 npm run dev` で、起動後最初の N 回の `/me` が `500` になる（判定エラー画面の確認用）。開発時は StrictMode で `/me` が 2 回呼ばれるので、エラー画面を出すには 2 以上にする。例：`4` なら自動再試行 2 回目（約 6 秒後）で回復、`7` 以上なら自動再試行を使い切って停止表示になる。
- モックのパスワード再設定：`user@example.com` で申請すると、メールの代わりに**開発サーバーのターミナルに再設定リンクが出る**（`[mock-api] パスワード再設定リンク…`）。トークンは 1 回限り・30 分有効。再設定したパスワードはモックのログインに反映され、開発サーバーを再起動すると `password123` に戻る。
- **モックだけにある、テスト・動作確認用の API**（本物の API には作らない）：`GET /__mock/reset-links`（直近に発行した再設定リンク。E2E がメールの代わりに使う）、`POST /__mock/reset`（パスワード・トークン等を初期状態に戻す。本文 `{ meFailures, sessionTtlSeconds }` で失敗の注入・期限の短縮もできる）。`mockApi({ simulateLatency: false })` で応答の遅延を無くせる（モックの単体テスト用）。
- 本物の API：`.env.local` に `API_PROXY_TARGET=http://localhost:8080` のように書くと、モックの代わりに `/api` をそこへ転送する。`VITE_` 接頭辞を付けないのはクライアントに公開しないため。
- `npm run preview` にはモックも転送もないので `/api` は 404 になる。
- 本番では同一オリジンの `/api` に API がある前提。

## ログイン状態

- [src/auth/AuthProvider.jsx](src/auth/AuthProvider.jsx) が状態を持ち、コンポーネントは `useAuth()` で `{ status, user, signOutReason, errorKind, nextRetryAt, login, logout, retry }` を受け取る（これ以外は出さない。自動再試行の回数 `autoRetries` は内部状態）。`status` は `'loading' | 'authenticated' | 'unauthenticated' | 'error'`。`signOutReason` は自分の操作以外で未ログインになった理由で、`'expired'`（セッション切れ）か `'other_tab'`（別のタブでログアウト）、それ以外は `null`（再ログイン・ログアウトで `null`）。以前あった `expired` は `signOutReason` と重複するため廃止した。
- 起動時に `/api/auth/me` を呼んで状態を復元する（リロードしてもログインが保たれる）。
- **`/me` が通信エラー等で失敗したら `status: 'error'` にする**（未ログイン扱いにすると、ログイン中の人まで一時的な通信エラーでログイン画面に出てしまうため）。理由は `errorKind`（`'network' | 'server'`、想定外の例外は `server`）。`RequireAuth` / `GuestOnly` が `SessionErrorScreen` を出し、「再試行」で `retry()` を呼ぶ。`retry()` は `loading` に戻して `/me` を呼び直す（内部では試行回数の state を増やして effect を再実行）。
- **自動再試行**：`error` 中は [src/auth/autoRetry.js](src/auth/autoRetry.js) の `AUTO_RETRY_DELAYS_MS`（2, 4, 8, 16, 30 秒）の間隔で `/me` を呼び直し、5 回失敗したら止める（`nextRetryAt: null`）。判定に成功したら回数は 0 に戻る。jitter は入れていない（1 タブからの再試行なので不要と判断）。
  - 回数（`autoRetries`、Context には出さない）と次の時刻（`nextRetryAt`）はログイン状態と同じ state オブジェクトに持ち、`loading` を経由して引き継ぐ（別 state にすると `/me` の effect の依存が絡み、回数リセットだけで再取得が走るため）。
  - タイマーは `status` と `nextRetryAt` に依存する effect で張り、変わったら必ず `clearTimeout` する。
- 手動の再試行（「再試行」ボタン）とブラウザの `online` イベントは、すぐに `/me` を呼び、自動再試行の回数を数え直す（`online` のリスナーは `error` 中だけ登録）。
- `SessionErrorScreen` は `nextRetryAt` から残り秒数を 1 秒ごとに表示する（切り上げ、0 未満にしない）。カウントダウンは `role="alert"` の外に置き、毎秒読み上げさせない。止まった後は「自動での再試行を停止しました」。
- `status` で分岐するコンポーネントを書くときは `'error'` も想定する（ヘッダーは `loading` と同様に右側を出さない）。
- `/me` の応答より先に `login()` / `logout()` が完了した場合は、そちらの結果を優先する（`loading` のときだけ `/me` の結果を反映）。
- **ログイン状態を変える API は、`src/api/` を直接呼ばず `useAuth()` の `login()` / `logout()` を使う**（Context の状態が更新されないため）。
- `logout()` が失敗したらサーバー側のセッションが残っているので、状態は `authenticated` のままにしてエラーを投げる。
- ヘッダーのログアウトは成功後に `navigate('/login', { replace: true })` する。履歴を置き換え、「戻る」でもう入れないログイン必須ページへ戻らないようにするため（`RequireAuth` のリダイレクトと重なっても履歴が増えない）。

### セッション切れの検知

- **API の 401**：`apiFetch()` が 401 を通知すると、ログイン中なら `unauthenticated` + `signOutReason: 'expired'` にする。未ログイン・判定中・判定エラー中の 401 は無視する。
- **タブ復帰時の再確認**：ログイン中に `visibilitychange` でタブが表示状態に戻ったら `/me` を呼び、`null` なら期限切れ、**別のユーザーが返ればそのユーザーに切り替える**（同じユーザーなら状態を変えない）。通信エラーでは状態を変えない。リスナーはログイン中だけ登録する。

### 他のタブとの共有

- 同じブラウザのタブ同士は `BroadcastChannel`（名前は [src/auth/authChannel.js](src/auth/authChannel.js)）でログイン・ログアウトを共有する。メッセージは `{ type: 'login' }` / `{ type: 'logout' }`。
- このタブの `login()` / `logout()` が**成功したときだけ**送る。送信には受信と同じチャンネルのオブジェクト（`channelRef`）を使う。`BroadcastChannel` は送信元のオブジェクト以外には同じタブ内でも届くので、別のオブジェクトから送ると自分にも届いてしまう。
- `logout` を受けたら：ログイン中なら `signOutReason: 'other_tab'` で未ログインにし（ログイン画面で「別のタブでログアウトしました」と案内）、`startNewSessionGeneration()` する（Cookie が消えたので、それ以前のリクエストの 401 は無視）。
- `login` を受けたら：`startNewSessionGeneration()` して `/me` を呼び直し、返ったユーザー（別のユーザーでも）でログイン中にする。問い合わせ中にさらにセッションが入れ替わったら（`getSessionGeneration()` が変わったら）古い応答は使わない。
- `BroadcastChannel` が無い環境では共有しない（タブ復帰時の再確認だけが働く）。チャンネルはアンマウントで必ず閉じる（閉じ忘れると、テストでは後のテストのメッセージまで受け取って連鎖的に失敗する）。
- 再確認中にログアウト→再ログインした場合など、古いリクエストの結果は無視する。守りは 2 段：401 の通知は `apiFetch()` のセッションの世代で、`/me` の戻り値（`null`）は effect のクリーンアップで立てる `ignore` で弾く。
- 期限切れになると `RequireAuth` が `/login` へ送り（`from` 付き）、`LoginPage` が「セッションの有効期限が切れました。もう一度ログインしてください」を `role="status"` で表示する。再ログインすると元のページに戻る。
- 定期的なポーリングはしていない（通信量とのバランス）。

## ルーティング

| パス | 未ログイン | ログイン中 | 判定中 | 判定エラー |
|---|---|---|---|---|
| `/` | `/login` へリダイレクト | → `/login` → `/window-size` | — | → `/login` |
| `/login`（`GuestOnly`） | `LoginPage` | `from`（なければ `/window-size`）へリダイレクト | 読み込み中… | エラー＋再試行 |
| `/forgot-password`（`GuestOnly`） | `ForgotPasswordPage` | `/window-size` へリダイレクト | 読み込み中… | エラー＋再試行 |
| `/reset-password`（ガードなし） | `ResetPasswordPage` | `ResetPasswordPage` | `ResetPasswordPage` | `ResetPasswordPage` |
| `/window-size`（`RequireAuth`） | `/login` へリダイレクト（`state.from` に元の URL） | `WindowSizePage` | 読み込み中… | エラー＋再試行 |
| `*` | `NotFoundPage` | `NotFoundPage` | `NotFoundPage` | `NotFoundPage` |

- `/reset-password` はメールのリンクから開くので、ログイン中でも表示する。**トークンは最初の描画で state に移し、`setSearchParams(…, { replace: true })` で URL から消す**（アドレスバー・履歴に残さないため。他のクエリは残す）。そのためリロード後はトークンが無く、「メールのリンクから開いてください」と出る（トークン未使用なのでリンクを開き直せば続けられる）。サーバーが `invalid_token` を返したときは「無効か期限切れ」と別の文言にする。トークンを `sessionStorage` 等に保存しないのは、スクリプトから読める場所に置かないため。**成功したら移動せず、同じ画面で「パスワードを変更しました」を案内する**（未ログインなら「ログイン画面へ」、ログイン中なら「トップへ」のリンク）。以前は `location.state` でログイン画面に案内を渡していたが、リロードで出続ける・ログイン中は `GuestOnly` のリダイレクトで消える問題があったためやめた。画面をまたいで一度きりの案内を `location.state` で渡さないこと。

- 上記はすべてレイアウトルート（`<Route element={<Layout />}>`）の子で、どのページにもヘッダーが出る。
- ログイン必須の画面は `<Route element={<RequireAuth />}>` の子に、未ログイン専用の画面は `<Route element={<GuestOnly />}>` の子に置く。
- ログイン成功後の遷移は `GuestOnly` のリダイレクトだけで行う（`LoginPage` から `navigate()` しない。二重遷移を避けるため）。
- 画面を追加したら [src/App.jsx](src/App.jsx) にルートを足し、[src/App.test.jsx](src/App.test.jsx) にテストを追加する。ヘッダーに載せる場合は [src/components/Header.jsx](src/components/Header.jsx) にも `<NavLink>` を足す（ログイン状態ごとに出し分けている点に注意）。
- 各ページは自分で `<main>` を持つ。`Layout` 側では `<main>` を使わない（二重にしないため）。
- ナビの現在地表示は `NavLink` が付ける `aria-current="page"` を CSS セレクタで使う。
- `react-router-dom` ではなく `react-router` から import する（v7 では統合済み）。
- 画面内のリンクは `<a href>` ではなく `<Link to>` を使う。
- 本番配信時は、未知のパスにも `index.html` を返すようサーバーを設定する必要がある（dev / preview は対応済み）。

## コーディング規約

- 関数コンポーネント + フックのみ。コンポーネントは `export default`。
- ファイル名はコンポーネント名と同じ PascalCase、拡張子は `.jsx`。import では拡張子を書く（`./App.jsx`）。
- **1 ファイルからはコンポーネントだけを export する**（`eslint-plugin-react-refresh`。定数やヘルパーを export すると HMR が効かなくなる）。
- `no-unused-vars` はエラー。大文字または `_` 始まりの変数は除外。
- `react-hooks` の recommended ルールに従う。`useEffect` で購読・イベント登録をしたら必ずクリーンアップを返す。
- **`useMemo` / `useCallback` / `React.memo` は原則書かない**。React Compiler が自動でメモ化する。レンダー中の副作用や props・state の直接変更はコンパイラの前提を壊すので禁止。
- 書式：新しく書くコードはセミコロンなし・シングルクォート（`main.jsx` と `pages/` に合わせる）。`App.jsx` は旧来の書式が混在しているが、差分を小さくするため書式だけの修正はしない。Prettier は未導入。
- CSS：コンポーネント専用の CSS ファイルを作り、BEM 風のクラス名（例 `login__toggle`）で他と衝突させない。
- **色は [src/index.css](src/index.css) の `--color-*`（`text` / `bg` / `button-bg` / `surface` / `border` / `text-muted` / `accent` / `accent-hover` / `accent-fill` / `accent-fill-hover` / `error`）を使い、CSS に 16 進の色やダークモードの `@media` を書かない**。ダークモードの値は `index.css` の色の変数の 1 か所でだけ上書きしている（`index.css` の基本スタイルも含め、ほかで `prefers-color-scheme` を書かない）。新しい色が必要なら `index.css` に変数を足す（例外：常に白の送信ボタンの文字色）。
- **文字と背景のコントラスト比は 4.5 以上（WCAG AA）**。E2E の axe 検査（[e2e/a11y.spec.js](e2e/a11y.spec.js)）がライト・ダーク両方で確認する。リンク等の文字は `--color-accent`、白い文字を載せるボタンの背景は `--color-accent-fill` を使う（ダークでは文字用は明るく、背景用は暗い色が要るので分けている。以前の `#646cff` は比 3.79〜4.09 で基準を満たしていなかった）。
- 認証系の画面（カード型のフォーム）は [src/styles/auth-form.css](src/styles/auth-form.css) の `.auth-form` / `.auth-form__*` を使う。画面固有の要素だけ画面の CSS に書く（例：`LoginPage.css` のパスワード表示切替）。見出しが長い画面は `auth-form__title--compact` を付ける。
- **パスは [src/paths.js](src/paths.js) の `PATHS` を使い、`'/login'` などを直書きしない**（ルート定義・`<Link>`・`navigate()`・リダイレクトすべて）。
- **サーバーへ送信するフォームは [src/hooks/useForm.js](src/hooks/useForm.js) の `useForm({ initialValues, validate, onSubmit, errorMessages, onError })` を使う**。入力値・入力エラー・サーバーエラー・送信中の state と `handleChange` / `handleSubmit` / `reset` を返す。画面ごとの違い（成功後の画面切り替え等）は `onSubmit` に、共通のエラー表示をしない失敗（トークン無効で画面を切り替える等）は `onError` で `true` を返して扱う。画面の HTML（入力欄・エラー表示）は各画面に書く。二重送信は ref で防いでいる（state だと再描画前の連続送信を防げない。以前の各画面はこの書き方で、画面のテストでは見逃していた）。
- API の失敗の文言は `useForm` が [src/lib/serverErrorMessage.js](src/lib/serverErrorMessage.js) の `toServerErrorMessage(error, messages)` で作る。画面からは画面ごとの文言（`server` は必須）だけを `errorMessages` で渡し、通信エラーの文言は共通のものを使う。
- 共通 CSS をいじるときは、全認証画面の見た目が変わる。見た目を変えない整理なら、変更前後のスクリーンショット比較で確認する（ヘッドレス Chrome は幅 500px 未満にできない点に注意）。
- アクセシビリティ：入力欄は `<label htmlFor>` で関連付け、エラー時は `aria-invalid` と `aria-describedby` を付ける。

## テストの書き方

- テストは 3 層：① Vitest の単体・結合テスト（`src/**/*.test.*`、jsdom）② モック API のテスト（`dev/*.test.js`、Node 環境。先頭の `// @vitest-environment node`）③ Playwright の E2E（`e2e/*.spec.js`、本物のブラウザ）。ほかに Claude Code のフックのテスト（`.claude/hooks/*.test.js`、Node 環境。`npm run test:run` には含まれず `npm run test:hooks` で走らせる。下の「フック」を参照）がある。
- テストファイルは対象と同じディレクトリに `*.test.jsx`（JSX を含まないものは `*.test.js`）で置く。
- API クライアントのテストは `vi.stubGlobal('fetch', ...)` で fetch を差し替える。画面のテストでは `vi.mock('../api/auth.js', ...)` で API 関数ごと差し替え、通信には触れない。
- **ただし API 関数ごと差し替えると、`apiFetch()` の 401 通知・セッションの世代の経路を通らない**（実際にこれで不具合を見逃した）。`AuthProvider` と API の連携は [src/auth/session.integration.test.jsx](src/auth/session.integration.test.jsx) で、`fetch` だけを差し替えて本物の `auth.js` → `apiFetch()` を通して確認する。認証・セッションまわりの挙動を足したら、ここにも結合テストを足す。
- `useNavigate` などルーターを使うコンポーネントは `MemoryRouter` で包んでテストする。
- `useAuth()` を使うコンポーネントのテスト：
  - 状態遷移も含めて確かめたいとき（画面・ルーティング）は、本物の `AuthProvider` で包み、`vi.mock` で `fetchCurrentUser` / `login` / `logout` を差し替える。起動時の判定が終わるまで画面が出ないので `findBy*` で待つ。
  - 表示の出し分けだけを確かめたいとき（`Header` など）は、`<AuthContext value={...}>` で値を直接渡す。
- Promise の解決で起きる state 更新を「起きないこと」で検証するときは、解決を `act(async () => ...)` で包んでから検証する（包まないと更新前の画面を見て誤って成功する）。
- セッション切れのテスト：
  - API の 401 は、`fetch` を 401 を返すスタブにして本物の `apiFetch()` を `act` 内で呼んで再現する。
  - タブ復帰は `Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })` の後に `visibilitychange` を発火し（下の `dispatchAfterEffects` を使う）、`afterEach` で `delete document.visibilityState` して戻す。
- **`findBy*` の直後に DOM イベント（`visibilitychange` / `online` など）を発火するときは、先に `await act(async () => {})` で保留中の `useEffect` を済ませる**（テスト内の `dispatchAfterEffects()`）。`findBy*` は描画を待つだけで、リスナーを登録する effect の実行までは待たないため、負荷が高いと登録前にイベントが捨てられて不安定になる（実際に 40 回中数回失敗していた）。`render()` 直後は `act` 内なので不要。
- **テスト用の共通ヘルパーは [src/test/helpers.js](src/test/helpers.js)（`deferred()`、`dispatchAfterEffects()`）と [src/test/RouterProbes.jsx](src/test/RouterProbes.jsx)（`<CurrentLocation />`、`<BackButton label />`）にある。テストファイルにコピーせず import する**。関数とコンポーネントを同じ `.jsx` に混ぜると react-refresh のルールに反するのでファイルを分けている。
- 画面遷移・アクセス制御の結合テスト（`App.test.jsx`）では、入力は `user.type()` ではなく `user.click()` + `user.paste()`（テスト内の `fillIn()`）を使う。1 文字ごとに App 全体が再描画され、負荷が高いと 5 秒のタイムアウトを超えるため。入力欄の挙動は各画面のテストで `user.type()` を使って確認する。
- テストのタイムアウト（5 秒）は延ばさない。遅いテストは原因を直す。
- 不安定さの確認は、全体テストを 4 並列 × 5 回（計 20 回）実行して失敗数を数える（1 回の実行では再現しにくい）。
- アンマウント後の state 更新は React が警告もエラーも出さないので、「解除漏れ」は副作用（API が呼ばれた回数など）で検証する。
- タイマーのテスト（自動再試行・カウントダウン）：`vi.useFakeTimers()` + `vi.setSystemTime(0)` で時刻を固定し、`await act(async () => { await vi.advanceTimersByTimeAsync(ms) })` で進めて `getBy*` で確認する。偽のタイマー下では `findBy*` / `waitFor` が待てないので使わない。クリックは `userEvent` ではなく `act` 内の `fireEvent.click`。`afterEach` で `vi.useRealTimers()` に戻す。
- テストを壊して確かめる（ミューテーション確認）ときは、Windows では `git stash` 等の後に作業ツリーの改行が CRLF になっていることがある。複数行を置換するときは `\r?\n` で書き、置換が実際に当たったか差分で確認する。
- Vitest の globals は無効。`describe` / `it` / `expect` / `vi` は `vitest` から明示的に import する（ESLint の globals 設定を変えないため）。
- 要素はロールやラベルで取得する（`getByRole`, `getByLabelText`）。`data-testid` やクラス名には頼らない。
- ユーザー操作は `@testing-library/user-event` の `userEvent.setup()` を使う。
- 文言の検証は部分一致ではなく全文で行う（誤字の再発を検知するため）。
- 修正を入れたら、修正前のコードでテストが失敗することも確認するのが望ましい。

- **E2E（Playwright）**
  - 各テストの `beforeEach` で `resetMock(request)` を呼び、モックを初期状態にする。モックの状態を共有するので `workers: 1` で順に実行する。
  - 失敗したテストの再実行（retries）は 0。不安定さを隠さない。
  - **画面を移動したら、`toHaveURL` だけでなく移動先の見出し等が表示されるまで待ってから操作する**。React Router は URL を先に変え、描画は `startTransition` で遅れて行うため、その間に `getByLabel` が前の画面の同じ名前の入力欄（例：ログイン画面と申請画面の「メールアドレス」）を掴むことがある（手元では通り、CI でだけ落ちた）。
  - 見た目は画像比較ではなく、`getComputedStyle` の値（例：入力エラーの枠が `--color-error` か）で確かめる。画像比較は OS（Windows / CI の Linux）で文字の描画が違い一致しないため。
  - 2 つのタブは `context.newPage()` で作る（同じ context なら Cookie と BroadcastChannel を共有する）。
  - Playwright の fixture 拡張（`test.extend` の `use`）は使わない。React の `use` フックと名前が同じで react-hooks の lint に引っかかる。
  - アクセシビリティは [e2e/a11y.spec.js](e2e/a11y.spec.js) が主要画面をライト・ダークで axe 検査し、重大度 serious / critical の違反を 0 件にする。画面を足したらここにも足す。
- **モック API のテスト**（`dev/mockApi.test.js`）：テスト内で Vite の開発サーバーを `port: 0` で起動し、Node の `fetch` で叩く。テストごとにサーバーを作り直すと、閉じたサーバーと同じポートを新しいサーバーが引き当てたときに `fetch` が古い接続を使い回して `other side closed` で落ちることがある（負荷をかけると 20 回中 5 回）。そのためテスト専用のプラグインで全応答に `Connection: close` を付けている。期限切れの確認は `vi.useFakeTimers({ toFake: ['Date'] })` で Date だけを進める（サーバーも同じプロセスなので効く）。
- **カバレッジ**（`npm run test:coverage`）：最低ラインは設けていない。`App.jsx` や `Layout.jsx` などの分岐率が低く出るのは、React Compiler が加えるメモ化の分岐が数えられるためで、テスト不足ではない。

## 現状と未対応事項

- 認証 API は**仮仕様**。バックエンドが用意できたら仕様を突き合わせる。
- タブを開いたまま操作しない間のセッション切れは、次にタブへ戻るか API を呼ぶまで検知しない（ポーリングなし）。
- 判定エラーの自動再試行は約 1 分（5 回）で止まる。それ以降は手動か `online` イベントでのみ再開する。タブ復帰時の再確認が通信エラーになった場合は状態を変えない。
- パスワード再設定：実際のメール送信・申請回数の制限はバックエンド側の担当（モックはターミナル出力のみ）。パスワード強度は 8 文字以上かだけ見ている。再設定後の自動ログインはしない。

## スキル（.claude/skills/）

繰り返し使う確認手順は、スクリプト付きのスキルにしてある。該当する作業では手順を自前で組み立てずにこれを使う。

- [visual-diff](.claude/skills/visual-diff/SKILL.md)：主要 8 画面をヘッドレス Chrome でライト・ダーク撮影し、変更前後をピクセル比較する。見た目に影響しうる変更（CSS・色・共通コンポーネント・リファクタ）の前に撮る。画面を追加したら `take-screenshots.sh` の `PAGES` にも足す
- [test-robustness](.claude/skills/test-robustness/SKILL.md)：コードを一時的に壊してテストが落ちるか（`mutate.py`、必ず元に戻す）と、全体テストの 4 並列 × 5 回の負荷実行（`stress.sh`）。テストの追加・修正、バグ修正、リファクタ、不安定なテストの調査で使う

## フック（.claude/settings.json）

機械的に確かめられる規約は、Claude Code のフック（スクリプトは [.claude/hooks/](.claude/hooks/)、Node で動く）で自動チェックしている。違反は Claude に返され、その場で直す。

- 登録は `"command": "node"` と `"args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/….mjs"]` の形にしている（シェルを通さず node を直接起動する）。`"node \"$CLAUDE_PROJECT_DIR/…\""` のようにシェルを通すと、Git Bash の無い Windows では PowerShell で動いて `$CLAUDE_PROJECT_DIR` が空になり、スクリプトが見つからない（ガードはすべてのコマンドを止めてしまう）。この形は [.claude/hooks/settings.test.js](.claude/hooks/settings.test.js) で確かめている。`args` に対応していない古い Claude Code ではフックが動かない

- `check-conventions.mjs`（Edit / Write の後）：`index.css` 以外の CSS の 16 進の色（白 `#fff` / `#ffffff` は例外）と `prefers-color-scheme`、`src/` のコード（テスト・`src/test/`・`paths.js` を除く）のパスの直書き（`'/login'` など）を検出する。指摘するパスの一覧は `src/paths.js` を読み込んで `PATHS` の値から作るので、`PATHS` にパスを足せば自動で対象になる（`/` だけの `PATHS.root` は除く）。`paths.js` が無い・読み込めないときはパスの確認だけを飛ばす。`paths.js` は副作用の無い定数だけにしておく（フックが編集のたびに実行するため）
  - コメントの中は見ない。CSS は `/* */` を取り除き（文字列の中の `/*` は除く）、JS は espree（ESLint の字句解析器。直接の依存ではなく eslint と一緒に入る）で字句に分け、文字列・テンプレートリテラル・JSX の属性値だけを見る。正規表現・タグの間の文字も対象外。閉じていない文字列など字句に分けられないファイルはパスを調べない（ESLint のフックが構文エラーを返す）
- `lint-edited-file.mjs`（Edit / Write の後）：編集した `.js` / `.jsx` / `.mjs` に ESLint をかける。全体の `npm run lint` の代わりではない。エラーは止めて直させる（同じファイルの警告も一緒に出る）。警告だけのときは止めず、additional context で伝える（ESLint・`npm run lint`・CI は警告では落ちず、`react-hooks/exhaustive-deps` のように意図して従わないこともあるため）。意図した警告でなければ直す。`eslint.config.js` は `.mjs` にも基本のルールを当て、`.claude/hooks/` には Node のグローバルを与えているので、フックのスクリプト自体も lint される
- `guard-git.mjs`（Bash / PowerShell の前）：`git push` の強制（`--force` / `-f` / `--force-with-lease` / `+refspec`）、リモートのブランチを消す・書き換える push（`--delete` / `-d` / `:branch` / `--mirror` / `--prune`。`main` 以外のブランチも対象）、`git add -f`、`.env*`（見本の `.env.example` は除く）と `.claude/settings.local.json` の `git add` を止める（公開リポジトリのため）。`.env.example` には値を書かず、変数名だけを書く。`git.exe` や `& git …` も対象。どうしても必要なときはユーザーが手で実行する
  - コマンドはシェルと同じように読む：引用符の中、heredoc（`<<EOF` / `<<'EOF'` / `<<-EOF`）と PowerShell の here-string（`@' … '@`）の本文、`#` 以降のコメントはコマンドとして扱わず、区切り（`;` `|` `&` `&&` `||` 改行 `( )`）ごとに**最初の語が git のとき**だけ調べる（`VAR=1` / `env` / `sudo` などの前置きは飛ばす）。コミットメッセージの中で触れただけの操作は止めない
  - 包んだコマンドは中身を取り出して同じように調べる：`sh` / `bash` / `zsh` / `dash` の `-c`（`-lc` なども）、`pwsh` / `powershell` の `-Command`（省略形も）と `-EncodedCommand`（Base64 を戻す）、`cmd /c`、`eval` / `Invoke-Expression` / `iex`。入れ子は 5 段までたどり、それより深いものは中身にかかわらず止める
  - **見ていないもの**（ガードの限界）：git の別名（`git config alias.x 'push -f'` の後の `git x`）、`xargs` / `find -exec`、スクリプトの中身（`sh script.sh`）、`gh` コマンド（`gh repo delete` など）。これらで危険な操作をしないこと
  - `onFailure: "block"` を付けているので、スクリプトが失敗する（起動できない・壊れた入力）と Bash / PowerShell のコマンドがすべて止まる。素通りさせないためだが、止まったら Edit ツールで直す（Bash は使えない）
  - `.env*` は `.gitignore` にも入れてある（`.env.example` だけはコミットできる）。`git add -A` / `git add .` はフックでは止めないので、`.gitignore` が最後の守り
  - 設定ファイルを書き換えた直後の同じ応答内のコマンドには、新しい設定がまだ効いていないことがある。フックの動作確認は応答を分けて行う

**フックのテスト**（`.claude/hooks/*.test.js`）
- フックと同じように node でスクリプトを起動し、標準入力に JSON を渡して、出力と終了コードを確かめる（[.claude/hooks/runHook.js](.claude/hooks/runHook.js)）。スクリプトを変えたら、ここにケースを足す。
- `check-conventions` は一時ディレクトリをプロジェクトに見立てる（`CLAUDE_PROJECT_DIR` を差し替える）。`lint-edited-file` は本物の ESLint と設定を使うので、プロジェクトの中に一時ディレクトリ `.hooktest-*`（gitignore 済み）を作って消す。
- **フックのテストはすべて、通常の `npm run test:run` から外し、`npm run test:hooks` で単独で走らせる**（[vitest.hooks.config.js](vitest.hooks.config.js)、CI では別の手順）。テストのたびに node のプロセスを起動するため。通常のテストと一緒に 4 並列 × 5 回の負荷をかけると、40 個以上のプロセスが 12 スレッドの CPU を取り合い、node の起動に最大 3 秒以上かかって（負荷なしでは約 0.05 秒）5 秒の制限を超えることがあった（3 セットで 4/20・2/20・4/20）。計測では、タイマーの遅れ・空きメモリに異常は無く、テストを走らせずに CPU を使い切るだけでも起動に 3 秒以上かかったので、CPU の取り合いが原因（ウイルス対策ソフトの検査が上乗せされている可能性はある）。分けた後は、通常のテストも `test:hooks` も負荷実行で落ちない。
- ESLint を実際に起動するケースは、さらに `*.eslint.test.js` に分けてある。ESLint の起動に 1.5 秒ほどかかるので、5 件を beforeAll で同時に走らせ、テストでは結果だけを確かめる。
- `test:hooks` はファイルを 1 つずつ順に走らせる（`fileParallelism: false`）。ESLint を同時に起動する beforeAll（制限 10 秒）が、ほかのフックのテストの node の起動と重なると、4 並列 × 5 回の負荷実行で制限を超えることがあった（60 回中 4 回 → 順にしてから 60 回中 0 回）。単独での所要時間は約 9 秒 → 約 16 秒。
- セルフレビューで見つけた既知の問題は `it.fails` で今の（誤った）動きを記録してある。直したらそのテストが落ちるので、`it` に変える。`it.fails` はタイムアウトでも「期待どおり失敗」になるので、時間のかかる処理は beforeAll で済ませ、テストの中では結果を確かめるだけにする。

## 作業の進め方

- 実装前に、変更対象ファイル・変更内容・影響範囲・テスト方法を提示する。
- 変更後は差分を説明する。
- コミット・push はユーザーに依頼されたときだけ行う。
- リモートは GitHub の公開リポジトリ [ftsujikawa/my-react-app-auth](https://github.com/ftsujikawa/my-react-app-auth)（`origin`）。既定ブランチは `main`。
- 公開リポジトリなので、`.env` や鍵などの秘密情報をコミットしない。コミットの作者メールアドレスも公開される。
