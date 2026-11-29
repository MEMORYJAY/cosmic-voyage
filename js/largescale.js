import * as THREE from "three";
import { TAU, rand, clamp } from "./util.js";

/* ==================================================================
 *  更大尺度：室女座星系团 / 拉尼亚凯亚超星系团
 *  单位与坐标都是"示意"，但天体数量、距离、方位按真实数据摆放
 * ================================================================== */

const GLOW_RAMP = [
  [0, "rgba(255,255,255,1)"],
  [0.18, "rgba(255,240,210,0.7)"],
  [0.55, "rgba(160,190,255,0.16)"],
  [1, "rgba(0,0,0,0)"],
];

function radialTexture(stops) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [t, c] of stops) g.addColorStop(t, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(cv);
}

/* 一团"星系"点云：中心密、边缘疏 */
function galaxyCloud({ count = 500, radius = 1, color = 0xbfd4ff, size = 0.06, seed = 7 }) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color(color);
  let s = Math.abs(Math.round(seed * 9301)) % 2147483647 || 12345;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    if (s < 0) s += 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < count; i++) {
    // 体积内均匀分布，再向中心压缩
    const r = Math.pow(rnd(), 0.75) * radius;
    const a = rnd() * TAU;
    const b = Math.acos(2 * rnd() - 1);
    pos[i * 3] = r * Math.sin(b) * Math.cos(a);
    pos[i * 3 + 1] = r * Math.cos(b) * 0.55;
    pos[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
    const k = 0.6 + rnd() * 0.5;
    col[i * 3] = c.r * k;
    col[i * 3 + 1] = c.g * k;
    col[i * 3 + 2] = c.b * k;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size, vertexColors: true, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, geo, mat };
}

/* 星系团里的单个星系：一个小光点 + 光晕 */
function galaxyDot(glowTex, color, size = 0.35, opacity = 0.85) {
  const g = new THREE.Group();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  halo.scale.setScalar(size * 3.2);
  const core = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffffff, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  core.scale.setScalar(size);
  g.add(halo, core);
  return g;
}

/* ---------------- 室女座星系团 ---------------- */
export function buildVirgo() {
  const group = new THREE.Group();
  group.name = "virgo";
  const labels = [];
  const disposables = [];
  const qualityTargets = [];
  const glowTex = radialTexture(GLOW_RAMP);
  disposables.push(glowTex);

  // 1 单位 = 2 百万光年；室女座星系团半径约 7.5 Mly
  const R = 3.8;
  const cloud = galaxyCloud({ count: 2600, radius: R, color: 0xcdd9ff, size: 0.13, seed: 13 });
  group.add(cloud.points);
  disposables.push(cloud.geo, cloud.mat);
  qualityTargets.push({ geo: cloud.geo, full: 2600 });

  // 中心巨椭圆 M87
  const m87 = galaxyDot(glowTex, 0xffe9b8, 0.95, 0.98);
  group.add(m87);
  disposables.push(...m87.children.map((c) => c.material));

  // 其他亮成员
  const members = [
    { id: "m49", zh: "M49", en: "Virgo A 团成员", pos: [-2.2, 0.6, 1.4], size: 0.34, color: 0xfff0cc },
    { id: "m60", zh: "M60", en: "NGC 4649", pos: [1.9, -0.5, 2.3], size: 0.3, color: 0xffe6b8 },
    { id: "m84", zh: "M84", en: "NGC 4374", pos: [0.9, 0.3, -1.9], size: 0.28, color: 0xffe0b0 },
    { id: "m86", zh: "M86", en: "NGC 4406", pos: [1.5, -0.2, -1.2], size: 0.28, color: 0xffe0b0 },
    { id: "m90", zh: "M90", en: "NGC 4569", pos: [-1.4, 0.5, -2.4], size: 0.26, color: 0xcfe0ff },
    { id: "m104", zh: "M104 草帽星系", en: "Sombrero (前景)", pos: [-3.6, -1.1, -2.8], size: 0.3, color: 0xfff2d8 },
  ];
  for (const m of members) {
    const d = galaxyDot(glowTex, m.color, m.size, 0.8);
    d.position.set(...m.pos);
    group.add(d);
    disposables.push(...d.children.map((c) => c.material));
    labels.push({ id: m.id, zh: m.zh, en: m.en, pos: new THREE.Vector3(...m.pos), level: "virgo", small: true });
  }

  // M87 的喷流（示意）
  {
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const t = i / 39;
      pts.push(new THREE.Vector3(t * 1.6, t * 0.35, -t * 0.5 + (Math.random() - 0.5) * 0.05 * t));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x9fd0ff, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    group.add(new THREE.Line(geo, mat));
    disposables.push(geo, mat);
  }

  // 本星系群的位置（距室女座 5400 万光年）
  const lgPos = new THREE.Vector3(12, 2.5, 6);
  const lg = galaxyDot(glowTex, 0xffd9a0, 0.32, 0.9);
  lg.position.copy(lgPos);
  group.add(lg);
  disposables.push(...lg.children.map((c) => c.material));
  labels.push({ id: "localgroup", zh: "本星系群", en: "Local Group · 5400 万光年", pos: lgPos.clone(), level: "virgo" });

  // 本星系群 → 室女座 的连线
  {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), lgPos.clone()]);
    const mat = new THREE.LineDashedMaterial({
      color: 0x6fa8ff, transparent: true, opacity: 0.28,
      dashSize: 0.4, gapSize: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    group.add(line);
    disposables.push(geo, mat);
  }

  labels.push({ id: "m87", zh: "M87", en: "室女座 A · 黑洞所在地", pos: new THREE.Vector3(0, 0, 0), level: "virgo" });
  labels.push({ id: "virgo-t", zh: "室女座星系团", en: "VIRGO CLUSTER · 1300+ 星系", pos: new THREE.Vector3(0, 1.4, 0), level: "virgo", big: true });

  return { group, labels, disposables, qualityTargets };
}

