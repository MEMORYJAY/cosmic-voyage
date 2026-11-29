import * as THREE from "three";
import {
  AU, SUN_RADIUS, clamp, rand, TAU, DEG, makeGlowTexture, textureFromB64, fmt,
  easeInOutCubic, Tweener, smoothstep,
} from "./util.js";
import { SUN, PLANETS, DWARFS, MOON, MOONS, BELT, KUIPER, STARS } from "./data.js";
import { VSOP87 } from "./vsop87.js";
import { moonPosition } from "./moon.js";

/* 轨道距离压缩：外行星不至于远到无法同屏 */
export const ORBIT_SCALE = 25.0;
export const orbitDistance = (au) => ORBIT_SCALE * Math.pow(au, 0.6);
export const SIZE_BOOST = 2.0;
export const LINEAR_AU = 20.0;
export const planetRadius = (rel) => Math.pow(rel, 0.62) * 0.92 * SIZE_BOOST;

const DAY_MS = 86400000;
const J2000 = Date.UTC(2000, 0, 1, 12, 0, 0);

/* ------------------------------ 太阳着色器 ------------------------------ */
const SUN_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vP;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const SUN_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uTint;
  varying vec3 vN;
  varying vec3 vP;
  varying vec2 vUv;
  void main() {
    float ndv = clamp(dot(normalize(vN), normalize(cameraPosition - vP)), 0.0, 1.0);
    float limb = 0.30 + 0.70 * pow(ndv, 0.28);
    vec3 t = texture2D(uMap, vUv).rgb;
    float lum = dot(t, vec3(0.33, 0.55, 0.12));
    float hot = smoothstep(0.55, 1.0, lum);
    vec3 deep = vec3(1.0, 0.42, 0.08);
    vec3 mid = vec3(1.0, 0.66, 0.16);
    vec3 light = vec3(1.0, 0.82, 0.42);
    vec3 hotc = vec3(1.0, 0.90, 0.66);
    vec3 c = mix(deep, mid, smoothstep(0.2, 0.6, lum));
    c = mix(c, light, smoothstep(0.55, 0.9, lum));
    c = mix(c, hotc, hot * 0.26);
    c *= 0.78 + hot * 0.2;
    c += hotc * pow(limb, 3.0) * 0.22;
    c *= (0.56 + 0.42 * limb) * 1.02;
    // 轻微亮度脉动，模拟对流
    c *= 1.0 + 0.035 * sin(uTime * 1.3 + lum * 18.0);
    gl_FragColor = vec4(c * uTint, 1.0);
  }
`;

/* ------------------------------ 大气辉光 ------------------------------ */
const ATMO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const ATMO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSun;
  uniform float uPower;
  uniform float uIntensity;
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vec3 V = normalize(cameraPosition - vW);
    vec3 N = normalize(vN);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uPower);
    vec3 L = normalize(uSun - vW);
    float sun = clamp(dot(N, L) * 0.85 + 0.22, 0.0, 1.0);
    vec3 col = uColor * fres * sun * uIntensity;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ------------------------------ 光环着色器 ------------------------------ */
const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vLocal = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const RING_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSun;
  uniform vec3 uPlanet;
  uniform float uOpacity;
  uniform float uPlanetR;
  varying vec2 vUv;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float dens = tex.a;
    if (dens < 0.01) discard;

    vec3 N = normalize(vNormal);
    vec3 L = normalize(uSun - vWorld);
    vec3 V = normalize(cameraPosition - vWorld);
    float lam = abs(dot(N, L));
    float face = clamp(dot(N, V), 0.0, 1.0);

    // 行星本影：从环上点沿太阳方向回溯，判断是否被行星球体遮挡
    vec3 pc = vWorld - uPlanet;
    float t = dot(pc, L);
    float d2 = max(dot(pc, pc) - t * t, 0.0);
    float shadow = 1.0;
    if (t > 0.0 && d2 < uPlanetR * uPlanetR) {
      shadow = smoothstep(0.55, 1.05, sqrt(d2) / uPlanetR) * 0.85 + 0.15;
    }

    // 逆光前向散射
    float forward = pow(clamp(dot(-L, V), 0.0, 1.0), 1.5) * 0.65;

    // 暖色调和，避免任何偏绿
    vec3 base = tex.rgb;
    base = mix(base, vec3(0.95, 0.88, 0.76), 0.4);

    float lightAmt = 0.62 + 0.5 * lam;
    vec3 col = base * lightAmt * shadow * 1.35;
    col += base * forward * (0.5 + 0.5 * lam) * 0.9;
    col *= mix(0.78, 1.0, face);
    vec3 warm = vec3(1.0, 0.93, 0.80);
    col = mix(col, col * warm, 0.5);
    float alpha = uOpacity * min(1.0, dens * 1.35);
    gl_FragColor = vec4(col, alpha);
  }
`;
/* ------------------------------ 程序化天体贴图 ------------------------------ */
/* 卫星与矮行星没有探测器贴图，这里用值噪声 + 可选撞击坑生成 */
function makeProcTexture({ base, accent, scale = 6, contrast = 1.3, craters = false }) {
  const W = 512, H = 256;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const img = g.createImageData(W, H);
  const cA = new THREE.Color(base);
  const cB = new THREE.Color(accent);

  const hash = (x, y, s) => {
    let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
    n = (n ^ (n >> 13)) * 1274126177;
    n = n ^ (n >> 16);
    return (n >>> 0) / 4294967295;
  };
  const sm = (t) => t * t * (3 - 2 * t);
  const n2 = (x, y, s) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const tx = sm(x - xi), ty = sm(y - yi);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s);
    const c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    const top = a + (b - a) * tx;
    const bot = c + (d - c) * tx;
    return top + (bot - top) * ty;
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0, amp = 0.5, f = scale;
      for (let o = 0; o < 5; o++) {
        v += n2((x / W) * f, (y / H) * f * 0.5, o + 1) * amp;
        amp *= 0.5;
        f *= 2.1;
      }
      v = clamp(Math.pow(clamp(v, 0, 1), contrast), 0, 1);
      const c = cA.clone().lerp(cB, 1 - v);
      const i = (y * W + x) * 4;
      img.data[i] = c.r * 255;
      img.data[i + 1] = c.g * 255;
      img.data[i + 2] = c.b * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  if (craters) {
    for (let k = 0; k < 70; k++) {
      const cx = Math.random() * W;
      const cy = Math.random() * H;
      const r = 2 + Math.pow(Math.random(), 2) * 16;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.08})`;
      g.fill();
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.strokeStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.1})`;
      g.lineWidth = 1.2;
      g.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/* 解开普勒方程 E - e·sinE = M（牛顿迭代，6 次足够） */
