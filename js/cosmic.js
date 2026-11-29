import * as THREE from "three";
import { makeGlowTexture, rand, TAU, clamp } from "./util.js";
import { buildVirgo, buildLaniakea } from "./largescale.js";

/* ==================================================================
 *  第三个尺度：本星系群 + 宇宙微波背景
 *  单位：1 单位 = 10 万光年（银河系直径 ≈ 1 单位，但星系尺寸做了放大）
 * ================================================================== */

export const LG = {
  mwRadius: 3.0,
  m31: { pos: [26, 6, 14], radius: 5.0 },
  m33: { pos: [31, 8, 17], radius: 1.9 },
  lmc: { pos: [4.2, -1.2, 2.6], radius: 1.0 },
  smc: { pos: [5.4, -1.8, 3.4], radius: 0.62 },
  dwarfs: 22,
};

const DISC_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / dist), 1.0, 9.0);
  }
`;
const DISC_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.0, d), 1.8);
    gl_FragColor = vec4(vColor, a);
  }
`;

/* 生成一个盘星系：核球 + 悬臂 + 拉伸成椭圆（按倾角） */
function buildGalaxy({ radius, count = 2600, colorCore = 0xffe0b0, colorArm = 0x9fc4ff, seed = 1, arms = 2, thickness = 0.12 }) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const core = new THREE.Color(colorCore);
  const armC = new THREE.Color(colorArm);
  const tmp = new THREE.Color();
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

  for (let i = 0; i < count; i++) {
    const isCore = rnd() < 0.22;
    let x, y, z, c;
    if (isCore) {
      const r = Math.pow(rnd(), 2.0) * radius * 0.24;
      const a = rnd() * TAU;
      const b = Math.acos(2 * rnd() - 1);
      x = r * Math.sin(b) * Math.cos(a);
      z = r * Math.sin(b) * Math.sin(a);
      y = r * Math.cos(b) * 0.7;
      c = core.clone();
    } else {
      const r = radius * (0.16 + Math.pow(rnd(), 1.5) * 0.98);
      const arm = Math.floor(rnd() * arms);
      const theta = (r / radius) * 1.8 + (arm / arms) * TAU + (rnd() - 0.5) * 0.7;
      const spread = radius * 0.10 * (1 + r / radius);
      x = Math.cos(theta) * r + (rnd() - 0.5) * spread;
      z = Math.sin(theta) * r + (rnd() - 0.5) * spread;
      y = (rnd() - 0.5) * radius * thickness;
      c = armC.clone().lerp(core, clamp(1 - r / radius, 0, 1) * 0.45);
    }
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    const b = 0.16 + rnd() * 0.26;
    col[i * 3] = c.r * b;
    col[i * 3 + 1] = c.g * b;
    col[i * 3 + 2] = c.b * b;
    size[i] = 0.4 + rnd() * 0.8;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: DISC_VERT,
    fragmentShader: DISC_FRAG,
    uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, geo, mat };
}

