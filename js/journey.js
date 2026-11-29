import * as THREE from "three";
import { TAU, clamp } from "./util.js";

/* ==================================================================
 *  十的幂 · 尺度之旅
 *  沿着一条"尺度长廊"连续缩放：1 米的人 → 城市 → 地球 → 太阳系
 *  → 邻近恒星 → 银河系 → 本星系群 → 可观测宇宙
 *  每一站的模型都按真实尺寸比例缩放，L 是视野的对数尺度（米）。
 * ================================================================== */

const RUNGS = [
  { id: "human", exp: 0.3, zh: "一个人", en: "A HUMAN", note: "1.7 米 · 我们所在的位置" },
  { id: "stadium", exp: 2.3, zh: "体育场", en: "STADIUM", note: "200 米 · 城市的一个街区" },
  { id: "city", exp: 4.5, zh: "城市", en: "CITY", note: "30 公里 · 灯火连成一片" },
  { id: "continent", exp: 6.3, zh: "大陆", en: "CONTINENT", note: "2,000 公里 · 海岸线与山脉" },
  { id: "earth", exp: 7.1, zh: "地球", en: "EARTH", note: "12,742 公里 · 我们的家" },
  { id: "sun", exp: 9.15, zh: "太阳", en: "THE SUN", note: "139 万公里 · 可以装下 130 万个地球" },
  { id: "orbit", exp: 11.3, zh: "地球轨道", en: "EARTH'S ORBIT", note: "3 亿公里 · 光走 8 分 20 秒" },
  { id: "system", exp: 13.1, zh: "太阳系", en: "SOLAR SYSTEM", note: "90 亿公里 · 海王星的边界" },
  { id: "stars", exp: 16.2, zh: "邻近恒星", en: "NEARBY STARS", note: "10 光年 · 最近的邻居" },
  { id: "galaxy", exp: 21.0, zh: "银河系", en: "MILKY WAY", note: "10 万光年 · 2000 亿颗恒星" },
  { id: "localgroup", exp: 23.4, zh: "本星系群", en: "LOCAL GROUP", note: "1,000 万光年 · 仙女座与麦哲伦云" },
  { id: "universe", exp: 26.6, zh: "可观测宇宙", en: "OBSERVABLE UNIVERSE", note: "930 亿光年 · 我们能看到的全部" },
];

/* 每一站的模型：几何体半径 = 1，代表该站的"特征尺寸" */
function buildHuman() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xdfe8f5, roughness: 0.55, metalness: 0.1, emissive: 0x0a1a2a });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 8, 16), mat);
  body.position.y = -0.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), mat);
  head.position.y = 0.44;
  const arm1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 6, 10), mat);
  arm1.position.set(0.28, 0.08, 0);
  arm1.rotation.z = 0.5;
  const arm2 = arm1.clone();
  arm2.position.x = -0.28;
  arm2.rotation.z = -0.5;
  g.add(body, head, arm1, arm2);
  return g;
}

function buildStadium() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9fb6d0, roughness: 0.8, metalness: 0.05 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.06, 8, 60), mat);
  ring.rotation.x = Math.PI / 2;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshBasicMaterial({ color: 0x1d3550 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  g.add(ring, ground);
  for (let i = 0; i < 8; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12 + Math.random() * 0.2, 0.1), mat);
    const a = (i / 8) * TAU;
    box.position.set(Math.cos(a) * 1.15, 0.06, Math.sin(a) * 1.15);
    g.add(box);
  }
  return g;
}

function buildCity() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x8fb0d0, roughness: 0.6, metalness: 0.3, emissive: 0x0b1a2e });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x0a1626 }));
  ground.rotation.x = -Math.PI / 2;
  g.add(ground);
  for (let i = 0; i < 90; i++) {
    const h = 0.06 + Math.random() * 0.3;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), mat);
    b.position.set((Math.random() - 0.5) * 1.8, h / 2, (Math.random() - 0.5) * 1.8);
    g.add(b);
  }
  // 主干道
  const road = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.08), new THREE.MeshBasicMaterial({ color: 0x2a4a6e }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.002;
  g.add(road);
  return g;
}

