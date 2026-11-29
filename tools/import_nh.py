"""把 PDS 的 New Horizons 轨迹表（traj_hae_j2000.tab）并入 js/probe-ephemeris.js。

用法：
    python tools/import_nh.py .nh.tab
"""

import datetime
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EPH = os.path.join(ROOT, "js", "probe-ephemeris.js")
AU_KM = 149597870.7
J2000 = datetime.datetime(2000, 1, 1, 12, tzinfo=datetime.timezone.utc)


def parse_nh(path):
    rows = []
    for line in io.open(path, encoding="utf-8", errors="replace"):
        line = line.strip()
        if not line or line.startswith('"1/'):
            pass
        parts = [p.strip().strip('"') for p in line.split(",")]
        if len(parts) < 6:
            continue
        try:
            iso = parts[1]
            # 字段：MET, UTC, ET(秒), X(AU), Y(AU), Z(AU), ...
            et = float(parts[2])
            x, y, z = float(parts[3]), float(parts[4]), float(parts[5])
        except ValueError:
            continue
        days = et / 86400.0
        rows.append((days, x, y, z))
    return rows


def load_existing():
    src = io.open(EPH, encoding="utf-8").read()
    m = re.search(r"export const PROBE_EPHEMERIS = (\{.*\});", src, re.S)
    return json.loads(m.group(1)) if m else {}


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, ".nh.tab")
    rows = parse_nh(path)
    if len(rows) < 10:
        raise SystemExit("no rows parsed")
    rows.sort(key=lambda r: r[0])
    step_days = rows[1][0] - rows[0][0]
    stride = max(1, round(30 / step_days))  # 约每 30 天取一个点
    picked = rows[::stride]
    xyz = [[round(x, 7), round(y, 7), round(z, 7)] for _, x, y, z in picked]
    vel = [(xyz[-1][i] - xyz[-2][i]) / (step_days * stride) for i in range(3)]
    entry = {
        "t0": round(picked[0][0], 3),
        "step": round(step_days * stride, 6),
        "tEnd": round(picked[-1][0], 3),
        "vel": [round(v, 8) for v in vel],
        "xyz": xyz,
    }
    data = load_existing()
    data["newhorizons"] = entry
    js = "/* 由 tools/gen_probes.py / tools/import_nh.py 生成，勿手改 */\n"
    js += "export const PROBE_EPHEMERIS = " + json.dumps(data, separators=(",", ":")) + ";\n"
    io.open(EPH, "w", encoding="utf-8").write(js)
    print(f"newhorizons: {len(xyz)} samples, {entry['t0']:.0f} → {entry['tEnd']:.0f} d")
    print("wrote", EPH, round(os.path.getsize(EPH) / 1024), "KB")


if __name__ == "__main__":
    main()
