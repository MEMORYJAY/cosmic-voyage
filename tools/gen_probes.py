"""从 JPL Horizons 拉取探测器日心状态矢量，生成 js/probe-ephemeris.js。

用法（需要能访问 ssd.jpl.nasa.gov）：
    python tools/gen_probes.py

Horizons 目标编号：
    -31  Voyager 1
    -32  Voyager 2
    -98  New Horizons
    -96  Parker Solar Probe（如需）
"""

import datetime
import io
import json
import os
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "probe-ephemeris.js")

PROBES = {
    "voyager1": {"id": "-31", "start": "1977-09-06", "stop": "2035-01-01", "step": "60 d"},
    "voyager2": {"id": "-32", "start": "1977-08-21", "stop": "2035-01-01", "step": "60 d"},
    "newhorizons": {"id": "-98", "start": "2006-01-20", "stop": "2035-01-01", "step": "60 d"},
}

J2000 = datetime.datetime(2000, 1, 1, 12, tzinfo=datetime.timezone.utc)


def fetch(target, start, stop, step):
    params = {
        "format": "text",
        "COMMAND": f"'{target}'",
        "OBJ_DATA": "'NO'",
        "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'VECTORS'",
        "CENTER": "'500@10'",
        "START_TIME": f"'{start}'",
        "STOP_TIME": f"'{stop}'",
        "STEP_SIZE": f"'{step}'",
        "VEC_TABLE": "'2'",
        "OUT_UNITS": "'AU-D'",
        "REF_PLANE": "'ECLIPTIC'",
        "CSV_FORMAT": "'YES'",
    }
    url = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(params, safe="'@%")
    req = urllib.request.Request(url, headers={"User-Agent": "cosmic-voyage/1.0 (educational)"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read().decode("utf-8", "replace")


def parse_vectors(text):
    """解析 Horizons CSV：输出 [JD, X, Y, Z]（AU）。"""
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


def main():
    out = {}
    for name, cfg in PROBES.items():
        print("fetch", name, cfg["id"])
        text = fetch(cfg["id"], cfg["start"], cfg["stop"], cfg["step"])
        rows = parse_vectors(text)
        if len(rows) < 2:
            print("  skipped: no rows")
            time.sleep(1)
            continue
        days0 = rows[0][0] - 2451545.0
        step_days = (rows[1][0] - rows[0][0])
        out[name] = {
            "t0": round(days0, 3),
            "step": round(step_days, 3),
            "xyz": [[round(x, 6), round(y, 6), round(z, 6)] for _, x, y, z in rows],
        }
        print(f"  {len(rows)} samples, step {step_days:.1f} d")
        time.sleep(1)

    js = "/* 由 tools/gen_probes.py 从 JPL Horizons 生成，勿手改 */\n"
    js += "export const PROBE_EPHEMERIS = " + json.dumps(out, separators=(",", ":")) + ";\n"
    io.open(OUT, "w", encoding="utf-8").write(js)
    print("wrote", OUT, round(os.path.getsize(OUT) / 1024), "KB")


if __name__ == "__main__":
    main()