function buildContinent() {
  const g = new THREE.Group();
  // 弯曲的大陆表面：用球面片
  const geo = new THREE.SphereGeometry(1, 48, 32, 0, Math.PI / 2.2, 0.9, 0.9);
  const mat = new THREE.MeshStandardMaterial({ color: 0x3f6b4a, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide });
  const surf = new THREE.Mesh(geo, mat);
  surf.rotation.set(-0.4, 0.6, 0.2);
  g.add(surf);
  return g;
}

function buildEarth() {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 60, 40);
  // 程序化海陆
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = 256;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#123a63";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#2f6b3f";
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * 512, y = 40 + Math.random() * 176;
    const r = 10 + Math.random() * 26;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.6 + Math.random()), r * 0.55, Math.random() * 3, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(235,245,255,0.75)";
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 242, 512, 14);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.05 });
  const globe = new THREE.Mesh(geo, mat);
  g.add(globe);
  g.userData.globe = globe;
  return g;
}

function buildSun() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd27a })
  );
  g.add(core);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0xff9c3c, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  g.add(halo);
  return g;
}

function ring(radius, color = 0x6fa8ff, opacity = 0.3) {
  const pts = [];
  for (let i = 0; i <= 160; i++) {
    const a = (i / 160) * TAU;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  return new THREE.Line(geo, mat);
}

function buildOrbit() {
  const g = new THREE.Group();
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  g.add(sun, ring(1.0, 0x7fb8ff, 0.35));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 10), new THREE.MeshBasicMaterial({ color: 0x6fb8ff }));
  earth.position.set(1, 0, 0);
  g.add(earth);
  return g;
}

function buildSystem() {
  const g = new THREE.Group();
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 12), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  g.add(sun);
  const rr = [0.16, 0.24, 0.33, 0.45, 0.62, 0.78, 0.9, 1.0];
  rr.forEach((r, i) => g.add(ring(r, 0x6f9fd8, 0.18 + (i % 2) * 0.08)));
  return g;
}

