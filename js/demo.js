import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TAU, DEG, clamp } from "./util.js";

/* ==================================================================
 *  天文演示：四季成因 / 日食月食
 *  迷你沙盘：太阳居中，地球带 23.44° 轴倾角绕行，月球绕地球
 * ================================================================== */

const ORBIT_R = 58;
const EARTH_R = 3.0;
const MOON_R = 0.85;
const MOON_ORBIT = 9.5;
const TILT = 23.44 * DEG;
const MOON_TILT = 5.14 * DEG;

function planetTexture(base, accent, seed = 5) {
  const W = 256, H = 128;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  g.fillStyle = accent;
  let s = seed * 7919;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 30; i++) {
    const x = rnd() * W, y = 30 + rnd() * (H - 60);
    const r = 8 + rnd() * 22;
    g.beginPath();
    g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, TAU);
    g.fill();
  }
  g.fillStyle = "rgba(235,245,255,0.7)";
  g.fillRect(0, 0, W, 8);
  g.fillRect(0, H - 8, W, 8);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowTexture() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d");
  const grd = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, "rgba(255,245,220,1)");
  grd.addColorStop(0.25, "rgba(255,200,120,0.55)");
  grd.addColorStop(0.6, "rgba(255,140,60,0.12)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(cv);
}

export function createDemo(canvas) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.5, 4000);
  camera.position.set(0, 54, 96);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 10;
  controls.maxDistance = 240;
  controls.target.set(0, 0, 0);
  controls.enabled = false;

  /* ---------- 太阳 ---------- */
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(6, 40, 28),
    new THREE.MeshBasicMaterial({ color: 0xffcf7a })
  );
  scene.add(sun);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xffd9a0, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  sunGlow.scale.setScalar(46);
  scene.add(sunGlow);

  scene.add(new THREE.PointLight(0xfff2dd, 4.0, 0, 0));
  scene.add(new THREE.AmbientLight(0x223047, 0.55));

  /* ---------- 地球 ---------- */
  const earthPivot = new THREE.Group();
  scene.add(earthPivot);
  const earthTilt = new THREE.Group();
  earthTilt.rotation.z = TILT;
  earthPivot.add(earthTilt);

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R, 48, 32),
    new THREE.MeshStandardMaterial({ map: planetTexture("#1b4a72", "#3f7a4a", 7), roughness: 0.85, metalness: 0.05 })
  );
  earthTilt.add(earth);

  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -EARTH_R * 1.9, 0),
      new THREE.Vector3(0, EARTH_R * 1.9, 0),
    ]),
    new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.85 })
  );
  earthTilt.add(axisLine);

  const eqPts = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * TAU;
    eqPts.push(new THREE.Vector3(Math.cos(a) * EARTH_R * 1.004, 0, Math.sin(a) * EARTH_R * 1.004));
  }
  earthTilt.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(eqPts),
    new THREE.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.4 })
  ));

  /* ---------- 月球（节点 → 倾角 → 公转） ---------- */
  const moonNode = new THREE.Group();          // 绕 Z 转：交点相位
  earthPivot.add(moonNode);
  const moonTilt = new THREE.Group();          // 绕 X 转：白道倾角
  moonTilt.rotation.x = MOON_TILT;
  moonNode.add(moonTilt);
  const moonSpin = new THREE.Group();          // 绕 Y 转：公转相位
  moonTilt.add(moonSpin);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(MOON_R, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0xc4c9d2, roughness: 0.95, metalness: 0.02 })
  );
  moon.position.x = MOON_ORBIT;
  moonSpin.add(moon);

  const moonOrbitPts = [];
  for (let i = 0; i <= 128; i++) {
    const a = (i / 128) * TAU;
    moonOrbitPts.push(new THREE.Vector3(Math.cos(a) * MOON_ORBIT, 0, Math.sin(a) * MOON_ORBIT));
  }
  moonTilt.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(moonOrbitPts),
    new THREE.LineBasicMaterial({ color: 0x8fb4e0, transparent: true, opacity: 0.4 })
  ));

  /* ---------- 地球公转轨道 ---------- */
  const orbitPts = [];
  for (let i = 0; i <= 256; i++) {
    const a = (i / 256) * TAU;
    orbitPts.push(new THREE.Vector3(Math.cos(a) * ORBIT_R, 0, Math.sin(a) * ORBIT_R));
  }
  const orbitLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(orbitPts),
    new THREE.LineBasicMaterial({ color: 0x6fa8ff, transparent: true, opacity: 0.22 })
  );
  scene.add(orbitLine);

  /* ---------- 阴影锥 ---------- */
  function makeShadowCone(radius, length, opacity) {
    const geo = new THREE.ConeGeometry(radius, length, 24, 1, true);
    geo.translate(0, -length / 2, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
    });
    return new THREE.Mesh(geo, mat);
  }
  const earthShadow = makeShadowCone(EARTH_R * 1.02, 46, 0.72);
  scene.add(earthShadow);
  const moonShadow = makeShadowCone(MOON_R * 1.05, 30, 0.6);
  scene.add(moonShadow);

  /* ---------- 状态 ---------- */
  const state = {
    mode: "seasons",
    earthAngle: Math.PI,   // π = 夏至（北半球）
    moonPhase: 0,
    nodeAngle: 0,
    spin: 0,
  };

  const vSunDir = new THREE.Vector3();
  const vMoonWorld = new THREE.Vector3();
  const vEarthWorld = new THREE.Vector3();
  const vElong = new THREE.Vector3();
  const northPole = new THREE.Vector3(Math.sin(TILT), Math.cos(TILT), 0).normalize();
  // 复用临时对象，避免每帧分配
  const UP_AXIS = new THREE.Vector3(0, 1, 0);
  const vAntiSun = new THREE.Vector3();
  const vTmp = new THREE.Vector3();

  function sunDirFromEarth(out) {
    return out.set(-Math.cos(state.earthAngle), 0, -Math.sin(state.earthAngle)).normalize();
  }

  function declination() {
    sunDirFromEarth(vSunDir);
    return Math.asin(clamp(northPole.dot(vSunDir), -1, 1));
  }

  function dayLength(latDeg) {
    const dec = declination();
    const phi = latDeg * DEG;
    const cosH = -Math.tan(phi) * Math.tan(dec);
    if (cosH <= -1) return 24;
    if (cosH >= 1) return 0;
    return (2 * Math.acos(cosH) * 12) / Math.PI;
  }

  function seasonName() {
    const d = declination() / DEG;
    if (Math.abs(d) < 0.6) {
      return (state.earthAngle % TAU) < Math.PI ? "春分" : "秋分";
    }
    return d > 0 ? "夏至" : "冬至";
  }

  function eclipseInfo() {
    const elong = vElong.angleTo(vSunDir); // 月球方向与太阳方向夹角
    const lat = Math.asin(clamp(vMoonWorld.clone().normalize().y, -1, 1)) / DEG;
    const solar = elong < 0.09 && Math.abs(lat) < 1.2;
    const lunar = elong > Math.PI - 0.09 && Math.abs(lat) < 1.0;
    return { elong, lat, solar, lunar };
  }

  function frame() {
    earthPivot.updateMatrixWorld(true);
    const e = vTmp;
    earth.getWorldPosition(e);
    if (state.mode === "eclipse") {
      controls.target.copy(e);
      camera.position.copy(e).add(new THREE.Vector3(12, 16, 26));
    } else {
      // 从侧面观察日地连线，太阳与地球都看得见
      const t = e.clone().multiplyScalar(0.45);
      const perp = new THREE.Vector3().crossVectors(e.clone().normalize(), new THREE.Vector3(0, 1, 0)).normalize();
      controls.target.copy(t);
      camera.position.copy(t).addScaledVector(perp, 70).add(new THREE.Vector3(0, 36, 0));
    }
    controls.update();
  }

  function setMode(mode) {
    state.mode = mode;
    const isEclipse = mode === "eclipse";
    earthShadow.visible = isEclipse;
    moonShadow.visible = isEclipse;
    orbitLine.material.opacity = isEclipse ? 0.1 : 0.22;
    frame();
  }

  function update(dt) {
    state.spin += dt * 0.12;
    earthRotation(state.spin);

    const a = state.earthAngle;
    earthPivot.position.set(Math.cos(a) * ORBIT_R, 0, Math.sin(a) * ORBIT_R);
    earth.rotation.y = state.spin;
    moonNode.rotation.z = state.nodeAngle;
    moonSpin.rotation.y = state.moonPhase;

    // 世界坐标
    earthPivot.updateMatrixWorld(true);
    earth.getWorldPosition(vEarthWorld);
    moon.getWorldPosition(vMoonWorld);
    sunDirFromEarth(vSunDir);
    vElong.copy(vMoonWorld).sub(vEarthWorld).normalize();

    if (state.mode === "eclipse") {
      vAntiSun.copy(vSunDir).multiplyScalar(-1);
      earthShadow.position.copy(vEarthWorld);
      earthShadow.quaternion.setFromUnitVectors(UP_AXIS, vSunDir);
      moonShadow.position.copy(vMoonWorld);
      moonShadow.quaternion.setFromUnitVectors(UP_AXIS, vSunDir);
    }
  }

  function earthRotation(spin) {
    earth.rotation.y = spin;
  }

  return {
    scene, camera, controls, state,
    setMode, frame, update, dayLength, declination, seasonName, eclipseInfo,
    sun, earth, moon,
  };
}
