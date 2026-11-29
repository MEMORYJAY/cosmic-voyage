# -*- coding: utf-8 -*-
"""把 d3-celestial 的真实星表与星座连线压缩成前端可直接用的 JS 数据。

输入（已下载到 star-data/）：
  stars.6.json                —— 依巴谷星表，6 等以上恒星（GeoJSON）
  constellations.lines.json   —— 星座连线（GeoJSON MultiLineString，[ra,dec]）
  constellations.json         —— 星座名称（含中文）
输出：
  js/star-catalog.js          —— window.STAR_CATALOG
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "star-data")
OUT = os.path.join(ROOT, "js", "star-catalog.js")

MAG_LIMIT = 5.1          # 保留到 5.1 等，约 2000 颗
MAX_RANK = 2             # 连线：主要 + 次要星座（46 个）
LABEL_RANK = 1           # 默认只标注主要星座，避免拥挤

# 数据里的中文是繁体，转成简体以统一界面用字
TRAD2SIMP = str.maketrans({
    "獵": "猎", "鷹": "鹰", "寶": "宝", "魚": "鱼", "鯨": "鲸", "馬": "马",
    "龍": "龙", "蠍": "蝎", "獅": "狮", "雙": "双", "鴉": "鸦", "圓": "圆",
    "規": "规", "顯": "显", "鏡": "镜", "蒼": "苍", "蠅": "蝇", "極": "极",
    "鶴": "鹤", "時": "时", "鐘": "钟", "長": "长", "髮": "发", "劍": "剑",
    "蜒": "蜓", "獨": "独", "鶴": "鹤", "電": "电", "蠅": "蝇",
    "鵝": "鹅", "戶": "户", "飛": "飞", "處": "处",
})


def load(name):
    with open(os.path.join(SRC, name), encoding="utf-8") as fh:
        return json.load(fh)


def main():
    stars_doc = load("stars.6.json")
    lines_doc = load("constellations.lines.json")
    names_doc = load("constellations.json")

    # ---------- 星星 ----------
    stars = []
    for feat in stars_doc["features"]:
        mag = feat["properties"].get("mag")
        if mag is None or mag > MAG_LIMIT:
            continue
        ra, dec = feat["geometry"]["coordinates"]
        bv = float(feat["properties"].get("bv") or 0.6)
        stars.append([round(ra, 3), round(dec, 3), round(mag, 2), round(bv, 2)])
    stars.sort(key=lambda s: s[2])

    # ---------- 星座名称 ----------
    names = {}
    for feat in names_doc["features"]:
        p = feat["properties"]
        zh = (p.get("zh") or p.get("name") or feat["id"]).translate(TRAD2SIMP)
        names[feat["id"]] = {
            "zh": zh,
            "en": p.get("en") or p.get("name") or feat["id"],
        }

    # ---------- 连线 ----------
    constellations = []
    for feat in lines_doc["features"]:
        cid = feat["id"]
        rank = int((feat.get("properties") or {}).get("rank") or 99)
        if rank > MAX_RANK:
            continue
        lines = []
        lats, lons = [], []
        for seg in feat["geometry"]["coordinates"]:
            for i in range(len(seg) - 1):
                a, b = seg[i], seg[i + 1]
                lines.append([round(a[0], 2), round(a[1], 2), round(b[0], 2), round(b[1], 2)])
                lats += [a[0], b[0]]
                lons += [a[1], b[1]]
        if not lines:
            continue
        info = names.get(cid, {"zh": cid, "en": cid})
        # 标签位置：用单位向量求平均，避免经度 0/360 处出错
        sx = sum(math.cos(math.radians(la)) * math.cos(math.radians(lo)) for la, lo in zip(lats, lons))
        sy = sum(math.sin(math.radians(la)) * math.cos(math.radians(lo)) for la, lo in zip(lats, lons))
        sz = sum(math.sin(math.radians(lo)) for lo in lons)
        clen = math.sqrt(sx * sx + sy * sy + sz * sz) or 1.0
        ra_c = math.degrees(math.atan2(sy, sx)) % 360
        dec_c = math.degrees(math.asin(max(-1, min(1, sz / clen))))
        # 标签放在质心方向上，稍微往赤道方向收一点，避免被银河带淹没
        constellations.append({
            "id": cid,
            "zh": info["zh"],
            "en": info["en"],
            "rank": rank,
            "label": rank <= LABEL_RANK,
            "center": [round(ra_c, 2), round(dec_c, 2)],
            "lines": lines,
        })

    constellations.sort(key=lambda c: c["id"])

    data = {
        "stars": stars,
        "constellations": constellations,
        "meta": {
            "source": "d3-celestial (Hipparcos, GeoJSON) — BSD-3-Clause",
            "magLimit": MAG_LIMIT,
        },
    }

    payload = "window.STAR_CATALOG=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write("// 自动生成：tools/build_stars.py —— 数据来自 d3-celestial / Hipparcos\n")
        fh.write(payload)

    print("stars:", len(stars))
    print("constellations:", len(constellations))
    print("wrote", OUT, "%.1f KB" % (os.path.getsize(OUT) / 1024))


if __name__ == "__main__":
    main()
