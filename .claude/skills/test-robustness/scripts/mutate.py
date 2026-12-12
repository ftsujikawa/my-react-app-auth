"""ファイルの 1 か所を一時的に書き換えてテストを走らせ、必ず元に戻す（test-robustness スキル）。

使い方（プロジェクトのルートで）:
  python -I mutate.py --file <パス> --old <置き換える文字列> --new <置き換え後> \
      [--label <説明>] [--cmd "npx vitest run"]

- --old はファイル内でちょうど 1 か所に一致しなければならない（CRLF のファイルでも LF で書けば一致する）
- テストの結果に関係なく元のバイト列に戻し、戻ったことを確認する
終了コード: 0 = 検知できた（テストが失敗した） / 1 = 検知できなかった（全部通った） / 2 = 置換できなかった等
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

# Windows のコンソールでも日本語が化けないようにする
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

ANSI = re.compile(r'\x1b\[[0-9;]*m')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--file', required=True, type=Path)
    parser.add_argument('--old', required=True)
    parser.add_argument('--new', required=True)
    parser.add_argument('--label', default='')
    parser.add_argument('--cmd', default='npx vitest run')
    args = parser.parse_args()

    original = args.file.read_bytes()
    text = original.decode('utf-8')
    crlf = '\r\n' in text
    work = text.replace('\r\n', '\n')
    old = args.old.replace('\r\n', '\n')
    new = args.new.replace('\r\n', '\n')

    count = work.count(old)
    label = args.label or f'{args.file}: {old.strip()[:60]!r} → {new.strip()[:60]!r}'
    print(f'== {label}')
    if count != 1:
        print(f'置換できません: --old が {count} か所に一致しました（ちょうど 1 か所である必要があります）')
        return 2

    mutated = work.replace(old, new, 1)
    if crlf:
        mutated = mutated.replace('\n', '\r\n')
    changed_lines = sum(1 for a, b in zip(work.split('\n'), mutated.replace('\r\n', '\n').split('\n')) if a != b)

    try:
        args.file.write_bytes(mutated.encode('utf-8'))
        print(f'書き換えた行: {changed_lines}（改行: {"CRLF" if crlf else "LF"}）')
        result = subprocess.run(args.cmd, shell=True, capture_output=True)
    finally:
        args.file.write_bytes(original)

    restored = args.file.read_bytes() == original
    output = ANSI.sub('', (result.stdout + result.stderr).decode('utf-8', errors='replace'))
    failed = sorted({line.strip() for line in output.splitlines() if line.strip().startswith(('×', '✘'))})
    # 集計行だけを拾う（Vitest: "Tests  1 failed | 280 passed (281)"、Playwright: "26 passed (49.6s)" / "1 failed"）
    summary = [
        line.strip()
        for line in output.splitlines()
        if re.match(r'(Test Files|Tests)\s+\d+|\d+ (passed|failed|flaky)\b', line.strip())
    ]

    for line in failed[:20]:
        print(f'  {line}')
    if len(failed) > 20:
        print(f'  …ほか {len(failed) - 20} 件')
    for line in summary[-2:]:
        print(f'  {line}')
    print(f'元に戻した: {"OK（バイト単位で一致）" if restored else "NG — 手で確認してください"}')

    if not restored:
        return 2
    if result.returncode != 0:
        print('→ 検知できた（テストが失敗した）')
        return 0
    print('→ 検知できなかった（テストはすべて通った）')
    return 1


if __name__ == '__main__':
    sys.exit(main())
