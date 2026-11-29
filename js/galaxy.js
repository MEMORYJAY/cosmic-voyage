import * as THREE from "three";
import { makeGlowTexture, rand, TAU, clamp } from "./util.js";

/* ==================================================================
 *  银河系全景
 *  单位：1 单位 = 100 光年；盘半径 500 单位（5 万光年）
 *  太阳位于距银心 260 单位（2.6 万光年）的猎户臂内侧
 * ================================================================== */

export const GALAXY = {
  diskRadius: 480,
  coreRadius: 42,
  sunR: 260,
  armCount: 4,
  pitch: 12.5,
};

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aSeed;
  uniform float uPixelRatio;
  uniform float uTime;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 1.0);
    float tw = 0.8 + 0.2 * sin(uTime * (0.4 + aSeed * 0.8) + aSeed * 50.0);
    vAlpha = tw;
    gl_PointSize = clamp(aSize * uPixelRatio * (1500.0 / dist), 1.0, 5.0);
  }
`;
const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.05, d), 2.0) * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;

function gaussian() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

export function createGalaxy() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010207);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 1, 20000);
  camera.position.set(78, 320, 442);
  camera.lookAt(0, 0, 0);

  const root = new THREE.Group();
  scene.add(root);
  const disposables = [];

  /* ---------------- 恒星分布 ---------------- */
  const N_BULGE = 26000;
  const N_DISK = 46000;
  const N_ARM = 62000;
  const N_GLOB = 2600;
  const total = N_BULGE + N_DISK + N_ARM + N_GLOB;

  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const size = new Float32Array(total);
  const seed = new Float32Array(total);

  const cWarm = new THREE.Color("#ffcf9c");
  const cGold = new THREE.Color("#ffe3b8");
  const cWhite = new THREE.Color("#e8f0ff");
  const cBlue = new THREE.Color("#a8c8ff");
  const cOrange = new THREE.Color("#ff9a5e");
  const tmp = new THREE.Color();

  const armAngle = (r) => (r / GALAXY.diskRadius) * Math.PI * 2.35;
  const R_CORE = GALAXY.coreRadius;

  let i = 0;
  const put = (x, y, z, c, s) => {
    if (i >= total) return;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    size[i] = s;
    seed[i] = Math.random();
    i++;
  };

  /* 核球 */
  for (let k = 0; k < N_BULGE; k++) {
    const r = Math.abs(gaussian()) * R_CORE * 0.58;
    const th = rand(0, TAU);
    const ph = Math.acos(rand(-1, 1));
    const x = r * Math.sin(ph) * Math.cos(th);
    const z = r * Math.sin(ph) * Math.sin(th);
    const y = r * Math.cos(ph) * 0.7;
    const t = clamp(r / (R_CORE * 0.9), 0, 1);
    tmp.copy(cGold).lerp(cWarm, t * 0.55).lerp(cOrange, Math.pow(t, 2.4) * 0.4);
    const b = 0.5 + (1 - t) * 0.7;
    put(x, y, z, tmp.clone().multiplyScalar(b), rand(0.3, 0.85) * (1.1 - t * 0.35));
  }

  /* 盘 */
  for (let k = 0; k < N_DISK; k++) {
    const r = 14 + Math.pow(Math.random(), 1.6) * (GALAXY.diskRadius - 14);
    const a = rand(0, TAU);
    const thick = 3.4 + r * 0.014;
    const x = Math.cos(a) * r + gaussian() * 5;
    const z = Math.sin(a) * r + gaussian() * 5;
    const y = gaussian() * thick;
    const t = clamp(r / GALAXY.diskRadius, 0, 1);
    tmp.copy(cWhite).lerp(cBlue, t * 0.5).lerp(cOrange, Math.pow(t, 3) * 0.45);
    put(x, y, z, tmp.clone().multiplyScalar(0.85), rand(0.3, 0.9) * (1.15 - t * 0.3));
  }

  /* 螺旋臂 */
  for (let k = 0; k < N_ARM; k++) {
    const arm = Math.floor(Math.random() * GALAXY.armCount);
    const r = 24 + Math.pow(Math.random(), 1.3) * (GALAXY.diskRadius - 24);
    const spread = (5 + r * 0.05) * Math.abs(gaussian());
    const theta =
      armAngle(r) + (arm / GALAXY.armCount) * TAU +
      gaussian() * (0.05 + 0.09 * (1 - r / GALAXY.diskRadius));
    const rr = r + gaussian() * spread * 0.5;
    const x = Math.cos(theta) * rr;
    const z = Math.sin(theta) * rr;
    const y = gaussian() * (2.6 + r * 0.01);
    const t = clamp(r / GALAXY.diskRadius, 0, 1);
    tmp.copy(cBlue).lerp(cWhite, Math.pow(Math.random(), 2)).lerp(cOrange, t * 0.5);
    put(x, y, z, tmp.clone().multiplyScalar(0.98), rand(0.32, 1.0) * (1.2 - t * 0.35));
  }

  /* 球状星团（稀疏点簇） */
  const CLUSTERS = 22;
  const clusterCenters = [];
  for (let c = 0; c < CLUSTERS; c++) {
    const a = rand(0, TAU);
    const r = 150 + Math.random() * 420;
    clusterCenters.push(new THREE.Vector3(Math.cos(a) * r, gaussian() * 130, Math.sin(a) * r));
  }
  for (let k = 0; k < N_GLOB; k++) {
    const cc = clusterCenters[Math.floor(Math.random() * CLUSTERS)];
    const x = cc.x + gaussian() * 5.5;
    const y = cc.y + gaussian() * 5.5;
    const z = cc.z + gaussian() * 5.5;
    tmp.copy(cWarm).lerp(cGold, Math.random() * 0.5);
    put(x, y, z, tmp.clone().multiplyScalar(0.55), rand(0.18, 0.5));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, i * 3), 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col.subarray(0, i * 3), 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size.subarray(0, i), 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed.subarray(0, i), 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  root.add(stars);
  disposables.push(geo, mat);

  /* ---------------- 核球辉光 ---------------- */
  const coreTex = makeGlowTexture([
    [0, "rgba(255,250,235,0.95)"],
    [0.06, "rgba(255,236,196,0.75)"],
    [0.18, "rgba(255,206,140,0.34)"],
    [0.4, "rgba(232,160,120,0.10)"],
    [0.7, "rgba(150,140,255,0.03)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(coreTex);
  const core1 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coreTex, color: 0xffe6bd, transparent: true, opacity: 0.32,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  core1.scale.setScalar(70);
  const core2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coreTex, color: 0xffc78c, transparent: true, opacity: 0.12,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  core2.scale.set(230, 190, 1);
  scene.add(core1, core2);
  disposables.push(core1.material, core2.material);

  /* 盘面柔光 */
  const diskGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coreTex, color: 0x7f9cff, transparent: true, opacity: 0.05,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  diskGlow.scale.set(1150, 640, 1);
  diskGlow.position.y = -10;
  scene.add(diskGlow);
  disposables.push(diskGlow.material);

  /* ---------------- 盘面雾状光辉（让星系更“像照片”） ---------------- */
  {
    const S = 512;
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const g2 = cv.getContext("2d");
    const img = g2.createImageData(S, S);
    const cx = S / 2, cy = S / 2;
    const rnd = () => Math.random();
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = (x - cx) / cx, dy = (y - cy) / cx;
        const r = Math.hypot(dx, dy);
        if (r > 1) { img.data[(y * S + x) * 4 + 3] = 0; continue; }
        const ang = Math.atan2(dy, dx);
        // 旋臂：对数螺线调制
        const spiral = 0.5 + 0.5 * Math.cos(ang * 2 - Math.log(r + 0.08) * 7.0);
        const arm = Math.pow(spiral, 2.6) * 0.75 + 0.25;
        const core = Math.exp(-r * 6.5) * 1.5;
        const fall = Math.max(0, 1 - r);
        let v = (Math.pow(fall, 1.7) * 0.5 + core * 0.72) * arm;
        // 中心偏黄、外围偏蓝
        const t = Math.min(1, r * 1.4);
        const cr = 1.0, cg = 0.95 - t * 0.18, cb = 0.84 + t * 0.12;
        const i = (y * S + x) * 4;
        img.data[i] = 255 * v * cr;
        img.data[i + 1] = 255 * v * cg;
        img.data[i + 2] = 255 * v * cb;
        img.data[i + 3] = 255 * Math.min(1, v * 1.6);
      }
    }
    g2.putImageData(img, 0, 0);
    const hazeTex = new THREE.CanvasTexture(cv);
    hazeTex.colorSpace = THREE.SRGBColorSpace;
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(1250, 1250),
      new THREE.MeshBasicMaterial({
        map: hazeTex, transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    haze.rotation.x = -Math.PI / 2;
    haze.position.y = -2;
    root.add(haze);
    disposables.push(hazeTex, haze.geometry, haze.material);
  }

  /* ---------------- 暗尘带：融入盘面纹理，不再使用独立暗斑 ---------------- */

  /* ---------------- 远景深空恒星 ---------------- */
  {
    const bgCount = 4500;
    const bgGeo = new THREE.BufferGeometry();
    const bp = new Float32Array(bgCount * 3);
    const bc = new Float32Array(bgCount * 3);
    const bs = new Float32Array(bgCount);
    const bseed = new Float32Array(bgCount);
    for (let k = 0; k < bgCount; k++) {
      const r = 2600 + Math.random() * 5200;
      const th = rand(0, TAU);
      const ph = Math.acos(rand(-1, 1));
      bp[k * 3] = r * Math.sin(ph) * Math.cos(th);
      bp[k * 3 + 1] = r * Math.cos(ph);
      bp[k * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const c = new THREE.Color().setHSL(rand(0.55, 0.68), rand(0.1, 0.4), rand(0.35, 0.7));
      bc[k * 3] = c.r * 0.5; bc[k * 3 + 1] = c.g * 0.5; bc[k * 3 + 2] = c.b * 0.5;
      bs[k] = rand(0.4, 1.4);
      bseed[k] = Math.random();
    }
    bgGeo.setAttribute("position", new THREE.BufferAttribute(bp, 3));
    bgGeo.setAttribute("aColor", new THREE.BufferAttribute(bc, 3));
    bgGeo.setAttribute("aSize", new THREE.BufferAttribute(bs, 1));
    bgGeo.setAttribute("aSeed", new THREE.BufferAttribute(bseed, 1));
    const bgStars = new THREE.Points(bgGeo, mat);
    bgStars.frustumCulled = false;
    scene.add(bgStars);
    disposables.push(bgGeo);
  }

  /* ---------------- 标记 ---------------- */
  const markerTex = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.22, "rgba(180,225,255,0.5)"],
    [0.55, "rgba(120,180,255,0.1)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(markerTex);

  function makeMarker(color, size) {
    const g = new THREE.Group();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: markerTex, color, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.setScalar(size * 5);
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({
      map: markerTex, color: 0xffffff, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    dot.scale.setScalar(size * 1.1);
    g.add(halo, dot);
    g.userData.halo = halo;
    g.userData.dot = dot;
    disposables.push(halo.material, dot.material);
    return g;
  }

  const sunMarker = makeMarker(0xffd9a0, 2.4);
  const sunPos = new THREE.Vector3(GALAXY.sunR, 1.5, 0);
  sunMarker.position.copy(sunPos);
  scene.add(sunMarker);

  /* ---------------- 银心黑洞：人马座 A* ---------------- */
  const blackHole = new THREE.Group();
  blackHole.name = "sgrA";
  {
    // 事件视界：纯黑球，挡住背后的核球辉光
    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(16, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
    );
    horizon.renderOrder = 1;
    blackHole.add(horizon);

    // 光子环：极细的亮环
    // 光子环：环形贴图（中心透明），套在视界外面
    const photonTex = makeGlowTexture([
      [0, "rgba(255,255,255,0)"],
      [0.30, "rgba(255,255,255,0)"],
      [0.38, "rgba(255,250,235,0.55)"],
      [0.43, "rgba(255,246,225,0.95)"],
      [0.47, "rgba(255,220,170,0.45)"],
      [0.56, "rgba(255,240,255,0.10)"],
      [1, "rgba(0,0,0,0)"],
    ]);
    disposables.push(photonTex);
    const photon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: photonTex,
      color: 0xfff3d8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }));
    photon.scale.setScalar(78);
    photon.renderOrder = 101;
    blackHole.add(photon);

    // 吸积盘：略带倾角的发光环
    const diskMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: 19.0 },
        uOuter: { value: 52.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uInner;
        uniform float uOuter;
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          float r = length(vW.xy);
          float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          float ang = atan(vW.y, vW.x);
          // 旋涡纹理 + 多普勒不对称（一侧更亮）
          float swirl = 0.55 + 0.45 * sin(ang * 3.0 + t * 9.0 - uTime * 1.4);
          float doppler = 0.55 + 0.45 * cos(ang);
          float body = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.72, 1.0, t));
          vec3 hot = vec3(1.0, 0.93, 0.78);
          vec3 warm = vec3(1.0, 0.55, 0.20);
          vec3 col = mix(hot, warm, t) * body * swirl * doppler;
          gl_FragColor = vec4(col * 1.6, body * 0.9);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const disk = new THREE.Mesh(new THREE.RingGeometry(19, 52, 128), diskMat);
    disk.rotation.x = -Math.PI / 2 + 0.42;
    disk.rotation.z = 0.3;
    disk.renderOrder = 102;
    blackHole.add(disk);
    blackHole.userData.disk = diskMat;
    disposables.push(disk.geometry, diskMat);

    // 黑色遮挡盘：让中心真正"黑"下去，不被核球星点淹没
    const blackTex = makeGlowTexture([
      [0, "rgba(0,0,0,1)"],
      [0.40, "rgba(0,0,0,1)"],
      [0.47, "rgba(0,0,0,0.85)"],
      [0.55, "rgba(0,0,0,0)"],
      [1, "rgba(0,0,0,0)"],
    ]);
    disposables.push(blackTex);
    const shadow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: blackTex,
      color: 0x000000,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      depthTest: false,
    }));
    shadow.scale.setScalar(66);
    shadow.renderOrder = 100;
    blackHole.add(shadow);
    disposables.push(shadow.material);

    const coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: markerTex, color: 0xbfe0ff, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    coreHalo.scale.setScalar(90);
    coreHalo.renderOrder = -1;
    blackHole.add(coreHalo);
    disposables.push(coreHalo.material);
  }
  scene.add(blackHole);

  /* ---------------- 银道坐标网格 ---------------- */
  const grid = new THREE.Group();
  {
    const pos = [];
    // 同心圆（半径刻度）
    for (const r of [80, 160, 240, 320, 400, 470]) {
      const N = 96;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
        pos.push(Math.cos(a0) * r, 0, Math.sin(a0) * r);
        pos.push(Math.cos(a1) * r, 0, Math.sin(a1) * r);
      }
    }
    // 辐射线
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      pos.push(Math.cos(a) * 40, 0, Math.sin(a) * 40);
      pos.push(Math.cos(a) * 480, 0, Math.sin(a) * 480);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0x6f9fd8, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    grid.add(new THREE.LineSegments(geo, mat));
    grid.visible = false;
    scene.add(grid);
    disposables.push(geo, mat);
  }

  /* ---------------- 旋臂标注 ---------------- */
  const arms = [
    { id: "perseus", zh: "英仙臂", en: "Perseus Arm", arm: 0 },
    { id: "sagittarius", zh: "人马-船底臂", en: "Sagittarius–Carina", arm: 1 },
    { id: "scutum", zh: "盾牌-半人马臂", en: "Scutum–Centaurus", arm: 2 },
    { id: "norma", zh: "矩尺臂", en: "Norma Arm", arm: 3 },
  ];
  const armLabels = arms.map((a) => {
    const r = 300;
    const theta = armAngle(r) + (a.arm / GALAXY.armCount) * TAU;
    return { ...a, pos: new THREE.Vector3(Math.cos(theta) * r, 4, Math.sin(theta) * r) };
  });
  // 猎户臂（本地臂）：太阳附近的一段支臂
  const orionPos = new THREE.Vector3(GALAXY.sunR * 0.98, 4, GALAXY.sunR * 0.22);
  armLabels.push({ id: "orion", zh: "猎户臂", en: "Orion Spur", pos: orionPos });

  /* 太阳—银心连线（随太阳公转更新） */
  const linkGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), sunPos.clone()]);
  const linkMat = new THREE.LineDashedMaterial({
    color: 0x6fa8ff, transparent: true, opacity: 0.22,
    dashSize: 5, gapSize: 7, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const link = new THREE.Line(linkGeo, linkMat);
  link.computeLineDistances();
  scene.add(link);
  disposables.push(linkGeo, linkMat);

  /* 太阳公转轨道（银河年） */
  const ringGeo = new THREE.RingGeometry(GALAXY.sunR - 0.7, GALAXY.sunR + 0.7, 240);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.1,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const sunRing = new THREE.Mesh(ringGeo, ringMat);
  sunRing.rotation.x = Math.PI / 2;
  scene.add(sunRing);
  disposables.push(ringGeo, ringMat);

  /* ---------------- 状态 ---------------- */
  const state = { autoRotate: true, sunAngle: 0.55, grid: false };
  const tmpV = new THREE.Vector3();
  let elapsed = 0;
  const linkPos = linkGeo.attributes.position;

  function update(dt) {
    elapsed += dt;
    mat.uniforms.uTime.value = elapsed;
    mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    const pulse = 1 + Math.sin(elapsed * 1.4) * 0.14;
    sunMarker.userData.halo.scale.setScalar(2.4 * 5 * pulse);
    sunRing.material.opacity = 0.07 + Math.sin(elapsed * 0.8) * 0.03;

    // 太阳绕银心公转（30 秒 ≈ 一个银河年，仅作示意）
    state.sunAngle += dt * 0.18;
    sunPos.set(Math.cos(state.sunAngle) * GALAXY.sunR, 1.5, Math.sin(state.sunAngle) * GALAXY.sunR);
    sunMarker.position.copy(sunPos);
    linkPos.setXYZ(1, sunPos.x, sunPos.y, sunPos.z);
    linkPos.needsUpdate = true;

    // 黑洞吸积盘
    if (blackHole.userData.disk) blackHole.userData.disk.uniforms.uTime.value = elapsed;
    if (state.autoRotate) root.rotation.y += dt * 0.01;
  }

  function project(v, camera, w, h) {
    tmpV.copy(v).applyMatrix4(root.matrixWorld).project(camera);
    return { x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h, visible: tmpV.z < 1 };
  }
  const sunScreen = (camera, w, h) => project(sunPos, camera, w, h);
  const coreScreen = (camera, w, h) => project(new THREE.Vector3(0, 0, 0), camera, w, h);

  return {
    scene, camera, root, sunPos, sunMarker, blackHole, grid, state, armLabels,
    sunScreen, coreScreen, update, disposables,
    projectPoint: (v, camera, w, h) => project(v, camera, w, h),
    setGridVisible(on) {
      state.grid = on;
      grid.visible = on;
    },
    setStarCount(n) {
      const total = geo.attributes.position.count;
      geo.setDrawRange(0, Math.max(3000, Math.min(total, Math.round(n))));
    },
    setGlow(on) {
      core1.material.opacity = on ? 0.5 : 0.3;
      core2.visible = on;
      diskGlow.visible = on;
    },
    dispose() { for (const d of disposables) d.dispose && d.dispose(); },
  };
}