function keplerE(M, e) {
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 6; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}

/* VSOP87D 级数求和：T 为儒略千年 */
function vsopSum(series, T) {
  let v = 0;
  let t = 1;
  for (let p = 0; p < series.length; p++) {
    const terms = series[p];
    if (terms && terms.length) {
      let s = 0;
      for (let i = 0; i < terms.length; i++) {
        const tr = terms[i];
        s += tr[0] * Math.cos(tr[1] + tr[2] * T);
      }
      v += s * t;
    }
    t *= T;
  }
  return v;
}

/* VSOP87D：日心黄道坐标（当日黄道 → 转回 J2000） */
function vsopPosition(cfg, days, s, out) {
  const data = VSOP87[cfg.id];
  if (!data) return null;
  const T = days / 365250;
  const L = vsopSum(data.L, T);
  const B = vsopSum(data.B, T);
  const R = vsopSum(data.R, T);
  // 岁差：VSOP87D 为当日春分点，减去年份累积的岁差
  const precess = 1.396971 * DEG * (days / 36525);
  const L0 = L - precess;
  const cb = Math.cos(B);
  const x = R * cb * Math.cos(L0);
  const y = R * cb * Math.sin(L0);
  const z = R * Math.sin(B);
  return out.set(x * s, z * s, y * s);
}

/* 由轨道根数求日心位置（黄道坐标），s 为"每 AU 对应多少场景单位" */
function orbitPosition(cfg, days, s, out) {
  const a = cfg.dist;
  const e = cfg.ecc || 0;
  const i = (cfg.incl || 0) * DEG;
  const raan = (cfg.raan || 0) * DEG;
  const peri = (cfg.peri ?? cfg.l0 ?? 0) * DEG;
  const w = peri - raan;
  const M0 = ((cfg.l0 ?? 0) - (cfg.peri ?? cfg.l0 ?? 0)) * DEG;
  const n = TAU / cfg.period;
  const M = M0 + n * days;
  const E = keplerE(M, e);
  const nu = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);
  const r = a * (1 - e * Math.cos(E));
  const u = w + nu;
  const cu = Math.cos(u), su = Math.sin(u);
  const cO = Math.cos(raan), sO = Math.sin(raan);
  const ci = Math.cos(i), si = Math.sin(i);
  const X = r * (cO * cu - sO * su * ci);
  const Y = r * (sO * cu + cO * su * ci);
  const Z = r * su * si;
  if (out) return out.set(X * s, Z * s, Y * s);
  return { x: X * s, y: Z * s, z: Y * s };
}

/* 用轨道根数画日心椭圆轨道线（焦点在原点） */
function makeEllipseOrbit(cfg, s, color, opacity = 0.34) {
  const a = cfg.dist;
  const e = cfg.ecc || 0;
  const i = (cfg.incl || 0) * DEG;
  const raan = (cfg.raan || 0) * DEG;
  const peri = (cfg.peri ?? cfg.l0 ?? 0) * DEG;
  const w = peri - raan;
  const cO = Math.cos(raan), sO = Math.sin(raan);
  const ci = Math.cos(i), si = Math.sin(i);
  const pts = [];
  const N = 256;
  for (let k = 0; k <= N; k++) {
    const E = (k / N) * TAU;
    const nu = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);
    const r = a * (1 - e * Math.cos(E));
    const u = w + nu;
    const cu = Math.cos(u), su = Math.sin(u);
    const X = r * (cO * cu - sO * su * ci);
    const Y = r * (sO * cu + cO * su * ci);
    const Z = r * su * si;
    pts.push(new THREE.Vector3(X * s, Z * s, Y * s));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.userData.baseOpacity = opacity;
  return line;
}

function makeOrbitLine(a, b, color, opacity = 0.22) {
  const pts = [];
  const N = 256;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * TAU;
    pts.push(new THREE.Vector3(Math.cos(t) * a, 0, Math.sin(t) * b));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.userData.baseOpacity = opacity;
  return line;
}

