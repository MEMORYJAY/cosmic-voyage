import * as THREE from "three";

/* ------------------------------------------------------------------ *
 *  宇宙尺度常量（场景单位 ≈ 1 单位 / 100 万公里，太阳直径约 1.4 单位）
 *  为便于同屏观看，行星尺寸做了放大、轨道距离做了对数压缩。
 * ------------------------------------------------------------------ */
export const AU = 12.0;                 // 1 AU 在场景中的基准长度
export const SUN_RADIUS = 2.6;
export const TEX = {};                  // 纹理缓存

/* ---------------------------- 数学 ---------------------------- */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/* ------------------------- 颜色温度 → RGB ------------------------- */
export function kelvinToRGB(k) {
  const t = k / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return new THREE.Color(
    clamp(r, 0, 255) / 255,
    clamp(g, 0, 255) / 255,
    clamp(b, 0, 255) / 255
  );
}

/* --------------------------- 平滑动画 --------------------------- */
export class Tweener {
  constructor() { this.list = []; }
  to(obj, to, dur = 1, ease = easeInOutCubic, onDone = null) {
    const from = {};
    for (const k in to) from[k] = obj[k];
    this.list.push({ obj, from, to, dur, t: 0, ease, onDone });
    return this;
  }
  custom(dur, ease, onUpdate, onDone = null) {
    this.list.push({ custom: true, dur, t: 0, ease, onUpdate, onDone });
    return this;
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      a.t = Math.min(a.dur, a.t + dt);
      const k = a.ease(a.t / a.dur);
      if (a.custom) a.onUpdate(k);
      else for (const key in a.to) a.obj[key] = lerp(a.from[key], a.to[key], k);
      if (a.t >= a.dur) {
        a.onDone && a.onDone();
        this.list.splice(i, 1);
      }
    }
  }
  get busy() { return this.list.length > 0; }
  clear() { this.list.length = 0; }
}

/* --------------------------- 纹理工具 --------------------------- */
export function textureFromB64(b64, { srgb = true, repeat = false, aniso = 8 } = {}) {
  const tex = new THREE.Texture();
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = aniso;
  const img = new Image();
  tex.image = img;
  const p = new Promise((res) => {
    img.onload = () => { tex.needsUpdate = true; res(tex); };
    img.onerror = () => res(tex);
  });
  // 贴图既有 JPEG 也有 WebP（tools/optimize_assets.py 会把部分贴图转成 WebP）
  const mime = b64.startsWith("/9j/")
    ? "image/jpeg"
    : b64.startsWith("iVBOR")
      ? "image/png"
      : b64.startsWith("UklGR")
        ? "image/webp"
        : "image/jpeg";
  img.src = b64.startsWith("data:") ? b64 : `data:${mime};base64,` + b64;
  return { tex, ready: p };
}

/* 程序化径向光晕 */
export function makeGlowTexture(stops) {
  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [pos, col] of stops) grad.addColorStop(pos, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 程序化云雾贴图（值噪声 + 多倍频） */
export function makeNoiseTexture(size = 256, { octaves = 5, contrast = 1.6, seed = 1 } = {}) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d");
  const img = g.createImageData(size, size);
  const grid = [];
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let o = 0; o < octaves; o++) {
    const n = 2 << o;
    const arr = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i < arr.length; i++) arr[i] = rnd();
    grid.push({ n, arr });
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0, amp = 0.5, tot = 0;
      for (const { n, arr } of grid) {
        const fx = (x / size) * n, fy = (y / size) * n;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = smooth(fx - x0), ty = smooth(fy - y0);
        const i00 = arr[y0 * (n + 1) + x0], i10 = arr[y0 * (n + 1) + x0 + 1];
        const i01 = arr[(y0 + 1) * (n + 1) + x0], i11 = arr[(y0 + 1) * (n + 1) + x0 + 1];
        const a = i00 + (i10 - i00) * tx, b = i01 + (i11 - i01) * tx;
        v += (a + (b - a) * ty) * amp;
        tot += amp;
        amp *= 0.5;
      }
      v = Math.pow(v / tot, contrast);
      const px = (y * size + x) * 4;
      const c = v * 255;
      img.data[px] = img.data[px + 1] = img.data[px + 2] = c;
      img.data[px + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* 数字格式化 */
export function fmt(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e8) return (n / 1e8).toFixed(digits) + " 亿";
  if (abs >= 1e4) return (n / 1e4).toFixed(digits) + " 万";
  if (abs >= 100) return n.toFixed(0);
  if (abs >= 10) return n.toFixed(1).replace(/\.0$/, "");
  return n.toFixed(digits).replace(/\.?0+$/, "");
}

/* 公转周期（地球年） */
export const yearsOf = (days) => days / 365.25;
