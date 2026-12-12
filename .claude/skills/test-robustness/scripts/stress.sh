#!/bin/sh
# テストを並列 × 繰り返しで走らせ、失敗を集計する（test-robustness スキル）。
#
# 使い方（プロジェクトのルートで）:
#   sh .claude/skills/test-robustness/scripts/stress.sh <出力ディレクトリ>
# 環境変数:
#   ROUNDS   … 繰り返し回数（既定 5）
#   PARALLEL … 同時に走らせる数（既定 4）
#   CMD      … 走らせるコマンド（既定 "npx vitest run"）。E2E は並列にできないので使わない
#
# 各実行のログは <出力ディレクトリ>/r<回>-<番号>.log に残る。
set -u

OUT="${1:?出力ディレクトリを指定してください}"
ROUNDS="${ROUNDS:-5}"
PARALLEL="${PARALLEL:-4}"
CMD="${CMD:-npx vitest run}"

mkdir -p "$OUT"
rm -f "$OUT"/*.log

echo "実行: $CMD を $PARALLEL 並列 × $ROUNDS 回"
round=1
while [ "$round" -le "$ROUNDS" ]; do
  j=1
  while [ "$j" -le "$PARALLEL" ]; do
    sh -c "$CMD" >"$OUT/r$round-$j.log" 2>&1 &
    j=$((j + 1))
  done
  wait
  round=$((round + 1))
done

total=0
failed=0
for f in "$OUT"/*.log; do
  total=$((total + 1))
  # 成功 = 集計行が「Tests  N passed (N)」だけ。失敗があると「Tests  1 failed | 193 passed」になる。
  # 集計行が無い（起動に失敗した等）ログも失敗に数える
  if sed -E 's/\x1b\[[0-9;]*m//g' "$f" | grep -E "^\s*Tests " | grep -q "failed" \
     || ! grep -qE "Tests +[0-9]+ passed" "$f"; then
    failed=$((failed + 1))
  fi
done

echo "失敗した実行: $failed / $total"
if [ "$failed" -gt 0 ]; then
  echo "--- 失敗したテスト（回数）"
  sed -E 's/\x1b\[[0-9;]*m//g' "$OUT"/*.log | grep -E "^\s*(×|✘)" | sed -E 's/ [0-9]+ms$//; s/^\s+//' | sort | uniq -c | sort -rn
  echo "--- エラーの種類（回数）"
  sed -E 's/\x1b\[[0-9;]*m//g' "$OUT"/*.log | grep -E "^\s*[A-Za-z]*Error:" | sed -E 's/^\s+//' | cut -c1-100 | sort | uniq -c | sort -rn | head -10
  echo "ログ: $OUT"
fi