function buildStars() {
  const g = new THREE.Group();
  const n = 900;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.pow(Math.random(), 0.6) * 1.0;
    const a = Math.random() * TAU, b = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(b) * Math.cos(a);
    pos[i * 3 + 1] = r * Math.cos(b) * 0.7;
    pos[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
    const t = Math.random();
    col[i * 3] = 0.7 + t * 0.3;
    col[i * 3 + 1] = 0.8 + t * 0.15;
    col[i * 3 + 2] = 1.0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.012, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  g.add(new THREE.Points(geo, mat));
  return g;
}

function buildGalaxy() {
  const g = new THREE.Group();
  const n = 4200;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.pow(Math.random(), 0.55) * 1.0;
    const arm = Math.floor(Math.random() * 4);
    const th = (r * 5.2) + (arm / 4) * TAU + (Math.random() - 0.5) * 0.55;
    const spread = 0.07 * (1 + r);
    pos[i * 3] = Math.cos(th) * r + (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 0.1 * (1 - r);
    pos[i * 3 + 2] = Math.sin(th) * r + (Math.random() - 0.5) * spread;
    const core = 1 - r;
    col[i * 3] = 1.0;
    col[i * 3 + 1] = 0.75 + core * 0.2;
    col[i * 3 + 2] = 0.55 + core * 0.35;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.011, vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  g.add(new THREE.Points(geo, mat));
  return g;
}

function buildLocalGroup() {
  const g = new THREE.Group();
  const mat = new THREE.PointsMaterial({ size: 0.03, color: 0xa8c8ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  const mk = (x, y, z, s, n = 500) => {
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.pow(Math.random(), 0.6) * s;
      const a = Math.random() * TAU;
      pos[i * 3] = x + Math.cos(a) * r;
      pos[i * 3 + 1] = y + (Math.random() - 0.5) * s * 0.16;
      pos[i * 3 + 2] = z + Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(geo, mat);
    g.add(p);
  };
  mk(0, 0, 0, 0.22, 900);
  mk(0.78, 0.1, 0.5, 0.4, 1100);
  mk(0.85, 0.12, 0.62, 0.1, 300);
  return g;
}

function buildUniverse() {
  const g = new THREE.Group();
  // 可观测宇宙：稀疏的星系点 + 微波背景球壳
  const n = 3000;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 0.35 + Math.pow(Math.random(), 0.7) * 0.65;
    const a = Math.random() * TAU, b = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(b) * Math.cos(a);
    pos[i * 3 + 1] = r * Math.cos(b);
    pos[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
    const t = Math.random();
    col[i * 3] = 0.55 + t * 0.45;
    col[i * 3 + 1] = 0.62 + t * 0.3;
    col[i * 3 + 2] = 0.9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.012, vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  g.add(new THREE.Points(geo, mat));
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 40, 28),
    new THREE.MeshBasicMaterial({ color: 0x4a6ab0, transparent: true, opacity: 0.055, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  g.add(shell);
  return g;
}

const BUILDERS = {
  human: buildHuman, stadium: buildStadium, city: buildCity, continent: buildContinent,
  earth: buildEarth, sun: buildSun, orbit: buildOrbit, system: buildSystem,
  stars: buildStars, galaxy: buildGalaxy, localgroup: buildLocalGroup, universe: buildUniverse,
};

const SPACING = 58;      // 每一站沿 X 轴的距离
const CAM_BACK = 34;     // 相机与当前站的距离
const VIEW_RADIUS = 24;  // 当前站希望在画面里占据的半径（场景单位）

export function createJourney() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000206);
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 1200);

  const root = new THREE.Group();
  scene.add(root);

  // 环境光让模型不至于全黑
  root.add(new THREE.AmbientLight(0x8899bb, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(0.5, 1, 0.8);
  root.add(key);
  const rim = new THREE.DirectionalLight(0x5588ff, 1.2);
  rim.position.set(-0.6, 0.2, -1);
  root.add(rim);

  /* 所有尺度站排成一个环，镜头沿环移动；
     已经过的站不会消失，而是随着比例缩小留在视野边缘，方便和当前尺度对比。 */
  const RING_R = 120;
  const N = RUNGS.length;
  const items = RUNGS.map((r, i) => {
    const g = BUILDERS[r.id]();
    const a = (i / N) * Math.PI * 2;
    g.position.set(Math.cos(a) * RING_R, 0, Math.sin(a) * RING_R);
    root.add(g);
    return { rung: r, group: g, angle: a, base: r };
  });

  // 环状参考线，暗示"这是一个尺度环"
  {
    const pts = [];
    for (let i = 0; i <= 240; i++) {
      const a = (i / 240) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * RING_R, 0, Math.sin(a) * RING_R));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x6f9fd8, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    root.add(new THREE.Line(geo, mat));
  }

  const state = { L: RUNGS[0].exp, playing: false, speed: 0.025, active: false };

  function nearestIndex() {
    let ni = 0, best = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.abs(RUNGS[i].exp - state.L);
      if (d < best) { best = d; ni = i; }
    }
    return ni;
  }

  function update(dt) {
    if (state.playing) {
      state.L += dt * state.speed * 10;
      if (state.L >= RUNGS[N - 1].exp) {
        state.L = RUNGS[N - 1].exp;
        state.playing = false;
      }
    }

    // 镜头沿环平滑转到当前站
    const ni = nearestIndex();
    const targetAngle = (ni / N) * Math.PI * 2;
    if (state.angle === undefined) state.angle = targetAngle;
    let diff = targetAngle - state.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    // 拖动滑块跳转时直接对准，避免镜头还在半路
    if (Math.abs(diff) > 0.5) state.angle = targetAngle;
    else state.angle += diff * Math.min(1, dt * 4);

    const dirX = Math.cos(state.angle), dirZ = Math.sin(state.angle);
    const camR = RING_R - CAM_BACK;
    camera.position.set(dirX * camR, CAM_BACK * 0.72, dirZ * camR);
    camera.lookAt(dirX * RING_R, 0, dirZ * RING_R);

    for (const it of items) {
      // 真实特征尺寸 / 当前视野尺度
      const raw = Math.pow(10, it.rung.exp - state.L) * VIEW_RADIUS * 0.55;
      // 已经过的站给一个最小可视尺寸，避免缩成看不见的点；它们仍在持续变小
      const scale = Math.max(raw, 0.9);
      it.group.scale.setScalar(scale);
      it.group.visible = raw > 0.02 && raw < 120;
      // 让它们缓缓自转，便于看清体积
      it.group.rotation.y += dt * 0.05;
    }
  }

  return { scene, camera, items, state, update, RUNGS };
}
