/* ==================================================================
 *  日食 / 月食预测（简化星历，基于 Meeus《天文算法》第 49 章的朔望公式）
 *  精度：朔望时刻约 ±1 分钟；食的判定按月球黄纬阈值，可能漏掉极小的偏食
 * ================================================================== */

const RAD = Math.PI / 180;
const SYNODIC = 29.530588861;

/** k 为朔望序号：整数=新月，+0.5=满月（这里直接把 k 取整 + full 标志） */
export function phaseJD(k, full) {
  const T = k / 1236.85;
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const jde = 2451550.09766 + SYNODIC * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = (2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3) * RAD;
  const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4) * RAD;
  const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4) * RAD;
  const Om = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * RAD;

  const t1 = -0.4072 * Math.sin(Mp) + 0.17241 * E * Math.sin(M)
    + 0.01608 * Math.sin(2 * Mp) + 0.01039 * Math.sin(2 * F)
    + 0.00739 * E * Math.sin(Mp - M) - 0.00514 * E * Math.sin(Mp + M)
    + 0.00208 * E * E * Math.sin(2 * M)
    - 0.00111 * Math.sin(Mp - 2 * F) - 0.00057 * Math.sin(Mp + 2 * F)
    + 0.00056 * E * Math.sin(2 * Mp + M) - 0.00042 * Math.sin(3 * Mp)
    + 0.00042 * E * Math.sin(M + 2 * F) + 0.00038 * E * Math.sin(M - 2 * F)
    - 0.00024 * E * Math.sin(2 * Mp - M) - 0.00017 * Math.sin(Om)
    - 0.00007 * Math.sin(Mp + 2 * M) + 0.00004 * Math.sin(2 * Mp - 2 * F)
    + 0.00004 * Math.sin(3 * M) + 0.00003 * Math.sin(Mp + M - 2 * F)
    + 0.00003 * Math.sin(2 * Mp + 2 * F) - 0.00003 * Math.sin(Mp + M + 2 * F)
    + 0.00003 * Math.sin(Mp - M + 2 * F) - 0.00002 * Math.sin(Mp - M - 2 * F)
    - 0.00002 * Math.sin(3 * Mp + M) + 0.00002 * Math.sin(4 * Mp);

  const fullCorr = full ? (0.17302 - 0.17241) * E * Math.sin(M) + (0.01614 - 0.01608) * Math.sin(2 * Mp)
    + (0.01043 - 0.01039) * Math.sin(2 * F) + (0.00734 - 0.00739) * E * Math.sin(Mp - M)
    - (0.00515 - 0.00514) * E * Math.sin(Mp + M) + (0.00209 - 0.00208) * E * E * Math.sin(2 * M)
    + 0.00004 * 0 : 0;

  return jde + t1 + fullCorr;
}

/** 由 k 计算月球黄纬（度） */
export function moonLatitude(k) {
  const T = k / 1236.85;
  const F = (160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T * T * T) * RAD;
  return 5.128 * Math.sin(F);
}

const JD_UNIX = 2440587.5;
const DAY = 86400000;
const jdToMs = (jd) => (jd - JD_UNIX) * DAY;
const msToJD = (ms) => ms / DAY + JD_UNIX;

function kForDate(ms) {
  // 近似：从 2000-01-06 的新月算起
  const jd = msToJD(ms);
  return Math.round((jd - 2451550.09766) / SYNODIC);
}

/**
 * 找出从现在开始的下一次日食与月食
 * @param {number} nowMs 当前时间戳
 * @returns {{solar: {ms:number, type:string}|null, lunar: {ms:number, type:string}|null}}
 */
export function nextEclipses(nowMs = Date.now()) {
  const k0 = kForDate(nowMs);
  let solar = null;
  let lunar = null;

  for (let i = -1; i <= 160 && (!solar || !lunar); i++) {
    const k = k0 + i;
    if (!solar) {
      const lat = Math.abs(moonLatitude(k));
      if (lat < 1.6) {
        const ms = jdToMs(phaseJD(k, false));
        if (ms > nowMs + 60000) {
          solar = { ms, type: lat < 0.9 ? "日全食 / 日环食" : "日偏食" };
        }
      }
    }
    if (!lunar) {
      const kf = k + 0.5;
      const lat = Math.abs(moonLatitude(kf));
      if (lat < 1.35) {
        const ms = jdToMs(phaseJD(kf, true));
        if (ms > nowMs + 60000) {
          lunar = { ms, type: lat < 0.85 ? "月全食" : "月偏食" };
        }
      }
    }
  }
  return { solar, lunar };
}

/** 把时间格式化成「2026 年 8 月 12 日 01:46」 */
export function formatEclipseTime(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