/* 土星环：程序化径向纹理 */
export function makeRingTexture(kind = "saturn") {
  const W = 1024, H = 8;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const img = g.createImageData(W, H);
  // 分环结构（半径归一化 0=内缘 1=外缘）
  const bands =
    kind === "saturn"
      ? [
          [0.00, 0.06, 0.10], [0.06, 0.10, 0.30], [0.10, 0.24, 0.62], [0.24, 0.30, 0.36],
          [0.30, 0.46, 0.88], [0.46, 0.50, 0.30], [0.50, 0.62, 0.95], [0.62, 0.66, 0.55],
          [0.66, 0.70, 0.10], [0.70, 0.80, 0.78], [0.80, 0.845, 0.92], [0.845, 0.85, 0.05],
          [0.85, 0.93, 0.70], [0.93, 1.00, 0.28],
        ]
      : [
          [0.0, 0.2, 0.25], [0.2, 0.4, 0.12], [0.4, 0.6, 0.35], [0.6, 0.8, 0.14], [0.8, 1.0, 0.3],
        ];
  const fast = new Float32Array(W);
  let prev = 0.4;
  for (let x = 0; x < W; x++) {
    const t = x / (W - 1);
    let v = 0;
    for (const [s, e, a] of bands) {
      const edge = Math.min(t - s, e - t);
      if (edge > 0) {
        const f = smoothstep(0, 0.012, edge);
        v = Math.max(v, a * f);
      }
    }
    // 细密环纹
    const fine = 0.6 + 0.4 * Math.sin(t * 420 + Math.sin(t * 61) * 3) * Math.sin(t * 97);
    v *= 0.72 + 0.28 * fine;
    v = prev * 0.55 + v * 0.45;
    prev = v;
    // 内外缘径向淡出，避免生硬边缘
    v *= smoothstep(0.0, 0.035, t) * (1.0 - smoothstep(0.93, 1.0, t) * 0.85);
    fast[x] = v;
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = clamp(fast[x], 0, 1);
      const i = (y * W + x) * 4;
      // 去饱和到中性暖白，彻底消除偏绿
      const r0 = 1.0, g0 = 0.965 + 0.035 * Math.sin(x * 0.02), b0 = 0.90;
      const L = (r0 + g0 + b0) / 3;
      const mix = 0.55;
      img.data[i] = 250 * v * (r0 + (L - r0) * mix);
      img.data[i + 1] = 250 * v * (g0 + (L - g0) * mix);
      img.data[i + 2] = 250 * v * (b0 + (L - b0) * mix);
      img.data[i + 3] = 255 * Math.min(1, v * 1.15);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/* 环几何：u = 径向，v = 角向 */
function makeRingGeometry(inner, outer, segments = 256) {
  const geo = new THREE.RingGeometry(inner, outer, segments, 4);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const r = Math.hypot(v3.x, v3.y);
    const t = (r - inner) / (outer - inner);
    const ang = Math.atan2(v3.y, v3.x) / TAU + 0.5;
    uv.setXY(i, t, ang);
  }
  uv.needsUpdate = true;
  return geo;
}

/* ================================================================== */
export function createSolarSystem({ assets, onProgress }) {
  const root = new THREE.Group();
  root.name = "solarSystem";
  const tweens = new Tweener();
  const disposables = [];
  const textureJobs = [];
  const pickables = [];
  const labels = [];
  const bodies = {};
  const orbitLines = [];

  const addTex = (b64, opts) => {
    if (!b64) return null;
    const { tex, ready } = textureFromB64(b64, opts);
    textureJobs.push(ready);
    disposables.push(tex);
    return tex;
  };

  /* ----------------------------- 光照 ----------------------------- */
  const planetGlowTex = makeGlowTexture([
    [0, "rgba(255,255,255,0.55)"],
    [0.14, "rgba(255,255,255,0.3)"],
    [0.32, "rgba(255,255,255,0.09)"],
    [0.55, "rgba(255,255,255,0.04)"],
    [1, "rgba(255,255,255,0)"],
  ]);
  disposables.push(planetGlowTex);

  const sunLight = new THREE.PointLight(0xfff2dd, 2.6, 0, 0);
  root.add(sunLight);
  const ambient = new THREE.AmbientLight(0x3a4a66, 0.09);
  root.add(ambient);

  /* ----------------------------- 太阳 ----------------------------- */
  const sunGroup = new THREE.Group();
  root.add(sunGroup);

  const sunGeo = new THREE.SphereGeometry(SUN_RADIUS, 64, 48);
  const sunTex = addTex(assets.sun, { srgb: true });
  const sunMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: sunTex },
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
  });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  sunMesh.userData = { body: SUN };
  sunGroup.add(sunMesh);
  pickables.push({ mesh: sunMesh, data: SUN, reach: SUN_RADIUS * 1.12 });
  disposables.push(sunGeo, sunMat);

  const coronaTex = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.08, "rgba(255,248,225,0.95)"],
    [0.17, "rgba(255,226,170,0.55)"],
    [0.34, "rgba(255,178,88,0.18)"],
    [0.6, "rgba(255,140,60,0.05)"],
    [1, "rgba(255,120,40,0)"],
  ]);
  disposables.push(coronaTex);
  const coronaA = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coronaTex, color: 0xffe0b0, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  coronaA.scale.setScalar(SUN_RADIUS * 5.2);
  const coronaB = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coronaTex, color: 0xffa860, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  coronaB.scale.setScalar(SUN_RADIUS * 11);
  // 无深度遮挡的强光晕，让太阳在任何距离都像一个光源
  const coronaC = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coronaTex, color: 0xffd9a0, transparent: true, opacity: 0.34,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
  }));
  coronaC.scale.setScalar(SUN_RADIUS * 26);
  coronaC.renderOrder = 5;
  sunGroup.add(coronaA, coronaB, coronaC);
  disposables.push(coronaA.material, coronaB.material, coronaC.material);

  // 恒星背景中的邻近恒星（远景，可选标签）
  const starLayer = new THREE.Group();
  starLayer.name = "nearbyStars";
  starLayer.visible = false;
  root.add(starLayer);
  const starGlow = makeGlowTexture([
    [0, "rgba(255,255,255,1)"], [0.15, "rgba(255,255,255,0.6)"],
    [0.4, "rgba(255,255,255,0.12)"], [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(starGlow);
  const starEntries = [];
  STARS.forEach((s) => {
    const mat = new THREE.SpriteMaterial({
      map: starGlow,
      color: new THREE.Color().setRGB(1, 1, 1),
      transparent: true,
      opacity: clamp(1.1 - (s.mag + 1.5) / 8, 0.3, 1),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    // 用真实距离的对数映射到远景球壳
    const r = 1500 + Math.log10(1 + s.dist) * 520;
    const az = rand(0, TAU);
    const el = rand(-0.5, 0.5);
    sp.position.set(Math.cos(el) * Math.sin(az) * r, Math.sin(el) * r, Math.cos(el) * Math.cos(az) * r);
    const sc = 26 + clamp(1.2 - (s.mag + 1.5) / 7, 0.2, 1.2) * 34;
    sp.scale.setScalar(sc);
    starLayer.add(sp);
    starEntries.push({ data: s, sprite: sp });
    disposables.push(mat);
  });

  /* ----------------------------- 行星 ----------------------------- */
  function buildPlanet(cfg, parent, opts = {}) {
    const isMoon = opts.isMoon;
    const R = isMoon ? cfg.R : planetRadius(cfg.R);
    // 卫星轨道必须完全落在母星外面，避免穿模
    let orbitR = isMoon ? cfg.dist : orbitDistance(cfg.dist);
    if (isMoon && opts.parentR) {
      orbitR = Math.max(orbitR, opts.parentR + R * 1.8 + 0.18);
    }
    const body = new THREE.Group();
    body.name = cfg.id;

    const orbitGroup = new THREE.Group();
    // 真实轨道（有轨道根数）由每帧解算位置；没有根数的天体保留旧的旋转模型
    const realOrbit = !isMoon && cfg.peri !== undefined && cfg.period;
    const synced = cfg.l0 !== undefined;
    if (!realOrbit) {
      orbitGroup.rotation.z = (cfg.incl || 0) * DEG;
      orbitGroup.rotation.x = (cfg.incl || 0) * DEG * 0.3;
      orbitGroup.rotation.y = synced ? 0 : rand(0, TAU);
    }
    orbitGroup.userData.baseY = orbitGroup.rotation.y;
    parent.add(orbitGroup);

    const holder = new THREE.Group();
    if (!realOrbit) holder.position.x = orbitR;
    orbitGroup.add(holder);
    holder.add(body);

    const geo = new THREE.SphereGeometry(R, isMoon ? 32 : 56, isMoon ? 24 : 40);
    let tex = null;
    if (cfg.tex === "proc") {
      if (cfg.noise) {
        tex = makeProcTexture(cfg.noise);
        disposables.push(tex);
      }
    } else if (cfg.tex) {
      tex = addTex(assets[cfg.tex], { srgb: true, aniso: 8 });
    }
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: cfg.rough ?? 0.9,
      metalness: cfg.metal ?? 0,
      color: tex ? 0xffffff : new THREE.Color(cfg.color),
    });
    if (tex && !cfg.night) {
      mat.emissiveMap = tex;
      mat.emissive = new THREE.Color(0x5c6a80);
      mat.emissiveIntensity = 0.065;
    }
    if (cfg.bump) {
      mat.bumpMap = tex;
      mat.bumpScale = R * cfg.bump;
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = { body: cfg };
    pickables.push({ mesh, data: cfg, reach: R * 1.18 });
    disposables.push(geo, mat);

    // 轴倾角 + 自转
    body.rotation.z = (cfg.tilt || 0) * DEG;
    const spin = new THREE.Group();
    body.add(spin);
    spin.add(mesh);

    // 自转轴可视化（仅选中时显示）
    const axisMat = new THREE.LineBasicMaterial({
      color: 0x9fd0ff, transparent: true, opacity: 0.0, depthWrite: false,
    });
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -R * 1.9, 0), new THREE.Vector3(0, R * 1.9, 0),
    ]);
    const axis = new THREE.Line(axisGeo, axisMat);
    body.add(axis);
    disposables.push(axisGeo, axisMat);

    // 云层
    let cloudMesh = null;
    if (cfg.cloud) {
      const cTex = addTex(assets[cfg.cloud], { srgb: true });
      const cMat = new THREE.MeshStandardMaterial({
        map: cTex,
        alphaMap: cTex,
        transparent: true,
        opacity: cfg.id === "venus" ? 0.72 : 0.62,
        depthWrite: false,
        roughness: 1,
        metalness: 0,
        color: 0xffffff,
      });
      const cGeo = new THREE.SphereGeometry(R * 1.022, 48, 32);
      cloudMesh = new THREE.Mesh(cGeo, cMat);
      if (cfg.id === "earth") {
        cMat.map = cTex;
        cMat.alphaMap = cTex;
        cMat.color = new THREE.Color(0xffffff);
      }
      spin.add(cloudMesh);
      disposables.push(cGeo, cMat);
    }

    // 夜面城市灯光
    if (cfg.night) {
      const nTex = addTex(assets[cfg.night], { srgb: true });
      mat.emissiveMap = nTex;
      mat.emissive = new THREE.Color(0xffb45c);
      mat.emissiveIntensity = 0.22;
    }

    // 大气
    let atmo = null;
    if (cfg.atmosphere) {
      const aGeo = new THREE.SphereGeometry(R * (cfg.atmosphere.scale || 1.1), 40, 28);
      const aMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(cfg.atmosphere.color) },
          uSun: { value: new THREE.Vector3(0, 0, 0) },
          uPower: { value: cfg.atmosphere.power || 2.5 },
          uIntensity: { value: cfg.atmosphere.intensity ?? 1 },
        },
        vertexShader: ATMO_VERT,
        fragmentShader: ATMO_FRAG,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
      });
      atmo = new THREE.Mesh(aGeo, aMat);
      body.add(atmo);
      disposables.push(aGeo, aMat);
    }

    // 远景光点：让行星在整屏视角下也清晰可见
    const glowMat = new THREE.SpriteMaterial({
      map: planetGlowTex,
      color: new THREE.Color(cfg.swatch || cfg.color),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(R * (isMoon ? 6.5 : 4.6));
    glow.material.opacity = isMoon ? 0.55 : 0.75;
    body.add(glow);
    disposables.push(glowMat);

    // 光环
    let ringMesh = null;
    if (cfg.ring) {
      const rTex = makeRingTexture(cfg.id === "saturn" ? "saturn" : "thin");
      rTex.colorSpace = THREE.SRGBColorSpace;
      const rGeo = makeRingGeometry(R * cfg.ring.inner, R * cfg.ring.outer, 256);
      const rMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: rTex },
          uSun: { value: new THREE.Vector3(0, 0, 0) },
          uPlanet: { value: new THREE.Vector3() },
          uOpacity: { value: cfg.ring.opacity ?? 0.9 },
          uPlanetR: { value: R },
        },
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      ringMesh = new THREE.Mesh(rGeo, rMat);
      ringMesh.rotation.x = Math.PI / 2;

      body.add(ringMesh);
      disposables.push(rGeo, rMat, rTex);
    }

    // 轨道线
    let orbitLine = null;
    if (!isMoon) {
      if (cfg.peri !== undefined && cfg.period) {
        orbitLine = makeEllipseOrbit(cfg, orbitR / cfg.dist, new THREE.Color(cfg.color), 0.34);
      } else {
        const e = cfg.ecc || 0.02;
        const a = orbitR, b = orbitR * Math.sqrt(1 - e * e);
        const off = orbitR * e;
        orbitLine = makeOrbitLine(a, b, new THREE.Color(cfg.color), 0.34);
        orbitLine.position.x = -off;
      }
      orbitGroup.add(orbitLine);
      orbitLines.push(orbitLine);
      disposables.push(orbitLine.geometry, orbitLine.material);
    }

    const rec = {
      cfg, R, orbitR, body, holder, orbitGroup, mesh, spin, cloudMesh, atmo, axis, orbitLine, glow, ringMesh,
      realOrbit, moonGroup: null, labels: [], trail: null,
      initAngle: cfg.l0 !== undefined ? cfg.l0 * DEG : rand(0, TAU),
      rotSpeed: cfg.rot ? 1 / cfg.rot : 0,
    };
    bodies[cfg.id] = rec;

    if (cfg.id === "earth") {
      // 月球轨道挂在 holder（地球）上
      const moonOrbit = new THREE.Group();
      holder.add(moonOrbit);
      const moonRec = buildPlanet(MOON, moonOrbit, { isMoon: true, parentR: R });
      moonRec.parentRec = rec;
      rec.moonGroup = moonOrbit;
    }

    return rec;
  }

  const planetRecs = [];
  PLANETS.forEach((p) => planetRecs.push(buildPlanet(p, root)));
  DWARFS.forEach((d) => planetRecs.push(buildPlanet(d, root)));

  /* ----------------------------- 卫星 ----------------------------- */
  const moonRecs = [];
  MOONS.forEach((m) => {
    const parent = bodies[m.parent];
    if (!parent) return;
    const orbit = new THREE.Group();
    orbit.rotation.x = (m.inclin || 0) * DEG;
    orbit.userData.baseY = rand(0, TAU);
    parent.holder.add(orbit);
    const rec = buildPlanet(m, orbit, { isMoon: true, parentR: parent.R });
    rec.parentRec = parent;
    rec.moonOrbit = orbit;
    moonRecs.push(rec);
    (parent.moons || (parent.moons = [])).push(rec);
  });

  /* ----------------------------- 小行星带 ----------------------------- */
  const beltGroup = new THREE.Group();
  root.add(beltGroup);
  {
    const count = BELT.count;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x9c8d7c, roughness: 1, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = rand(BELT.inner, BELT.outer);
      const r = orbitDistance(a) * rand(0.985, 1.015);
      const ang = rand(0, TAU);
      const y = rand(-1, 1) * BELT.thickness * (1 + a * 0.1) * 2.2;
      dummy.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
      const s = Math.pow(Math.random(), 2.2) * 0.12 + 0.018;
      dummy.scale.set(s * rand(0.6, 1.5), s * rand(0.5, 1.2), s * rand(0.6, 1.5));
      dummy.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const g = rand(0.55, 1.0);
      color.setRGB(0.62 * g, 0.55 * g, 0.47 * g);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    beltGroup.add(inst);
    disposables.push(geo, mat);

    // 柯伊伯带（点云）
    const kGeo = new THREE.BufferGeometry();
    const kPos = new Float32Array(KUIPER.count * 3);
    const kCol = new Float32Array(KUIPER.count * 3);
    for (let i = 0; i < KUIPER.count; i++) {
      const a = rand(KUIPER.inner, KUIPER.outer);
      const r = orbitDistance(a) * rand(0.94, 1.06);
      const ang = rand(0, TAU);
      const y = rand(-1, 1) * KUIPER.thickness * 2.0;
      kPos[i * 3] = Math.cos(ang) * r;
      kPos[i * 3 + 1] = y;
      kPos[i * 3 + 2] = Math.sin(ang) * r;
      const g = rand(0.35, 0.7);
      kCol[i * 3] = 0.55 * g; kCol[i * 3 + 1] = 0.6 * g; kCol[i * 3 + 2] = 0.72 * g;
    }
    kGeo.setAttribute("position", new THREE.BufferAttribute(kPos, 3));
    kGeo.setAttribute("color", new THREE.BufferAttribute(kCol, 3));
    const kMat = new THREE.PointsMaterial({
      size: 0.5, sizeAttenuation: true, transparent: true, opacity: 0.75,
      vertexColors: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const kuiper = new THREE.Points(kGeo, kMat);
    beltGroup.add(kuiper);
    disposables.push(kGeo, kMat);
  }

  /* ----------------------------- 行星尾迹 ----------------------------- */
  planetRecs.forEach((rec) => {
    if (rec.cfg.id === "ceres" || rec.cfg.id === "pluto") return;
    const N = 120;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(rec.cfg.color),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    root.add(line);
    rec.trail = { line, pos, N, count: 0, timer: 0, geo, mat };
    disposables.push(geo, mat);
  });

  /* ----------------------------- 状态 ----------------------------- */
  const CAM_HOME = new THREE.Vector3(0, 52, 114);
  const state = {
    scaleMode: "compressed",
    scaleSun: 1,
    home: CAM_HOME.clone(),
    homeTarget: new THREE.Vector3(0, 7, 15),
    days: 0,
    playing: true,
    realTime: true,        // 跟随系统时间
    speed: 1,
    daysPerSecond: 0.5,
    selected: null,
    focus: null,
    focusDistance: 0,
    realLight: false,
    showOrbits: true,
    showLabels: true,
    // 画质相关
    qGlow: true,
    qAtmo: 1,
    qAsteroids: 1,
    qTrails: true,
  };

  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  /* 计算世界坐标 */
  function worldPosOf(rec, out = new THREE.Vector3()) {
    rec.mesh.getWorldPosition(out);
    return out;
  }

  /* 行星运动 */
  function updateOrbits(days, spinDays) {
    const since = spinDays ?? days;
    for (const rec of planetRecs) {
      const cfg = rec.cfg;
      if (!cfg.period) continue;
      if (rec.realOrbit) {
        const sc = rec.orbitR / cfg.dist;
        if (!vsopPosition(cfg, days, sc, rec.holder.position)) {
          orbitPosition(cfg, days, sc, rec.holder.position);
        }
      } else {
        const ang = rec.initAngle + (days / cfg.period) * TAU;
        rec.orbitGroup.rotation.y = -ang + (rec.orbitGroup.userData.baseY || 0);
      }
      // 自转
      if (rec.spin && rec.rotSpeed) {
        rec.spin.rotation.y = (since * rec.rotSpeed) * TAU;
      }
      if (rec.cloudMesh) {
        rec.cloudMesh.rotation.y = since * 0.05 * TAU;
      }
    }
    // 月球：用 Meeus 级数算真实地心方向（黄经/黄纬），保持视觉轨道半径
    const moon = bodies.moon;
    if (moon) {
      const mp = moonPosition(days);
      const lam = mp.lon * DEG;
      const bet = mp.lat * DEG;
      const cb = Math.cos(bet);
      const R = moon.orbitR;
      // 清掉旧模型给月球轨道组加的随机倾角，避免旋转掉真实方向
      moon.orbitGroup.rotation.set(0, 0, 0);
      moon.holder.position.set(cb * Math.cos(lam) * R, Math.sin(bet) * R, cb * Math.sin(lam) * R);
      if (moon.parentRec?.moonGroup) moon.parentRec.moonGroup.rotation.y = 0;
      moon.distKm = mp.dist;
      // 潮汐锁定：自转跟随公转方向
      if (moon.spin) moon.spin.rotation.y = lam + Math.PI;
    }
    // 其它卫星：公转 + 潮汐锁定自转
    for (const rec of moonRecs) {
      if (!rec.moonOrbit || !rec.cfg.period) continue;
      const ang = (days / rec.cfg.period) * TAU;
      rec.moonOrbit.rotation.y = ang + (rec.moonOrbit.userData.baseY || 0);
      if (rec.spin) rec.spin.rotation.y = ang + (rec.moonOrbit.userData.baseY || 0);
    }
  }

  /* 尾迹采样 */
  function updateTrails(dt) {
    for (const rec of planetRecs) {
      const tr = rec.trail;
      if (!tr) continue;
      tr.timer += dt;
      if (tr.timer < 0.05) continue;
      tr.timer = 0;
      worldPosOf(rec, tmpV);
      // 环形缓冲
      if (tr.count < tr.N) {
        tr.pos.set([tmpV.x, tmpV.y, tmpV.z], tr.count * 3);
        tr.count++;
      } else {
        tr.pos.copyWithin(0, 3);
        tr.pos.set([tmpV.x, tmpV.y, tmpV.z], (tr.N - 1) * 3);
      }
      tr.geo.setDrawRange(0, tr.count);
      tr.geo.attributes.position.needsUpdate = true;
      tr.geo.computeBoundingSphere();
    }
  }

  /* 尾迹随距离淡出 */
  function updateTrailOpacity(camera) {
    for (const rec of planetRecs) {
      const tr = rec.trail;
      if (!tr) continue;
      const d = camera.position.distanceTo(worldPosOf(rec, tmpV));
      const near = state.focus === rec.cfg.id;
      tr.mat.opacity = near ? 0.5 : smoothstep(140, 30, d) * 0.16;
    }
  }

  /* ----------------------------- 选择 / 聚焦 ----------------------------- */
  function setSelected(id) {
    state.selected = id;
    for (const rec of planetRecs) {
      const on = rec.cfg.id === id;
      if (rec.axis) rec.axis.material.opacity = on ? 0.55 : 0.0;
      if (rec.orbitLine) reStyleOrbit(rec.orbitLine, on);
      if (rec.atmo) rec.atmo.material.uniforms.uIntensity.value =
        (rec.cfg.atmosphere.intensity ?? 1) * (on ? 1.5 : 1);
    }
    // 月球高亮
    const m = bodies.moon;
    if (m && m.axis) m.axis.material.opacity = id === "moon" ? 0.55 : 0;
  }

  function reStyleOrbit(line, on) {
    line.material.opacity = on ? 0.55 : line.userData.baseOpacity;
    line.material.color.set(on ? 0xbfe0ff : line.material.color);
  }

  /* 相机飞行（由外部提供 cameraman） */
  let fly = null;
  function focusOn(id, camera, controls) {
    const isSun = id === "sun";
    const rec = bodies[id];
    if (!rec && !isSun) return;
    const target = isSun ? SUN : rec.cfg;
    const R = isSun ? SUN_RADIUS : rec.R;
    const dist = Math.max(target.focus ?? 2, R * 3.4, 0.35);

    const fromPos = camera.position.clone();
    const fromTarget = controls.target.clone();
    const objPos = isSun ? new THREE.Vector3(0, 0, 0) : worldPosOf(rec).clone();

    // 目标方向：优先取「向阳侧 + 侧向」的斜视角，保证能看到被照亮的一面
    let dir = new THREE.Vector3().subVectors(fromPos, fromTarget);
    if (dir.lengthSq() < 1e-6) dir.set(0.3, 0.4, 1);
    dir.normalize();
    if (!isSun) {
      const toSun = objPos.clone().multiplyScalar(-1).normalize();
      // 侧向 = 当前相机方向去掉朝向太阳的分量
      const side = dir.clone().addScaledVector(toSun, -dir.dot(toSun));
      if (side.lengthSq() < 1e-4) side.set(toSun.z, 0.3, -toSun.x);
      side.normalize();
      // 介于垂直与正对之间，形成优美的凸月相
      dir = side.clone().multiplyScalar(0.92).addScaledVector(toSun, 0.34);
      dir.y += 0.24;
      dir.normalize();
    } else {
      dir.add(new THREE.Vector3(0.25, 0.3, 0)).normalize();
    }
    const wantPos = objPos.clone().addScaledVector(dir, dist);
    const dir2 = wantPos.clone().sub(objPos).normalize();

    state.focus = id;
    state.focusDistance = dist;
    fly = {
      t: 0, dur: 1.5,
      fromPos, toPos: wantPos,
      fromTarget, objId: id, dir: dir2,
    };
    if (controls) {
      controls.enableRotate = false;
      controls.minDistance = clamp(dist * 0.32, 0.35, 60);
    }
    setSelected(id);
  }

  /* 切换压缩比例 / 真实距离比例 */
  function setScaleMode(mode) {
    const linear = mode === "real";
    state.scaleMode = linear ? "real" : "compressed";

    for (const rec of planetRecs) {
      const cfg = rec.cfg;
      const newR = linear ? cfg.dist * LINEAR_AU : orbitDistance(cfg.dist);
      const ratio = newR / rec.orbitR;
      rec.orbitR = newR;
      if (rec.realOrbit) {
        // 位置每帧由轨道根数重算；轨道线是日心椭圆，直接绕原点缩放
        if (rec.orbitLine) rec.orbitLine.scale.setScalar(ratio);
      } else {
        rec.holder.position.x = newR;
        if (rec.orbitLine) {
          const e = cfg.ecc || 0.02;
          rec.orbitLine.scale.setScalar(ratio);
          rec.orbitLine.position.x = -newR * e;
        }
      }
      // 行星尺寸在真实模式下略缩小，减少"放大感"
      rec.body.scale.setScalar(linear ? 0.55 : 1);
      // 尾迹基于世界坐标，切换时清空
      if (rec.trail) {
        rec.trail.count = 0;
        rec.trail.geo.setDrawRange(0, 0);
      }
    }

    // 小行星带 / 柯伊伯带：整组按代表半径缩放
    const belt = beltGroup.children[0];
    const kuiper = beltGroup.children[1];
    if (belt) {
      belt.scale.setScalar(linear ? (2.7 * LINEAR_AU) / orbitDistance(2.7) : 1);
    }
    if (kuiper) {
      kuiper.scale.setScalar(linear ? (40 * LINEAR_AU) / orbitDistance(40) : 1);
    }

    // 太阳在真实模式下缩小，避免水星"贴着太阳表面"
    state.scaleSun = linear ? 0.42 : 1;
    // 相机取景
    if (linear) {
      state.home.set(0, 320, 760);
      state.homeTarget.set(0, 0, 80);
    } else {
      state.home.set(0, 52, 114);
      state.homeTarget.set(0, 7, 15);
    }
    return state.scaleMode;
  }

  function focusOverview(camera, controls) {
    state.focus = null;
    fly = {
      t: 0, dur: 1.6,
      fromPos: camera.position.clone(),
      toPos: state.home.clone(),
      fromTarget: controls.target.clone(),
      toTarget: state.homeTarget.clone(),
      objId: null,
    };
    if (controls) {
      controls.enableRotate = false;
      controls.minDistance = 3.4;
    }
    setSelected(null);
  }

  const flyTarget = new THREE.Vector3();
  function updateFly(dt, camera, controls) {
    if (!fly) return false;
    fly.t += dt;
    const k = easeInOutCubic(clamp(fly.t / fly.dur, 0, 1));
    if (fly.objId) {
      const rec = bodies[fly.objId];
      const objPos = fly.objId === "sun"
        ? flyTarget.set(0, 0, 0)
        : worldPosOf(rec, flyTarget);
      controls.target.lerpVectors(fly.fromTarget, objPos, k);
      const to = objPos.clone().addScaledVector(fly.dir, state.focusDistance);
      camera.position.lerpVectors(fly.fromPos, to, k);
    } else {
      camera.position.lerpVectors(fly.fromPos, fly.toPos, k);
      controls.target.lerpVectors(fly.fromTarget, fly.toTarget, k);
    }
    if (fly.t >= fly.dur) {
      fly = null;
      controls.enableRotate = true;
      return false;
    }
    return true;
  }

  /* 聚焦状态下：相机与目标一起平移，保持相对视角 */
  function followFocus(camera, controls) {
    if (!state.focus || fly) return;
    const rec = bodies[state.focus];
    if (!rec) return;
    const p = worldPosOf(rec, tmpV);
    const delta = tmpV2.copy(p).sub(controls.target);
    if (delta.lengthSq() > 1e-10) {
      controls.target.copy(p);
      camera.position.add(delta);
    }
  }

  /* ----------------------------- 拾取 ----------------------------- */
  function pick(ndcX, ndcY, camera) {
    pointer.set(ndcX, ndcY);
    raycaster.setFromCamera(pointer, camera);
    const meshes = pickables.map((p) => p.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length) {
      const hit = hits[0];
      const rec = pickables.find((p) => p.mesh === hit.object);
      if (rec) return rec.data;
    }
    // 宽松拾取：天体在屏幕上的投影半径
    let best = null, bestD = Infinity;
    for (const p of pickables) {
      const wp = p.mesh.getWorldPosition(tmpV).clone();
      const dist = camera.position.distanceTo(wp);
      const proj = wp.clone().project(camera);
      if (proj.z > 1) continue;
      const dx = proj.x - ndcX, dy = proj.y - ndcY;
      const screenR = Math.max(
        0.012, (p.reach / (dist * Math.tan((camera.fov * DEG) / 2))) * 0.9
      );
      const d = Math.hypot(dx, dy);
      if (d < screenR * 1.15 && d < bestD) { bestD = d; best = p.data; }
    }
    return best;
  }

  /* ----------------------------- 标签 ----------------------------- */
  const labelRegistry = [];
  function registerLabel(id, el, kind = "body") {
    const rec = { id, el, kind };
    labelRegistry.push(rec);
    return rec;
  }

  /* 标签投影 + 屏幕空间避让（简单的贪心下推） */
  const labelRects = [];
  function updateLabels(camera, width, height) {
    labelRects.length = 0;
    const items = [];
    for (const lr of labelRegistry) {
      let pos = null;
      if (lr.kind === "body") {
        const rec = bodies[lr.id];
        if (lr.id === "sun") pos = new THREE.Vector3(0, 0, 0);
        else if (rec) pos = worldPosOf(rec, tmpV);
      }
      if (!pos) { lr.el.style.display = "none"; continue; }
      const p = pos.clone().project(camera);
      if (p.z > 1 || p.z < -1) { lr.el.style.display = "none"; continue; }
      const x = (p.x * 0.5 + 0.5) * width;
      const y = (-p.y * 0.5 + 0.5) * height;
      if (x < -60 || x > width + 60 || y < 30 || y > height - 30) {
        lr.el.style.display = "none";
        continue;
      }
      lr.el.style.display = "";
      const dist = camera.position.distanceTo(pos);
      const scale = clamp(1.55 - dist / 800, 0.74, 1.08);
      lr.el.style.transform = `translate(-50%,-50%) scale(${scale.toFixed(3)})`;
      lr.el.style.left = x.toFixed(1) + "px";
      lr.el.style.top = y.toFixed(1) + "px";
      const w = lr.el.offsetWidth * scale + 8;
      const h = 20 * scale;
      items.push({ lr, x, y, w, h, dist });
    }

    // 贪心避让：近的优先占用空间，上下就近偏移寻找空位
    items.sort((a, b) => a.dist - b.dist);
    for (const it of items) {
      const w = it.w, h = it.h;
      const baseX = it.x - w / 2;
      const baseY = it.y - h / 2;
      let placed = null;
      for (let attempt = 0; attempt < 24 && !placed; attempt++) {
        const ring = Math.floor(attempt / 2) + 1;
        const dir = attempt % 2 === 0 ? 1 : -1;
        const y = baseY + dir * ring * (h + 4);
        let hit = false;
        for (const r of labelRects) {
          if (baseX < r.x + r.w && baseX + w > r.x && y < r.y + r.h && y + h > r.y) { hit = true; break; }
        }
        if (!hit) placed = { x: baseX, y };
      }
      const p = placed || { x: baseX, y: baseY };
      labelRects.push({ x: p.x, y: p.y, w, h });
      const newTop = p.y + h / 2;
      if (Math.abs(newTop - it.y) > 1.5) it.lr.el.style.top = newTop.toFixed(1) + "px";
    }
  }

  /* ----------------------------- 每帧更新 ----------------------------- */
  function update(dt, elapsed, camera, controls) {
    if (state.realTime) {
      state.days = (Date.now() - J2000) / DAY_MS;
    } else if (state.playing) {
      state.days += dt * state.daysPerSecond * state.speed;
    }

    // 自转倍率：真实自转太快，做 1/20 起步的减速
    const rotFactor = 0.05 * Math.pow(Math.max(state.speed, 0.001), 0.55);

    updateOrbits(state.days, state.days * rotFactor);
    updateTrails(dt);

    sunMat.uniforms.uTime.value = elapsed;
    const pulse = 1 + Math.sin(elapsed * 0.9) * 0.012;
    const evo = state.evoScale || 1;
    sunMesh.scale.setScalar((state.evoSunScale || 1) * (state.scaleSun || 1));
    // 镜头靠近太阳时收一收日冕，避免整屏泛白
    if (camera) {
      const dSun = camera.position.length();
      const near = clamp((dSun - 7) / 34, 0.1, 1);
      coronaA.material.opacity = 0.55 * near * (state.evoScale > 2 ? 0.5 : 1);
      coronaB.material.opacity = 0.28 * near;
      coronaC.material.opacity = 0.16 * near * near;
    }
    coronaA.scale.setScalar(SUN_RADIUS * 5.2 * pulse * evo);
    coronaB.scale.setScalar(SUN_RADIUS * 11 * pulse * evo);
    coronaC.scale.setScalar(SUN_RADIUS * (25 + Math.sin(elapsed * 0.45) * 1.6) * (state.evoScale || 1));

    // 光照：真实 vs 增强
    if (state.realLight) {
      sunLight.decay = 2;
      sunLight.intensity = 2600;
      ambient.intensity = 0.03;
    } else {
      sunLight.decay = 0;
      sunLight.intensity = 2.6;
      ambient.intensity = 0.09;
    }

    // 大气 uniform：太阳在原点
    for (const rec of planetRecs) {
      if (rec.atmo) {
        rec.atmo.material.uniforms.uSun.value.set(0, 0, 0);
        rec.atmo.material.uniforms.uIntensity.value =
          (rec.cfg.atmosphere.intensity ?? 1) *
          (state.selected === rec.cfg.id ? 1.4 : 1) *
          state.qAtmo;
      }
      // 行星光点随距离淡出，近看时由真实球体接管
      if (rec.ringMesh) {
        const p = rec.holder.getWorldPosition(new THREE.Vector3());
        rec.ringMesh.material.uniforms.uPlanet.value.copy(p);
        rec.ringMesh.material.uniforms.uSun.value.set(0, 0, 0);
      }
      if (rec.glow) {
        rec.glow.visible = state.qGlow;
        if (state.qGlow) {
          const d = camera.position.distanceTo(rec.holder.getWorldPosition(tmpV));
          const k = smoothstep(8, 40, d);
          const base = rec.cfg.atmosphere?.glow ?? 0.34;
          rec.glow.material.opacity = base * (0.62 + 1.3 * k);
          rec.glow.scale.setScalar(Math.max(rec.R * 1.9, d * 0.013));
        }
      }
    }

    updateTrailOpacity(camera);
    tweens.update(dt);
  }

  /* 在 controls.update() 之前调用：飞行动画 */
  function preCamera(dt, camera, controls) {
    if (fly) { updateFly(dt, camera, controls); return true; }
    return false;
  }

  /* 在 controls.update() 之后调用：聚焦跟随 */
  function postCamera(camera, controls) {
    if (!fly) followFocus(camera, controls);
  }

  /* ----------------------------- 时间显示 ----------------------------- */
  function clockText() {
    const d = new Date(J2000 + state.days * DAY_MS);
    const p2 = (n) => String(n).padStart(2, "0");
    return {
      date: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`,
      time: `${p2(d.getHours())}:${p2(d.getMinutes())}`,
      days: state.days,
    };
  }

  const ready = Promise.all(textureJobs);

  return {
    root, bodies, planetRecs, starEntries, starLayer, sunMesh, sunMat, sunLight,
    state, labelRegistry, pickables, orbitLines, beltGroup, coronaA, coronaB, coronaC,
    ready, tweens,
    registerLabel, setSelected, focusOn, focusOverview, pick, setScaleMode,
    update, updateLabels, clockText, worldPosOf, preCamera, postCamera,
    setOrbitsVisible(v) { state.showOrbits = v; for (const l of orbitLines) l.visible = v; },
    setLabelsVisible(v) { state.showLabels = v; },
    setStarLayer(v) { starLayer.visible = v; },
    setSpeed(s) { state.speed = s; state.realTime = false; },
    setPlaying(p) { state.playing = p; },
    setDays(d) { state.days = d; state.realTime = false; },
    setRealTime(v) {
      state.realTime = !!v;
      if (v) state.days = (Date.now() - J2000) / DAY_MS;
    },
    msToDays(ms) { return (ms - J2000) / DAY_MS; },
    daysToMs(d) { return J2000 + d * DAY_MS; },
    get focusId() { return state.focus; },
    /** 画质档位：光点 / 大气 / 小行星带 / 尾迹 */
    setQuality(q) {
      state.qGlow = q.glow !== false;
      state.qAtmo = q.atmosphere ?? 1;
      state.qAsteroids = q.asteroids ?? 1;
      state.qTrails = q.trails !== false;
      for (const rec of planetRecs) {
        if (rec.glow) rec.glow.visible = state.qGlow;
        if (rec.trail) rec.trail.line.visible = state.qTrails;
      }
      const belt = beltGroup.children[0];
      if (belt && belt.isInstancedMesh) {
        belt.count = Math.max(200, Math.round(BELT.count * state.qAsteroids));
      }
      const kuiper = beltGroup.children[1];
      if (kuiper && kuiper.isPoints) {
        kuiper.geometry.setDrawRange(0, Math.max(300, Math.round(KUIPER.count * state.qAsteroids)));
      }
    },
    dispose() {
      for (const d of disposables) d.dispose && d.dispose();
    },
  };
}
