---
name: visual-diff
description: my-react-app-auth の主要画面をヘッドレス Chrome でライト・ダークの両方撮影し、変更前後をピクセル単位で比べて、見た目が変わっていないこと（または意図どおりにだけ変わったこと）を確かめる。CSS・色・デザイントークン・レイアウト・共通コンポーネント・クラス名の付け替え・テンプレート由来スタイルの整理など、見た目に影響しうる変更をするときは、ユーザーが「スクショ」「見た目」「ピクセル比較」と言わなくても、変更に取りかかる前に使うこと。「見た目は変えずに」「リファクタ」「CSS の重複をまとめて」「色を変数にして」といった依頼で特に必要。
---

# 見た目の比較（スクリーンショットのピクセル比較）

このリポジトリでは「見た目を変えない」と言える根拠を、変更前後のスクリーンショットの一致で示してきた。
目で見比べると 1px のずれや色の 1 段階の違いを見落とすので、ピクセル単位で機械的に比べる。

付属スクリプト（プロジェクトのルートで実行する）:

- `scripts/take-screenshots.sh <出力ディレクトリ> [画面名,...]` … 開発サーバー（モック API 付き）を起動し、画面ごとにライト・ダークで撮影して終了する
- `scripts/diff-screenshots.py <変更前> <変更後> [--diff-dir <差分画像の出力先>]` … 同じ名前の画像を比べ、違いがあった範囲を表示する（違いがあれば終了コード 1）

撮影する画面は `take-screenshots.sh` の先頭の `PAGES` にある。未ログインの画面、ログイン中の画面（ヘッダーにメールアドレスとログアウト）、判定エラーの画面（自動再試行を使い切った「停止しました」表示）を含む。**画面を追加したら `PAGES` にも足す。**

## 手順

撮影は 1 回 2〜3 分かかる。出力先は作業ツリーの外（スクラッチパッド等）にする。

1. **変更前に撮る**（コードに手を入れる前に）
   ```sh
   sh .claude/skills/visual-diff/scripts/take-screenshots.sh <tmp>/before
   ```
2. **初めて使うとき・撮影対象を変えたときは、同じコードのまま 2 回撮って一致することを確かめる**
   ```sh
   sh .claude/skills/visual-diff/scripts/take-screenshots.sh <tmp>/before2
   python -I .claude/skills/visual-diff/scripts/diff-screenshots.py <tmp>/before <tmp>/before2
   ```
   毎回少しずつ違う画像になる画面があると比較が成り立たない（カウントダウンなど時間で変わる表示は、撮影スクリプトが変わらない状態にしてから撮っている）。
3. **変更する**
4. **変更後に撮って比べる**
   ```sh
   sh .claude/skills/visual-diff/scripts/take-screenshots.sh <tmp>/after
   python -I .claude/skills/visual-diff/scripts/diff-screenshots.py <tmp>/before <tmp>/after --diff-dir <tmp>/diff
   ```
5. **比較が機能していることを確かめる**（「全部一致」は比較が壊れていても出るため）
   色の変数などを一時的にわずかに変え（例：`--color-border` を `#d0d7de` → `#d0d7df`）、1 画面だけ撮って差分が出ることを確認し、すぐ元に戻す。
   ```sh
   sh .claude/skills/visual-diff/scripts/take-screenshots.sh <tmp>/probe login
   python -I .claude/skills/visual-diff/scripts/diff-screenshots.py <tmp>/before <tmp>/probe
   ```
   `probe` には撮った画面しか無いので、比較は共通の画像だけで行われる。

## 結果の読み方と報告

- **全部 identical**：見た目は変わっていない。報告では「何画面 × ライト/ダーク = 何枚が一致」と、手順 5 で差分を検出できたことを書く。
- **差分あり**：`--diff-dir` に、違うピクセルを赤で示した画像が出る。Read ツールで変更前・変更後・差分を見て、意図した変更かを判断する。意図しない差分なら原因を直してから撮り直す。
- 意図して見た目を変えた場合は、差分のあった画面と範囲を報告し、変更後の画像をユーザーに見せる。

## この比較で分からないこと（報告に書く）

- ホバー・フォーカス・送信中・入力エラーなど、操作しないと出ない状態（これらは E2E の `getComputedStyle` の確認や、クラスの対応関係で補う）
- 幅 500px 未満：ヘッドレス Chrome はウィンドウを 500px より狭くできない。`--window-size=360,...` を指定しても 500px で描画され、左端だけが切り取られる
- 実機のスマホ、Chrome 以外のブラウザ

## うまくいかないとき

- **ポートが使用中**：`PORT=5299 sh ...` のように別のポートを指定する（既定は 5199。普段の `npm run dev` の 5173 とは重ならない）
- **ログイン中の画面がログイン画面になる**：スクリプトは一時 HTML（`__visual_diff_login.html`、終了時に必ず削除）で `remember: true` のログインをしてから撮る。モックのパスワードを変えた・ログイン API を変えた場合はスクリプトを直す
- **Chrome が見つからない**：`CHROME=/path/to/chrome sh ...` で指定する
- **`Permission denied` でプロフィールが消せない**：前回の Chrome がまだ終わっていない。スクリプトは撮影ごとに出力先の中に別のプロフィールを作るので、出力先を変えれば影響しない
- **画像比較に PIL が要る**：`python -m pip install pillow`
