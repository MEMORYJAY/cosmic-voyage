# -*- coding: utf-8 -*-
"""只重做银河全景贴图：轻微模糊 + 高质量重编码，替换 assets.js 里的 milkyway 条目。

原图非常暗（均值 1.7/255），前端会用 gamma 提升，低质量的 JPEG 块效应会被放大，
所以这里改用 q=94 重编码，并做一次极轻微的高斯模糊来打散 8x8 块。
"""
import base64
import io
import os
import re

from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tex_raw", "2k_stars_milky_way.jpg")
ASSETS = os.path.join(ROOT, "js", "assets.js")


def main():
    img = Image.open(SRC).convert("RGB")
    # 轻微模糊：只为了压掉 JPEG 块，不损失多少细节
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=94, optimize=True, progressive=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    src = open(ASSETS, encoding="utf-8").read()
    new_src, n = re.subn(r'milkyway: "[^"]*"', 'milkyway: "%s"' % b64, src, count=1)
    if n != 1:
        raise SystemExit("未找到 milkyway 条目")
    with open(ASSETS, "w", encoding="utf-8") as fh:
        fh.write(new_src)
    print("milkyway re-encoded: %.1f KB (assets %.2f MB)" % (
        len(b64) / 1024, os.path.getsize(ASSETS) / 1048576))


if __name__ == "__main__":
    main()
