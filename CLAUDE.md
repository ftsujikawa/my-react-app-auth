# CLAUDE.md

Vite + React の学習用アプリ。JavaScript（JSX）のみで、TypeScript は使っていない。

## 技術スタック

- React 19（`react-dom/client` の `createRoot`、`<StrictMode>` あり）
- Vite 7 + `@vitejs/plugin-react`
- **React Compiler 有効**（`babel-plugin-react-compiler`、[vite.config.js](vite.config.js)）
- React Router 7（`react-router` パッケージ、宣言的モード：`<BrowserRouter>` + `<Routes>`）
- ESLint 9（flat config、[eslint.config.js](eslint.config.js)）
- テスト：Vitest 5 + jsdom + Testing Library（react / jest-dom / user-event）

## コマンド

```sh
npm run dev       # 開発サーバー（http://localhost:5173）。/api はモック API が応答する
npm run build     # 本番ビルド（dist/ に出力）
npm run preview   # ビルド結果の確認
npm run lint      # ESLint
npm test          # Vitest（ウォッチモード）
npm run test:run  # Vitest を 1 回だけ実行
```

変更後は `npm run lint` と `npm run test:run` を通すこと。ビルド確認で作った `dist/` は gitignore 済み。

## ディレクトリ構成

```
index.html            # エントリー HTML（#root に /src/main.jsx を読み込む）
src/
  main.jsx            # ルート描画。<BrowserRouter> で <App /> を包む
  App.jsx             # ルート定義（<Routes>）。Router 本体は持たない
  App.test.jsx        # ルーティングのテスト（MemoryRouter を使用）
  App.css             # 未使用（テンプレート由来）
  index.css           # グローバルスタイル（色・フォント・ボタン等。レイアウトは持たない）
  setupTests.js       # Vitest のセットアップ（jest-dom matcher と cleanup）
  api/
    auth.js           # 認証 API クライアント（login()、AuthError）
    auth.test.js
  components/
    Layout.jsx        # 全ページ共通の枠（Header + <Outlet>）。ヘッダー下の領域で中央寄せ
    Layout.css
    Header.jsx        # ヘッダーのナビゲーション（NavLink）
    Header.css
    Header.test.jsx
  pages/
    LoginPage.jsx     # ログイン画面（バリデーション → login() → 成功で /window-size へ）
    LoginPage.css     # ログイン画面専用スタイル
    LoginPage.test.jsx
    WindowSizePage.jsx       # ウィンドウサイズ表示
    WindowSizePage.test.jsx
    NotFoundPage.jsx  # 404 ページ
dev/
  mockApi.js          # 開発サーバー専用のモック API（Vite プラグイン。本番ビルドには入らない）
public/               # そのまま配信される静的ファイル
```

画面単位のコンポーネントは `src/pages/`、複数画面で使う部品（レイアウト、ヘッダー等）は `src/components/`、API 呼び出しは `src/api/` に置き、CSS とテストを同じディレクトリに並べる。コンポーネントから `fetch` を直接呼ばない。

## API

認証は **Cookie 方式**：サーバーが HttpOnly のセッション Cookie を発行し、フロントはトークンを保持しない。`fetch` には `credentials: 'include'` を付ける。API は同一オリジンの `/api` 配下を呼ぶ（CORS 不要）。

**仮仕様**（バックエンド未実装。確定したらここと `src/api/` / `dev/mockApi.js` を合わせて更新する）

| | |
|---|---|
| リクエスト | `POST /api/auth/login`、JSON `{ email, password, remember }` |
| 成功 | `200` `{ user: { id, email } }` + `Set-Cookie`（`remember: true` なら永続 Cookie） |
| 認証失敗 | `401` `{ message }` |

`login()` は失敗時に `AuthError` を投げ、`kind` が `invalid_credentials`（401）/ `network`（通信失敗）/ `server`（その他）のどれかになる。画面に出す文言への変換は `LoginPage` 側で行う。

**開発中の API の切り替え**
- 既定：`npm run dev` で [dev/mockApi.js](dev/mockApi.js) のモックが応答する。テスト用アカウントは `user@example.com` / `password123`（応答は 500ms 遅延）。
- 本物の API：`.env.local` に `API_PROXY_TARGET=http://localhost:8080` のように書くと、モックの代わりに `/api` をそこへ転送する。`VITE_` 接頭辞を付けないのはクライアントに公開しないため。
- `npm run preview` にはモックも転送もないので `/api` は 404 になる。
- 本番では同一オリジンの `/api` に API がある前提。

## ルーティング

| パス | 画面 |
|---|---|
| `/` | `/login` へリダイレクト（`<Navigate replace>`） |
| `/login` | `LoginPage` |
| `/window-size` | `WindowSizePage` |
| `*` | `NotFoundPage` |

- 上記はすべてレイアウトルート（`<Route element={<Layout />}>`）の子で、どのページにもヘッダーが出る。
- 画面を追加したら [src/App.jsx](src/App.jsx) にルートを足し、[src/App.test.jsx](src/App.test.jsx) にテストを追加する。ヘッダーに載せる場合は [src/components/Header.jsx](src/components/Header.jsx) にも `<NavLink>` を足す。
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
- CSS：コンポーネント専用の CSS ファイルを作り、BEM 風のクラス名（例 `login__input`）で他と衝突させない。色は CSS 変数で定義し、`prefers-color-scheme: dark` で切り替える。
- アクセシビリティ：入力欄は `<label htmlFor>` で関連付け、エラー時は `aria-invalid` と `aria-describedby` を付ける。

## テストの書き方

- テストファイルは対象と同じディレクトリに `*.test.jsx`（JSX を含まないものは `*.test.js`）で置く。
- API クライアントのテストは `vi.stubGlobal('fetch', ...)` で fetch を差し替える。画面のテストでは `vi.mock('../api/auth.js', ...)` で API 関数ごと差し替え、通信には触れない。
- `useNavigate` などルーターを使うコンポーネントは `MemoryRouter` で包んでテストする。
- Vitest の globals は無効。`describe` / `it` / `expect` / `vi` は `vitest` から明示的に import する（ESLint の globals 設定を変えないため）。
- 要素はロールやラベルで取得する（`getByRole`, `getByLabelText`）。`data-testid` やクラス名には頼らない。
- ユーザー操作は `@testing-library/user-event` の `userEvent.setup()` を使う。
- 文言の検証は部分一致ではなく全文で行う（誤字の再発を検知するため）。
- 修正を入れたら、修正前のコードでテストが失敗することも確認するのが望ましい。

## 現状と未対応事項

- ログイン API は**仮仕様**。バックエンドが用意できたら仕様を突き合わせる。
- ログイン状態をアプリ全体で保持していない。Cookie 方式のためリロード後にログイン中か判定するには `/api/auth/me` のような API が必要。
- ログイン必須ルートの保護、ログイン状態に応じたヘッダー表示の出し分け、ログアウトは未実装（上記が前提）。
- 「パスワードをお忘れですか？」のリンク先は未実装（`href="#"`）。

## 作業の進め方

- 実装前に、変更対象ファイル・変更内容・影響範囲・テスト方法を提示する。
- 変更後は差分を説明する。
- コミットはユーザーに依頼されたときだけ行う。リモートは未設定。
