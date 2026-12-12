"""2 つのディレクトリの同じ名前の PNG をピクセル単位で比べる（visual-diff スキル）。

使い方:
  python -I diff-screenshots.py <変更前> <変更後> [--diff-dir <差分画像の出力先>]

両方にある画像だけを比べる。違いがあれば、違った範囲（左, 上, 右, 下）を表示し、
--diff-dir を指定すると違うピクセルを赤く塗った画像を書き出す。
終了コード: 0 = すべて一致、1 = 違いあり、2 = 比べる画像が無い
"""
import argparse
import sys
from pathlib import Path

try:
    from PIL import Image, ImageChops
except ImportError:
    sys.exit('PIL が必要です: python -m pip install pillow')

# Windows のコンソールでも日本語が化けないようにする
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('before', type=Path)
    parser.add_argument('after', type=Path)
    parser.add_argument('--diff-dir', type=Path)
    args = parser.parse_args()

    names = sorted(p.name for p in args.before.glob('*.png') if (args.after / p.name).exists())
    only_before = sorted(p.name for p in args.before.glob('*.png') if not (args.after / p.name).exists())
    only_after = sorted(p.name for p in args.after.glob('*.png') if not (args.before / p.name).exists())
    if not names:
        print('比べられる画像がありません（両方のディレクトリに同じ名前の PNG が必要です）')
        return 2

    differing = 0
    for name in names:
        before = Image.open(args.before / name).convert('RGB')
        after = Image.open(args.after / name).convert('RGB')
        if before.size != after.size:
            print(f'{name}: サイズが違う {before.size} → {after.size}')
            differing += 1
            continue
        diff = ImageChops.difference(before, after)
        bbox = diff.getbbox()
        if bbox is None:
            print(f'{name}: identical')
            continue
        differing += 1
        # R・G・B のどれか 1 つでも違うピクセルを 255 にした印。
        # グレースケール変換で作ると、青が 1 違うだけの差（0.114 × 1）が 0 に丸められて消えてしまう
        r, g, b = diff.split()
        mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v else 0)
        changed = mask.histogram()[255]
        print(f'{name}: DIFF 範囲 {bbox}（{changed} ピクセル）')
        if args.diff_dir:
            args.diff_dir.mkdir(parents=True, exist_ok=True)
            highlighted = after.copy()
            highlighted.paste((255, 0, 0), mask=mask)
            highlighted.save(args.diff_dir / name)

    for name in only_before:
        print(f'{name}: 変更後に無い（比較していない）')
    for name in only_after:
        print(f'{name}: 変更前に無い（比較していない）')
    print(f'== {len(names)} 枚中 {differing} 枚に違い')
    if differing and args.diff_dir:
        print(f'差分画像: {args.diff_dir}')
    return 1 if differing else 0


if __name__ == '__main__':
    sys.exit(main())
