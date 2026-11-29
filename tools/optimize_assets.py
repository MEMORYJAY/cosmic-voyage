"""把 js/assets.js 里的贴图重新编码为 WebP（体积约减半，手机首屏更快）。

用法：
  python tools/optimize_assets.py            # 写入
  python tools/optimize_assets.py --dry-run  # 只统计

策略：
  * 最常被放大观看的贴图保留 2048 宽（earth_day / jupiter / saturn / milkyway），sun 保留 1536
  * 其余降到 1024 宽
  * WebP quality 84，细节丰富的几张单独提到 86~88
  * 少数噪点贴图 WebP 反而更大时，保留原 JPEG
"""

import base64
import io
import os
import re
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "js", "assets.js")

TARGET_WIDTH = {
    "earth_day": 2048,
    "jupiter": 2048,
    "saturn": 2048,
    "milkyway": 2048,
    "sun": 1536,
    "saturn_ring": 1024,
}
DEFAULT_WIDTH = 1024
QUALITY = 84
QUALITY_BY_KEY = {
    "earth_day": 88,
    "jupiter": 88,
    "saturn": 88,
    "sun": 88,
    "milkyway": 86,
    "mars": 86,
}

LINE_RE = re.compile(r'^(\s{2})(\w+)(:\s*")([A-Za-z0-9+/=]+)("\s*,?\s*)$')


def encode(key, b64):
    raw = base64.b64decode(b64)
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = img.size
    target = TARGET_WIDTH.get(key, DEFAULT_WIDTH)
    if w > target:
        img = img.resize((target, max(1, round(h * target / w))), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=QUALITY_BY_KEY.get(key, QUALITY), method=6)
    return base64.b64encode(buf.getvalue()).decode("ascii"), len(raw), len(buf.getvalue()), img.size


def main():
    dry = "--dry-run" in sys.argv
    src = open(ASSETS, encoding="utf-8").read()
    lines = src.split("\n")
    old_total = new_total = 0
    for i, line in enumerate(lines):
        m = LINE_RE.match(line)
        if not m:
            continue
        indent, key, mid, b64, tail = m.groups()
        new_b64, old_len, new_len, size = encode(key, b64)
        old_total += old_len
        if new_len >= old_len * 0.98:
            print(f"{key:14s} {size[0]:5d}x{size[1]:<4d} {old_len/1024:7.0f}KB -> 保留 JPEG")
            new_total += old_len
            continue
        print(f"{key:14s} {size[0]:5d}x{size[1]:<4d} {old_len/1024:7.0f}KB -> {new_len/1024:6.0f}KB")
        new_total += new_len
        if not dry:
            lines[i] = f'{indent}{key}{mid}{new_b64}{tail}'

    print(f"\n合计 {old_total/1048576:.2f} MB -> {new_total/1048576:.2f} MB "
          f"（{100 * (1 - new_total / max(1, old_total)):.0f}% 更小）")
    if dry:
        print("dry-run，未写入")
        return
    open(ASSETS, "w", encoding="utf-8").write("\n".join(lines))
    print("已写入", ASSETS, f"{os.path.getsize(ASSETS)/1048576:.2f} MB")


if __name__ == "__main__":
    main()