/* ---------------- 拉尼亚凯亚超星系团 ---------------- */
export function buildLaniakea() {
  const group = new THREE.Group();
  group.name = "laniakea";
  const labels = [];
  const disposables = [];
  const qualityTargets = [];
  const glowTex = radialTexture(GLOW_RAMP);
  disposables.push(glowTex);

  // 1 单位 = 20 百万光年；拉尼亚凯亚直径约 5.2 亿光年 ≈ 26 单位半径
  const R = 26;

  /* 骨节：几个超星系团/巨引源 */
  const nodes = [
    { id: "virgo", zh: "室女座星系团", en: "Virgo Cluster", pos: [2, 1.5, 0], r: 1.6 },
    { id: "hydra", zh: "长蛇-半人马超星系团", en: "Hydra–Centaurus", pos: [-9, -2, 6], r: 3.2 },
    { id: "norma", zh: "矩尺座星系团", en: "Norma Cluster", pos: [-6, 2, -9], r: 2.4 },
    { id: "ga", zh: "巨引源", en: "Great Attractor", pos: [-14, -3, 1], r: 3.6 },
    { id: "fornax", zh: "天炉座星系团", en: "Fornax Cluster", pos: [7, -3, -8], r: 2.0 },
    { id: "pavo", zh: "孔雀-印第安超星系团", en: "Pavo–Indus", pos: [12, 3, 9], r: 2.6 },
    { id: "centaurus", zh: "半人马座 A / M83 群", en: "Centaurus A Group", pos: [6, 0.5, 5], r: 1.4 },
  ];

  for (const n of nodes) {
    const cloud = galaxyCloud({ count: 700, radius: n.r, color: 0xc9d7ff, size: 0.55, seed: n.pos[0] * 7 + 3 });
    cloud.points.position.set(...n.pos);
    group.add(cloud.points);
    disposables.push(cloud.geo, cloud.mat);
    qualityTargets.push({ geo: cloud.geo, full: 700 });

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xbfd4ff, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(n.r * 3.4);
    glow.position.set(...n.pos);
    group.add(glow);
    disposables.push(glow.material);

    labels.push({
      id: n.id, zh: n.zh, en: n.en,
      pos: new THREE.Vector3(...n.pos), level: "laniakea",
      big: n.id === "virgo" || n.id === "ga",
      small: n.id !== "virgo" && n.id !== "ga",
    });
  }

  /* 纤维状结构：节点之间用稀疏点串起来 */
  const fibers = [
    ["virgo", "fornax"], ["virgo", "hydra"], ["virgo", "pavo"], ["hydra", "ga"],
    ["ga", "norma"], ["norma", "hydra"], ["virgo", "norma"], ["centaurus", "virgo"],
    ["centaurus", "hydra"], ["pavo", "fornax"],
  ];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  for (const [a, b] of fibers) {
    const A = new THREE.Vector3(...byId[a].pos);
    const B = new THREE.Vector3(...byId[b].pos);
    const n = 90;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = A.clone().lerp(B, t);
      // 轻微弯曲与抖动，像纤维
      const wobble = Math.sin(t * Math.PI) * 1.6;
      p.x += (Math.random() - 0.5) * 0.8 + wobble * 0.3;
      p.y += (Math.random() - 0.5) * 0.8;
      p.z += (Math.random() - 0.5) * 0.8 + wobble * 0.3;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.85, color: 0x7fa8e8, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    group.add(pts);
    disposables.push(geo, mat);
    qualityTargets.push({ geo, full: n });
  }

  /* 本星系群在边缘 */
  const lgPos = new THREE.Vector3(16, 1, 13);
  const lg = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  lg.scale.setScalar(2.2);
  lg.position.copy(lgPos);
  group.add(lg);
  disposables.push(lg.material);
  labels.push({ id: "lg", zh: "本星系群", en: "Local Group（我们在这里）", pos: lgPos.clone(), level: "laniakea", big: true });

  // 边界示意：一个很淡的球壳
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(R, 40, 28),
    new THREE.MeshBasicMaterial({
      color: 0x3f5f9f, transparent: true, opacity: 0.05,
      side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  group.add(shell);
  disposables.push(shell.geometry, shell.material);

  labels.push({ id: "laniakea-t", zh: "拉尼亚凯亚超星系团", en: "LANIAKEA SUPERCLUSTER · 5.2 亿光年", pos: new THREE.Vector3(0, 12, 0), level: "laniakea", big: true });

  return { group, labels, disposables, qualityTargets };
}