/* 宇宙微波背景：程序化温度涨落贴图 */
function makeCMBTexture(w = 1024, h = 512) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d");
  const img = g.createImageData(w, h);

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
    const top = a + (b - a) * tx, bot = c + (d - c) * tx;
    return top + (bot - top) * ty;
  };

  // 先算出一整张噪声场，再按真实极值归一化，保证红蓝斑块对比
  const field = new Float32Array(w * h);
  let vmin = Infinity, vmax = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0, amp = 0.55, f = 3;
      for (let o = 0; o < 6; o++) {
        v += n2((x / w) * f, (y / h) * f, o + 7) * amp;
        amp *= 0.55;
        f *= 2.3;
      }
      const idx = y * w + x;
      field[idx] = v;
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
    }
  }

  // 冷暖色标：深蓝（冷斑）→ 米白 → 深红（热斑）
  const cold = [38, 58, 150], mid = [236, 230, 214], hot = [150, 42, 28];
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const span = Math.max(1e-6, vmax - vmin);

  for (let i = 0; i < w * h; i++) {
    const t = Math.pow(clamp((field[i] - vmin) / span, 0, 1), 1.1);
    const c = t < 0.5 ? lerp3(cold, mid, t * 2) : lerp3(mid, hot, (t - 0.5) * 2);
    const px = i * 4;
    img.data[px] = c[0];
    img.data[px + 1] = c[1];
    img.data[px + 2] = c[2];
    img.data[px + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createCosmic() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010206);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 5000);
  camera.position.set(12, 26, 44);

  const group = new THREE.Group();
  scene.add(group);

  const disposables = [];
  const glowTex = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.18, "rgba(255,236,200,0.6)"],
    [0.5, "rgba(180,200,255,0.12)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(glowTex);

  /* ---------------- 银河系 ---------------- */
  const mw = buildGalaxy({ radius: LG.mwRadius, count: 3200, seed: 11, arms: 4 });
  group.add(mw.points);
  disposables.push(mw.geo, mw.mat);
  const mwGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffe9c8, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  mwGlow.scale.setScalar(LG.mwRadius * 2.6);
  group.add(mwGlow);
  disposables.push(mwGlow.material);

  /* ---------------- 仙女座 M31 ---------------- */
  const m31 = buildGalaxy({ radius: LG.m31.radius, count: 5200, seed: 23, arms: 2, colorCore: 0xffe9c4, colorArm: 0x9db9e8, thickness: 0.12 });
  const m31Group = new THREE.Group();
  m31Group.add(m31.points);
  m31Group.position.set(...LG.m31.pos);
  m31Group.rotation.set(1.05, 0.5, -0.25);
  group.add(m31Group);
  disposables.push(m31.geo, m31.mat);
  const m31Glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffe6c0, transparent: true, opacity: 0.32,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  m31Glow.scale.setScalar(LG.m31.radius * 2.4);
  m31Group.add(m31Glow);
  disposables.push(m31Glow.material);

  /* ---------------- 三角座 M33 ---------------- */
  const m33 = buildGalaxy({ radius: LG.m33.radius, count: 1800, seed: 37, arms: 2, colorArm: 0x9fc0ff });
  const m33Group = new THREE.Group();
  m33Group.add(m33.points);
  m33Group.position.set(...LG.m33.pos);
  m33Group.rotation.set(1.2, 0.2, 0.5);
  group.add(m33Group);
  disposables.push(m33.geo, m33.mat);

  /* ---------------- 麦哲伦云 ---------------- */
  const lmc = buildGalaxy({ radius: LG.lmc.radius, count: 900, seed: 41, arms: 1, colorCore: 0xd9e6ff, colorArm: 0xbcd4ff, thickness: 0.3 });
  const lmcGroup = new THREE.Group();
  lmcGroup.add(lmc.points);
  lmcGroup.position.set(...LG.lmc.pos);
  group.add(lmcGroup);
  disposables.push(lmc.geo, lmc.mat);

  const smc = buildGalaxy({ radius: LG.smc.radius, count: 520, seed: 43, arms: 1, colorCore: 0xd9e6ff, colorArm: 0xa8c4ff, thickness: 0.35 });
  const smcGroup = new THREE.Group();
  smcGroup.add(smc.points);
  smcGroup.position.set(...LG.smc.pos);
  group.add(smcGroup);
  disposables.push(smc.geo, smc.mat);

  /* ---------------- 卫星矮星系（本星系群已知成员） ---------------- */
  const LOCAL_DWARFS = [
    { id: "sagittarius", zh: "人马座矮椭圆星系", en: "Sagittarius Dwarf · 7 万光年", pos: [2.4, -0.8, 1.6], size: 0.55 },
    { id: "canismajor", zh: "大犬座矮星系", en: "Canis Major Dwarf · 2.5 万光年", pos: [1.2, -0.4, 2.2], size: 0.45 },
    { id: "sculptor", zh: "玉夫座矮星系", en: "Sculptor Dwarf · 29 万光年", pos: [-3.4, 0.7, -2.1], size: 0.4 },
    { id: "fornaxdw", zh: "天炉座矮星系", en: "Fornax Dwarf · 46 万光年", pos: [-4.6, -1.1, 1.2], size: 0.42 },
    { id: "leoi", zh: "狮子座 I", en: "Leo I · 82 万光年", pos: [5.2, 0.4, 1.1], size: 0.4 },
    { id: "leoii", zh: "狮子座 II", en: "Leo II · 69 万光年", pos: [4.8, -0.6, 2.4], size: 0.36 },
    { id: "ursaminor", zh: "小熊座矮星系", en: "Ursa Minor Dwarf · 24 万光年", pos: [0.6, 1.4, -3.1], size: 0.34 },
    { id: "dracodw", zh: "天龙座矮星系", en: "Draco Dwarf · 26 万光年", pos: [-1.4, 1.8, -3.4], size: 0.34 },
    { id: "carina", zh: "船底座矮星系", en: "Carina Dwarf · 33 万光年", pos: [-2.6, -1.6, 3.4], size: 0.34 },
    { id: "sextans", zh: "六分仪座矮星系", en: "Sextans Dwarf · 29 万光年", pos: [3.8, -1.3, -2.6], size: 0.34 },
    { id: "uma1", zh: "大熊座矮星系 I", en: "Ursa Major I · 33 万光年", pos: [-3.1, 1.2, 2.8], size: 0.3 },
    { id: "uma2", zh: "大熊座矮星系 II", en: "Ursa Major II · 30 万光年", pos: [-2.2, 1.6, 3.6], size: 0.3 },
    { id: "phoenix", zh: "凤凰座矮星系", en: "Phoenix Dwarf · 140 万光年", pos: [7.4, -1.8, 3.2], size: 0.34 },
    { id: "tucana", zh: "杜鹃座矮星系", en: "Tucana Dwarf · 290 万光年", pos: [-8.2, -0.9, 5.6], size: 0.32 },
    { id: "cetus", zh: "鲸鱼座矮星系", en: "Cetus Dwarf · 260 万光年", pos: [9.2, 1.2, -5.4], size: 0.32 },
    { id: "pegasus", zh: "飞马座矮星系", en: "Pegasus Dwarf · 300 万光年", pos: [-6.6, 2.4, -6.8], size: 0.32 },
    { id: "leoa", zh: "狮子座 A", en: "Leo A · 260 万光年", pos: [7.8, 1.6, 5.8], size: 0.32 },
    { id: "aquarius", zh: "宝瓶座矮星系", en: "Aquarius Dwarf · 310 万光年", pos: [-7.8, -2.2, 6.2], size: 0.3 },
    { id: "m32", zh: "M32", en: "M32 · 仙女座伴星系", pos: [24.6, 7.6, 18.6], size: 0.5 },
    { id: "m110", zh: "M110", en: "M110 · 仙女座伴星系", pos: [22.2, 7.0, 16.6], size: 0.48 },
    { id: "ngc185", zh: "NGC 185", en: "NGC 185 · 仙女座伴星系", pos: [25.2, 5.2, 16.2], size: 0.42 },
    { id: "ngc147", zh: "NGC 147", en: "NGC 147 · 仙女座伴星系", pos: [25.8, 5.6, 15.4], size: 0.42 },
    { id: "and1", zh: "仙女座 I", en: "Andromeda I · 250 万光年", pos: [21.2, 9.4, 21.6], size: 0.3 },
    { id: "and2", zh: "仙女座 II", en: "Andromeda II · 250 万光年", pos: [22.4, 9.8, 22.4], size: 0.3 },
    { id: "and7", zh: "仙女座 VII", en: "Andromeda VII · 250 万光年", pos: [27.2, 9.2, 20.2], size: 0.3 },
  ];
  const dwarfGeo = new THREE.BufferGeometry();
  const dwarfPos = new Float32Array(LOCAL_DWARFS.length * 3);
  const dwarfCol = new Float32Array(LOCAL_DWARFS.length * 3);
  LOCAL_DWARFS.forEach((d, i) => {
    dwarfPos[i * 3] = d.pos[0];
    dwarfPos[i * 3 + 1] = d.pos[1];
    dwarfPos[i * 3 + 2] = d.pos[2];
    dwarfCol[i * 3] = 0.7; dwarfCol[i * 3 + 1] = 0.78; dwarfCol[i * 3 + 2] = 1.0;
  });
  dwarfGeo.setAttribute("position", new THREE.BufferAttribute(dwarfPos, 3));
  dwarfGeo.setAttribute("color", new THREE.BufferAttribute(dwarfCol, 3));
  const dwarfMat = new THREE.PointsMaterial({
    size: 0.45, sizeAttenuation: true, vertexColors: true,
    transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dwarfs = new THREE.Points(dwarfGeo, dwarfMat);
  dwarfs.frustumCulled = false;
  group.add(dwarfs);
  disposables.push(dwarfGeo, dwarfMat);

  // 每个矮星系一个小光晕，方便点击前的视觉识别
  for (const d of LOCAL_DWARFS) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xbcd0ff, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.setScalar(d.size * 2.4);
    halo.position.set(...d.pos);
    group.add(halo);
    disposables.push(halo.material);
  }

  /* ---------------- 太阳系位置标记 ---------------- */
  const sunMark = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  sunMark.scale.setScalar(0.9);
  sunMark.position.set(LG.mwRadius * 0.55, 0.1, LG.mwRadius * 0.2);
  group.add(sunMark);
  disposables.push(sunMark.material);

  /* ---------------- 宇宙微波背景 ---------------- */
  const cmbTex = makeCMBTexture();
  disposables.push(cmbTex);
  const cmb = new THREE.Mesh(
    new THREE.SphereGeometry(160, 64, 40),
    new THREE.MeshBasicMaterial({ map: cmbTex, side: THREE.BackSide, toneMapped: false, color: 0xcfcfd8 })
  );
  cmb.visible = false;
  scene.add(cmb);

  const cmbGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0x9fb8ff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  cmbGlow.scale.setScalar(420);
  cmbGlow.visible = false;
  scene.add(cmbGlow);
  disposables.push(cmbGlow.material);

  /* ---------------- 更大尺度：室女座星系团 / 拉尼亚凯亚 ---------------- */
  const virgo = buildVirgo();
  virgo.group.visible = false;
  scene.add(virgo.group);
  const laniakea = buildLaniakea();
  laniakea.group.visible = false;
  scene.add(laniakea.group);

  /* ---------------- 标签 ---------------- */
  const labelsData = [
    { id: "mw", zh: "银河系", en: "Milky Way", pos: new THREE.Vector3(0, 0, 0), offset: 40, level: "local" },
    { id: "m31", zh: "仙女座星系", en: "M31 · 250 万光年", pos: new THREE.Vector3(...LG.m31.pos), offset: 30, level: "local" },
    { id: "m33", zh: "三角座星系", en: "M33 · 273 万光年", pos: new THREE.Vector3(...LG.m33.pos), offset: 26, level: "local" },
    { id: "lmc", zh: "大麦哲伦云", en: "LMC · 16 万光年", pos: new THREE.Vector3(...LG.lmc.pos), offset: 16, level: "local" },
    { id: "smc", zh: "小麦哲伦云", en: "SMC · 20 万光年", pos: new THREE.Vector3(...LG.smc.pos), offset: 14, level: "local" },
    { id: "sun", zh: "太阳系", en: "SOLAR SYSTEM", pos: sunMark.position.clone(), offset: 18, level: "local" },
    ...LOCAL_DWARFS.map((d) => ({
      id: d.id, zh: d.zh, en: d.en, pos: new THREE.Vector3(...d.pos), level: "local", small: true,
    })),
    ...virgo.labels,
    ...laniakea.labels,
  ];

  /* ---------------- 状态 ---------------- */
  const state = { mode: "group", autoRotate: false, t: 0, level: "local" };
  const tmp = new THREE.Vector3();

  function update(dt) {
    state.t += dt;
    if (state.autoRotate) group.rotation.y += dt * 0.02;
    // 星系缓慢自转
    mw.points.rotation.y += dt * 0.03;
    m31.points.rotation.y += dt * 0.025;
    m33.points.rotation.y += dt * 0.03;
    // 太阳标记呼吸
    sunMark.material.opacity = 0.6 + Math.sin(state.t * 2.2) * 0.2;
    cmb.rotation.y += dt * 0.004;
  }

  function project(v, camera, w, h) {
    tmp.copy(v).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, visible: tmp.z < 1 };
  }

  /* 切到 CMB：隐藏星系，显示背景球 */
  function setLevel(level) {
    state.level = level;
    state.mode = "group";
    group.visible = level === "local";
    virgo.group.visible = level === "virgo";
    laniakea.group.visible = level === "laniakea";
    cmb.visible = false;
    if (level === "local") {
      camera.position.set(14, 34, 56);
    } else if (level === "virgo") {
      camera.position.set(7, 24, 40);
    } else {
      camera.position.set(6, 40, 66);
    }
    return level;
  }

  function setMode(mode) {
    state.mode = mode;
    const isCmb = mode === "cmb";
    group.visible = !isCmb && state.level === "local";
    virgo.group.visible = !isCmb && state.level === "virgo";
    laniakea.group.visible = !isCmb && state.level === "laniakea";
    cmb.visible = isCmb;
    cmbGlow.visible = false;
    camera.position.setW = null;
    if (isCmb) {
      camera.position.set(0, 6, 12);
      cmb.scale.setScalar(1);
    } else {
      camera.position.set(12, 26, 44);
    }
  }

  return {
    scene, camera, group, cmb, labelsData, state,
    update, project, setMode, setLevel, virgo, laniakea,
    setQuality(preset) {
      const low = preset.key === "ultra" || preset.key === "low";
      const limits = low
        ? { mw: 1600, m31: 2400, m33: 800, lmc: 420, smc: 240 }
        : { mw: 3200, m31: 5200, m33: 1800, lmc: 900, smc: 520 };
      mw.geo.setDrawRange(0, limits.mw);
      m31.geo.setDrawRange(0, limits.m31);
      m33.geo.setDrawRange(0, limits.m33);
      lmc.geo.setDrawRange(0, limits.lmc);
      smc.geo.setDrawRange(0, limits.smc);
      mwGlow.visible = !low;
      m31Glow.visible = !low;
      // 室女座 / 拉尼亚凯亚同样降级
      for (const b of [virgo, laniakea]) {
        for (const t of b.qualityTargets || []) {
          t.geo.setDrawRange(0, low ? Math.floor(t.full * 0.4) : t.full);
        }
      }
    },
    setGlow(on) {
      mwGlow.visible = on;
      m31Glow.visible = on;
    },
    dispose() { for (const d of disposables) d.dispose && d.dispose(); },
  };
}
