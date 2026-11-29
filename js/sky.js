import * as THREE from "three";
import { kelvinToRGB, makeGlowTexture, textureFromB64, rand, TAU } from "./util.js";

/* ==================================================================
 *  星空：银河带 + 12 万颗程序恒星 + 星云 + 真实邻近恒星
 *  所有天体都放在一个按银道坐标系旋转的 group 里
 * ================================================================== */

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aTwinkle;
  uniform float uPixelRatio;
  uniform float uTime;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 1.0);
    float tw = 1.0 + 0.35 * sin(uTime * (0.7 + aTwinkle * 2.2) + aTwinkle * 63.0);
    vAlpha = tw;
    gl_PointSize = clamp(aSize * uPixelRatio * (420.0 / dist), 1.0, 30.0);
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.02, d);
    float halo = pow(smoothstep(0.5, 0.0, d), 3.0) * 0.5;
    float a = (core * 0.9 + halo) * vAlpha;
    gl_FragColor = vec4(vColor * (1.0 + core * 0.6), a);
  }
`;

/* ---------------- 银河全景天球（银河坐标 → 方向 → 等距圆柱贴图） ---------------- */
const MILKYWAY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const MILKYWAY_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uGc;    // 银心方向（世界坐标）
  uniform vec3 uPole;  // 北银极方向
  uniform vec3 uSide;  // l=90° 方向
  uniform float uIntensity;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    // 世界方向 → 银道坐标系分量
    float gx = dot(d, uGc);
    float gy = dot(d, uPole);
    float gz = dot(d, uSide);
    float u = atan(gz, gx) * 0.15915494 + 0.5;
    float v = asin(clamp(gy, -1.0, 1.0)) * 0.31830989 + 0.5;
    vec3 c = texture2D(uMap, vec2(u, v)).rgb;
    // 贴图偏暗，抬一点并做柔和的高光压缩
    c = pow(max(c, vec3(0.0)), vec3(0.62)) * uIntensity;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export function createSky({ milkywayB64, starCount = 120000 } = {}) {
  const group = new THREE.Group();
  group.name = "skyLayer";
  const disposables = [];

  /* ---------- 1. 银河全景天球（真实全天图，按银道坐标精确对齐） ---------- */
  let bgTexture = null;
  let dome = null;
  if (milkywayB64) {
    const { tex } = textureFromB64(milkywayB64, { srgb: true, repeat: false, aniso: 4 });
    tex.minFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    bgTexture = tex;
    disposables.push(tex);

    // 银道基向量：黄道坐标 → 世界坐标 (x, z, -y)
    const toWorld = (v) => new THREE.Vector3(v[0], v[2], -v[1]).normalize();
    const gc = toWorld([0.494109, -0.444829, 0.746982]);       // 银心 l=0,b=0
    const pole = toWorld([-0.867666, -0.198076, 0.455984]);    // 北银极
    const side = new THREE.Vector3().crossVectors(gc, pole).normalize(); // l=90°

    const geo = new THREE.SphereGeometry(8800, 64, 40);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uGc: { value: gc },
        uPole: { value: pole },
        uSide: { value: side },
        uIntensity: { value: 2.15 },
      },
      vertexShader: MILKYWAY_VERT,
      fragmentShader: MILKYWAY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    dome = new THREE.Mesh(geo, mat);
    dome.frustumCulled = false;
    dome.renderOrder = -100;
    group.add(dome);
    disposables.push(geo, mat);
  }

  /* ---------- 2. 程序化恒星 ---------- */
  const starGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  const size = new Float32Array(starCount);
  const twk = new Float32Array(starCount);

  const R = 6800;
  const rnd = Math.random;
  const gauss = () => {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  };

  for (let i = 0; i < starCount; i++) {
    // 银河带方向加权：纬度向银道面聚集
    const l = rnd() * TAU;
    const mix = rnd();
    let b;
    if (mix < 0.55) b = Math.pow(rnd(), 2.2) * (rnd() < 0.5 ? 1 : -1) * 0.62; // 银河带
    else b = (rnd() * 2 - 1) * 0.5 * Math.PI;                                  // 全天散布
    const r = R * (0.86 + rnd() * 0.14);
    const cb = Math.cos(b);
    const v = new THREE.Vector3(Math.sin(l) * cb, Math.sin(b), Math.cos(l) * cb).multiplyScalar(r);
    // 转到银道坐标系：银心 +Z
    v.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0);

    pos[i * 3] = v.z;       // 银道面内 → 世界 X（稍后由 group 旋转）
    pos[i * 3 + 1] = v.y;   // 银极
    pos[i * 3 + 2] = v.x;

    // 光谱型随机：M 型最多，O/B 型稀少但明亮
    let k, s;
    const p = rnd();
    const inBand = mix < 0.55;
    if (p < 0.10) { k = 3150 + rnd() * 700; s = 0.55 + rnd() * 0.5; }         // M
    else if (p < 0.38) { k = 3850 + rnd() * 1400; s = 0.7 + rnd() * 0.7; }     // K
    else if (p < 0.70) { k = 5300 + rnd() * 1700; s = 0.9 + rnd() * 0.9; }     // G/F
    else if (p < 0.92) { k = 7200 + rnd() * 3000; s = 1.1 + rnd() * 1.4; }     // A
    else { k = 11000 + rnd() * 16000; s = 1.5 + rnd() * 2.2; }                 // B/O
    const c = kelvinToRGB(k);
    // 银河带里恒星略偏暖、更密
    if (inBand) { c.lerp(new THREE.Color("#ffe6c8"), 0.12); s *= 0.85; }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    size[i] = Math.pow(rnd(), 2.4) * s * 1.35 + 0.32;
    twk[i] = rnd();
  }

  starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  starGeo.setAttribute("aTwinkle", new THREE.BufferAttribute(twk, 1));

  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: true,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -10;
  stars.frustumCulled = false;
  group.add(stars);
  disposables.push(starGeo, starMat);

  /* ---------- 3. 星云（贴近银道面的柔和亮斑） ---------- */
  const nebulaTex = makeGlowTexture([
    [0, "rgba(255,255,255,0.95)"],
    [0.18, "rgba(190,215,255,0.55)"],
    [0.45, "rgba(130,160,255,0.18)"],
    [0.72, "rgba(90,110,200,0.05)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(nebulaTex);
  const nebulaColors = ["#5f86d8", "#8f6ad8", "#4a7fc0", "#c07a94", "#6aa0b8"];
  const nebulaSprites = [];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({
      map: nebulaTex,
      color: new THREE.Color(nebulaColors[i % nebulaColors.length]),
      transparent: true,
      opacity: 0.025 + Math.random() * 0.035,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const sp = new THREE.Sprite(mat);
    const l = (i / 9) * TAU + rand(-0.2, 0.2);
    const b = rand(-0.16, 0.16);
    const r = 5800;
    sp.position.set(Math.cos(b) * Math.sin(l) * r, Math.sin(b) * r, Math.cos(b) * Math.cos(l) * r);
    const sc = rand(1300, 2600);
    sp.scale.set(sc, sc * rand(0.45, 0.75), 1);
    sp.renderOrder = -15;
    sp.userData.base = mat.opacity;
    group.add(sp);
    nebulaSprites.push(sp);
    disposables.push(mat);
  }

  /* group 旋转：使银道面 = 世界 XZ 面，银心 = +Z */
  group.rotation.set(0, 0, 0);
  // 由银河基向量生成朝向
  const m = new THREE.Matrix4();
  const basis = new THREE.Vector3(-0.867666, -0.198076, 0.455984).normalize(); // 银极
  const gc = new THREE.Vector3(0.494109, -0.444829, 0.746982).normalize();     // 银心
  gc.addScaledVector(basis, -gc.dot(basis)).normalize();
  const side = new THREE.Vector3().crossVectors(basis, gc).normalize();
  m.makeBasis(side, basis, gc);
  group.quaternion.setFromRotationMatrix(m);

  return {
    group,
    disposables,
    bgTexture,
    dome,
    update(t, dt) {
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
      // 星云呼吸
      for (let i = 0; i < nebulaSprites.length; i++) {
        const sp = nebulaSprites[i];
        sp.material.opacity = sp.userData.base * (0.82 + 0.18 * Math.sin(t * 0.12 + i * 1.7));
      }
    },
    setPixelRatio(pr) { starMat.uniforms.uPixelRatio.value = pr; },
    /** 画质档位：只用 drawRange 截断，不重建几何体 */
    setStarCount(n) {
      const total = starGeo.attributes.position.count;
      const count = Math.max(2000, Math.min(total, Math.round(n)));
      starGeo.setDrawRange(0, count);
      return count;
    },
    setMilkyWayVisible(on) {
      if (dome) dome.visible = on;
      for (const sp of nebulaSprites) sp.visible = on;
    },
    setMilkyWayIntensity(v) {
      if (dome) dome.material.uniforms.uIntensity.value = v;
    },
    setGlow(on) {
      for (const sp of nebulaSprites) sp.material.opacity = sp.userData.base * (on ? 1 : 0.35);
    },
    setOpacity(v) {
      starMat.opacity = v;
      starMat.transparent = true;
      for (const sp of nebulaSprites) sp.material.opacity = sp.userData.base * v;
    },
  };
}

/* ---------------- 星表：真实邻近恒星 ---------------- */
export function createStarCatalog(entries, { radius = 5200 } = {}) {
  const group = new THREE.Group();
  group.name = "catalog";
  const glow = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.12, "rgba(255,255,255,0.75)"],
    [0.35, "rgba(255,255,255,0.18)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  const list = [];

  entries.forEach((s, i) => {
    // 球面均匀分布（视觉上散开），颜色取恒星温度色，亮度取视星等
    const l = rand(0, TAU);
    const b = rand(-0.42, 0.42);
    const r = radius * rand(0.78, 1.0);
    const pos = new THREE.Vector3(
      Math.cos(b) * Math.sin(l) * r,
      Math.sin(b) * r * 1.1,
      Math.cos(b) * Math.cos(l) * r
    );
    const col = kelvinToRGB(s.k);
    const bright = THREE.MathUtils.clamp(1.15 - (s.mag + 1.5) / 7, 0.22, 1.2);
    const mat = new THREE.SpriteMaterial({
      map: glow,
      color: col,
      transparent: true,
      opacity: bright,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    const sc = 70 + bright * 130;
    sp.scale.set(sc, sc, 1);
    sp.renderOrder = -5;
    group.add(sp);
    list.push({ data: s, sprite: sp, pos });
  });

  return { group, list, glow, radius };
}
