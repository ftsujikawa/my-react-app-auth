#!/bin/sh
# 主要画面をヘッドレス Chrome でライト・ダークの両方撮影する（visual-diff スキル）。
#
# 使い方（プロジェクトのルートで）:
#   sh .claude/skills/visual-diff/scripts/take-screenshots.sh <出力ディレクトリ> [画面名,画面名,...]
# 環境変数:
#   PORT   … 開発サーバーのポート（既定 5199）
#   CHROME … Chrome / Chromium の実行ファイル（未指定なら代表的な場所を探す）
#
# 出力: <出力ディレクトリ>/<画面名>-light.png, <画面名>-dark.png
set -u

OUT="${1:?出力ディレクトリを指定してください}"
ONLY="${2:-}"
PORT="${PORT:-5199}"
BASE="http://localhost:$PORT"
WIDTH=1280
HEIGHT=720
LOGIN_HTML="__visual_diff_login.html"

# 撮影する画面: 名前:パス:プロフィール:待ち時間(ms)
#   プロフィール anon=未ログイン、auth=ログイン済み、err=ログイン状態の判定エラー
#   err の待ち時間は、自動再試行（約 1 分）を使い切って表示が止まるまで待つため長い
PAGES="
login:/login:anon:5000
forgot:/forgot-password:anon:5000
reset:/reset-password?token=x:anon:5000
reset-missing:/reset-password:anon:5000
notfound-anon:/no-such-page:anon:5000
windowsize:/window-size:auth:5000
notfound-auth:/no-such-page:auth:5000
session-error:/window-size:err:90000
"

# ---- Chrome を探す ----
if [ -z "${CHROME:-}" ]; then
  for c in \
    "/c/Program Files/Google/Chrome/Application/chrome.exe" \
    "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "$(command -v google-chrome 2>/dev/null)" \
    "$(command -v chromium 2>/dev/null)" \
    "$(command -v chromium-browser 2>/dev/null)"; do
    if [ -n "$c" ] && [ -x "$c" ]; then CHROME="$c"; break; fi
  done
fi
[ -n "${CHROME:-}" ] || { echo "Chrome が見つかりません。CHROME=... で指定してください" >&2; exit 2; }

mkdir -p "$OUT"
OUT_ABS="$(cd "$OUT" && pwd)"
PROFILES="$OUT_ABS/.chrome-profiles"
rm -f "$OUT_ABS"/*.png

# ---- 開発サーバー ----
stop_server() {
  if command -v taskkill >/dev/null 2>&1; then
    PID=$(netstat -ano | grep ":$PORT " | grep LISTENING | awk '{print $NF}' | head -1)
    [ -n "$PID" ] && taskkill //PID "$PID" //F //T >/dev/null 2>&1
  else
    PID=$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | head -1)
    [ -n "$PID" ] && kill "$PID" 2>/dev/null
  fi
  sleep 1
}
cleanup() {
  rm -f "$LOGIN_HTML"
  stop_server
}
trap cleanup EXIT INT TERM

if curl -s -o /dev/null "$BASE/"; then
  echo "ポート $PORT は既に使われています。PORT=... で別のポートを指定してください" >&2
  trap - EXIT INT TERM
  exit 2
fi
# 必ずモック API を使う（本物の API への転送・失敗の注入はしない）
(API_PROXY_TARGET= MOCK_ME_FAILURES= MOCK_SESSION_TTL_SECONDS= npx vite --port "$PORT" --strictPort >"$OUT_ABS/.vite.log" 2>&1 &)
for _ in $(seq 1 60); do curl -s -o /dev/null "$BASE/" && break; sleep 0.5; done
curl -s -o /dev/null "$BASE/" || { echo "開発サーバーが起動しません（$OUT_ABS/.vite.log）" >&2; exit 2; }
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/__mock/reset"

chrome() { # プロフィール 追加の引数...
  profile="$1"; shift
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --no-first-run \
    --user-data-dir="$PROFILES/$profile" "$@" >/dev/null 2>&1
}

wanted() { # 画面名
  [ -z "$ONLY" ] && return 0
  case ",$ONLY," in *",$1,"*) return 0 ;; esac
  return 1
}

# ---- ログイン済みのプロフィールを作る（remember: true の永続 Cookie）----
if echo "$PAGES" | grep -q ":auth:"; then
  cat >"$LOGIN_HTML" <<'HTML'
<!doctype html><script>fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({email:'user@example.com',password:'password123',remember:true})}).then(r=>document.title='login '+r.status)</script>
HTML
  chrome auth --virtual-time-budget=5000 --dump-dom "$BASE/$LOGIN_HTML" >/dev/null
  rm -f "$LOGIN_HTML"
  if ! "$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILES/auth" \
       --virtual-time-budget=5000 --dump-dom "$BASE/window-size" 2>/dev/null | grep -q "ログアウト"; then
    echo "警告: ログイン済みのプロフィールを作れませんでした（ログイン中の画面がログイン画面になります）" >&2
  fi
fi

# ---- 撮影 ----
count=0
for entry in $PAGES; do
  name=$(echo "$entry" | cut -d: -f1)
  path=$(echo "$entry" | cut -d: -f2)
  profile=$(echo "$entry" | cut -d: -f3)
  budget=$(echo "$entry" | cut -d: -f4)
  wanted "$name" || continue
  if [ "$profile" = "err" ]; then
    curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{"meFailures":1000}' "$BASE/__mock/reset"
  fi
  for scheme in light:1 dark:0; do
    chrome "$profile" --window-size="$WIDTH,$HEIGHT" --virtual-time-budget="$budget" \
      --blink-settings=preferredColorScheme="${scheme#*:}" \
      --screenshot="$OUT_ABS/$name-${scheme%%:*}.png" "$BASE$path"
    count=$((count + 1))
  done
  if [ "$profile" = "err" ]; then
    curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/__mock/reset"
  fi
done

echo "撮影: $count 枚 → $OUT_ABS"
