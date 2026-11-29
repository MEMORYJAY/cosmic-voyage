"""生成 js/probe-ephemeris.js。

数据来源优先级：
  1) JPL Horizons（https://ssd.jpl.nasa.gov/api/horizons.api，需要能访问 JPL）
  2) GitHub 上公开的 Horizons 导出（m-kunugi/gnuplot 的 NASA/data/*.csv，通过 GitHub API 读取）

输出格式：
  { probeId: { t0, step, xyz: [[x,y,z]...], vel: [vx,vy,vz], tEnd } }
  xyz 为日心黄道坐标（AU，ICRF/J2000 参考系），vel 为最后一段的日均速度（AU/天），
  tEnd 为最后一个采样点（自 J2000 起的天数）。超出采样范围时按直线外推。
"""

import base64
import io
import json
import os
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "probe-ephemeris.js")

HORIZONS = {
    "voyager1": {"id": "-31", "start": "1977-09-06", "stop": "2035-01-01", "step": "60 d"},
    "voyager2": {"id": "-32", "start": "1977-08-21", "stop": "2035-01-01", "step": "60 d"},
    "newhorizons": {"id": "-98", "start": "2006-01-20", "stop": "2035-01-01", "step": "60 d"},
}

GITHUB_MIRROR = {
    "voyager1": ("m-kunugi/gnuplot", "NASA/data/Voyager1.csv"),
    "voyager2": ("m-kunugi/gnuplot", "NASA/data/Voyager2.csv"),
}


def github_get(repo, path, token=None):
    url = f"https://api.github.com/repos/{repo}/contents/{path}"
    headers = {"User-Agent": "cosmic-voyage/1.0", "Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"token {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.loads(r.read())
    return base64.b64decode(data["content"]).decode("utf-8", "replace")


def fetch_horizons(target, start, stop, step):
    params = {
        "format": "text", "COMMAND": f"'{target}'", "OBJ_DATA": "'NO'", "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@10'", "START_TIME": f"'{start}'",
        "STOP_TIME": f"'{stop}'", "STEP_SIZE": f"'{step}'", "VEC_TABLE": "'2'",
        "OUT_UNITS": "'AU-D'", "REF_PLANE": "'ECLIPTIC'", "CSV_FORMAT": "'YES'",
    }
    url = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(params, safe="'@%")
    req = urllib.request.Request(url, headers={"User-Agent": "cosmic-voyage/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read().decode("utf-8", "replace")


def parse_csv(text):
    rows = []
    in_data = False
    for line in text.splitlines():
        if line.startswith("$$SOE"):
            in_data = True
            continue
        if line.startswith("$$EOE"):
            break
        if not in_data or not line.strip():
            continue
        parts = [p.strip() for p in line.split(",")]
        try:
            jd = float(parts[0])
            x, y, z = float(parts[2]), float(parts[3]), float(parts[4])
        except (ValueError, IndexError):
            continue
        rows.append((jd, x, y, z))
    return rows


def build(name, rows):
    if len(rows) < 3:
        return None
    days0 = rows[0][0] - 2451545.0
    step = (rows[-1][0] - rows[0][0]) / (len(rows) - 1)
    xyz = [[round(x, 7), round(y, 7), round(z, 7)] for _, x, y, z in rows]
    vel = [(xyz[-1][i] - xyz[-2][i]) / step for i in range(3)]
    return {
        "t0": round(days0, 3),
        "step": round(step, 6),
        "tEnd": round(days0 + step * (len(xyz) - 1), 3),
        "vel": [round(v, 8) for v in vel],
        "xyz": xyz,
    }


def main():
    out = {}
    for name, cfg in HORIZONS.items():
        rows = None
        try:
            print("horizons:", name)
            rows = parse_csv(fetch_horizons(cfg["id"], cfg["start"], cfg["stop"], cfg["step"]))
        except Exception as e:  # noqa: BLE001
            print("  horizons failed:", type(e).__name__)
        if not rows and name in GITHUB_MIRROR:
            repo, path = GITHUB_MIRROR[name]
            print("  mirror:", repo, path)
            rows = parse_csv(github_get(repo, path))
        if not rows:
            print("  skipped (no data)")
            continue
        entry = build(name, rows)
        if entry:
            out[name] = entry
            print(f"  {len(entry['xyz'])} samples, {entry['t0']:.0f} → {entry['tEnd']:.0f} d")

    js = "/* 由 tools/gen_probes.py 生成（JPL Horizons / 公开镜像），勿手改 */\n"
    js += "export const PROBE_EPHEMERIS = " + json.dumps(out, separators=(",", ":")) + ";\n"
    io.open(OUT, "w", encoding="utf-8").write(js)
    print("wrote", OUT, round(os.path.getsize(OUT) / 1024), "KB")


if __name__ == "__main__":
    main()
