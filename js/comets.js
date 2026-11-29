import * as THREE from "three";
import { clamp, rand, TAU, DEG, makeGlowTexture, smoothstep } from "./util.js";
import { orbitDistance } from "./solar.js";

/* ==================================================================
 *  彗星：椭圆轨道 + 双彗尾（离子尾 / 尘埃尾）
 *  轨道距离沿用太阳系的压缩映射，保证与行星同屏可见。
 * ================================================================== */

const TWO_PI = TAU;

function solveKepler(M, e) {
  let E = M;
  for (let i = 0; i < 6; i++) {
    E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }
  return E;
}

/* 由真近点角计算场景中的轨道半径（对数压缩 + 远日点截断） */
function displayRadius(rAu) {
  return orbitDistance(Math.min(rAu, 70));
}

export function createComets(cometData) {
  const group = new THREE.Group();
  group.name = "comets";
  const disposables = [];
  const list = [];

  const nucleusTex = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.25, "rgba(210,235,255,0.55)"],
    [0.6, "rgba(150,200,255,0.12)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(nucleusTex);

  /* 彗尾粒子素材 */
  const TAIL_N = 2600;
const TAIL_N_LOW = 420;
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();

  for (const cfg of cometData) {
    const a = cfg.a;
    const e = cfg.e;
    const incl = (cfg.incl || 0) * DEG;

    /* ---------- 轨道线 ---------- */
    const pts = [];
    const N = 480;
    const ci = Math.cos(incl), si = Math.sin(incl);
    for (let i = 0; i <= N; i++) {
      const nu = (i / N) * TWO_PI;
      const rAu = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
      const r = displayRadius(rAu);
      const px = Math.cos(nu) * r;
      const pz = Math.sin(nu) * r;
      pts.push(new THREE.Vector3(px, -pz * si, pz * ci));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const orbitMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(cfg.color),
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orbit = new THREE.Line(orbitGeo, orbitMat);
    orbit.frustumCulled = false;
    group.add(orbit);
    disposables.push(orbitGeo, orbitMat);

    /* ---------- 彗核 ---------- */
    const nucleus = new THREE.Mesh(
      new THREE.IcosahedronGeometry(cfg.radius || 0.18, 1),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(cfg.color).multiplyScalar(0.75),
        roughness: 0.9,
        emissive: new THREE.Color(cfg.color),
        emissiveIntensity: 0.35,
      })
    );
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nucleusTex,
      color: new THREE.Color(cfg.color),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    halo.scale.setScalar((cfg.radius || 0.18) * 16);
    const node = new THREE.Group();
    node.add(nucleus, halo);
    group.add(node);
    disposables.push(nucleus.geometry, nucleus.material, halo.material);

    /* ---------- 两条彗尾 ---------- */
    // 自定义着色器：粒子沿尾轴渐隐，越靠近尾部越透明，更像真实彗尾
    const TAIL_VERT = /* glsl */ `
      attribute float aLife;
      attribute float aSize;
      uniform float uSize;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = max(-mv.z, 1.0);
        gl_PointSize = clamp(aSize * uSize * (95.0 / d), 1.0, 7.0);
        vAlpha = smoothstep(0.0, 0.06, aLife) * (1.0 - smoothstep(0.62, 1.0, aLife));
      }
    `;
    const TAIL_FRAG = /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        if (d > 0.5) discard;
        float a = pow(smoothstep(0.5, 0.0, d), 1.6) * vAlpha * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }
    `;

    function makeTail(color, count, sizeScale, opacity) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      const life = new Float32Array(count);
      const sizes = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        seed[i] = Math.random();
        life[i] = Math.random();
        sizes[i] = 0.5 + Math.random() * 1.2;
      }
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aLife", new THREE.BufferAttribute(life, 1));
      geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: color },
          uOpacity: { value: opacity },
          uSize: { value: sizeScale },
        },
        vertexShader: TAIL_VERT,
        fragmentShader: TAIL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      group.add(points);
      disposables.push(geo, mat);
      return { points, geo, mat, pos, seed, life, count, lifeAttr: geo.attributes.aLife };
    }

    const ionTail = makeTail(new THREE.Color("#7fc4ff"), TAIL_N, 0.9, 0.75);
    const dustTail = makeTail(new THREE.Color("#ffd9a0"), Math.floor(TAIL_N * 0.72), 1.5, 0.5);

    /* 离子尾的柔和光带：粒子提供细节，光带提供连续性 */
    const ribbonGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    const ribbonMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color("#7fc4ff") },
        uOpacity: { value: 0.5 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float along = vUv.y;                 // 0 在彗核，1 在尾端
          float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
          float a = pow(edge, 1.7) * pow(1.0 - along, 1.25) * smoothstep(0.0, 0.05, along);
          gl_FragColor = vec4(uColor, a * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.frustumCulled = false;
    group.add(ribbon);
    disposables.push(ribbonGeo, ribbonMat);

    const rec = {
      cfg,
      node, nucleus, halo, orbit,
      ionTail, dustTail, ribbon,
      radius: cfg.radius || 0.18,
      rAuNow: a,
      visible: true,
    };
    list.push(rec);

    /* ---------- 标签 ---------- */
    const el = document.createElement("button");
    el.className = "label comet-label";
    el.type = "button";
    el.innerHTML = `${cfg.zh}<em>${cfg.short || cfg.en}</em>`;
    el.dataset.id = cfg.id;
    document.getElementById("labels")?.appendChild(el);
    rec.label = el;
  }

  /* ---------------- 每帧更新 ---------------- */
  const vPos = new THREE.Vector3();
  const vSun = new THREE.Vector3();
  const vDir = new THREE.Vector3();
  const vPerp = new THREE.Vector3();
  const qRot = new THREE.Quaternion();
  const ribbonMid = new THREE.Vector3();
  const ribbonZ = new THREE.Vector3();
  const ribbonZ2 = new THREE.Vector3();
  const ribbonX = new THREE.Vector3();
  const ribbonM = new THREE.Matrix4();
  // 复用的临时向量：避免每帧 new（3 颗彗星 × 60fps）
  const vPerp2 = new THREE.Vector3();
  const vVel = new THREE.Vector3();
  const vTrail = new THREE.Vector3();
  const vAntiSun = new THREE.Vector3();

  function update(days, dt, elapsed, camera) {
    for (const rec of list) {
      rec.frame = (rec.frame || 0) + 1;
      const camDist = camera ? camera.position.distanceTo(rec.node.position) : 0;
      // 远处的彗星降低尾迹更新频率，省 CPU
      if (camDist > 120 && rec.frame % 4 !== 0) continue;
      const cfg = rec.cfg;
      const periodDays = cfg.period * 365.25; // 数据里的周期单位是「年」
      // 有真实轨道根数时，从近日点时刻起算
      const M0 = cfg.Tdays !== undefined
        ? ((days - cfg.Tdays) / periodDays) * TWO_PI
        : (days / periodDays + (cfg.phase || 0)) * TWO_PI;
      const E = solveKepler(((M0 % TWO_PI) + TWO_PI) % TWO_PI, cfg.e);
      const rAu = cfg.a * (1 - cfg.e * Math.cos(E));
      // 真近点角
      const nu = 2 * Math.atan2(Math.sqrt(1 + cfg.e) * Math.sin(E / 2), Math.sqrt(1 - cfg.e) * Math.cos(E / 2));
      const r = displayRadius(rAu);

      if (cfg.raan !== undefined) {
        // 真实轨道面：升交点 + 倾角 + 近日点幅角
        const O = cfg.raan * DEG;
        const i = (cfg.incl || 0) * DEG;
        const w = (cfg.peri || 0) * DEG;
        const u = w + nu;
        const cu = Math.cos(u), su = Math.sin(u);
        const cO = Math.cos(O), sO = Math.sin(O);
        const ci = Math.cos(i), si = Math.sin(i);
        const X = cu * cO - su * sO * ci;
        const Y = cu * sO + su * cO * ci;
        const Z = su * si;
        vPos.set(X * r, Z * r, Y * r);
      } else {
        // 旧的示意轨道
        const x = Math.cos(nu) * r;
        const z = Math.sin(nu) * r;
        const si = Math.sin((cfg.incl || 0) * DEG);
        const ci2 = Math.cos((cfg.incl || 0) * DEG);
        vPos.set(x, -z * si, z * ci2);
      }
      rec.node.position.copy(vPos);
      rec.rAuNow = rAu;

      // 活动强度：真实彗星亮度近似 ∝ 1/r²，近日点爆发
      const activity = clamp(1.45 / Math.max(0.4, rAu * rAu), 0.04, 3.2) * (cfg.tail || 1);
      const tailLen = (2.4 + activity * 5.2) * (cfg.tail || 1);

      // 背离太阳的方向
      vSun.set(0, 0, 0);
      vDir.copy(vPos).sub(vSun).normalize();
      if (vDir.lengthSq() < 0.5) vDir.set(0.3, 0.2, 1).normalize();
      vPerp.crossVectors(vDir, up).normalize();
      if (vPerp.lengthSq() < 0.5) vPerp.set(1, 0, 0);
      vPerp2.crossVectors(vDir, vPerp).normalize();

      // 轨道速度方向（有限差分）：尘埃尾因惯性落在运动后方
      if (!rec.prevPos) rec.prevPos = vPos.clone();
      vVel.copy(vPos).sub(rec.prevPos);
      if (vVel.lengthSq() > 1e-8) rec.velDir = vVel.normalize();
      rec.prevPos.copy(vPos);
      const velDir = rec.velDir || vDir;
      vTrail.copy(vDir).multiplyScalar(0.55).addScaledVector(velDir, -0.85).normalize();
      const trailDir = vTrail;

      const writeTail = (tail, kind, lengthScale, spreadScale) => {
        const { pos, seed, life, geo, lifeAttr } = tail;
        const count = tail.active || tail.count;
        const len = tailLen * lengthScale;
        for (let i = 0; i < count; i++) {
          // 每颗粒子按自身相位沿尾轴流动
          const t = (seed[i] + elapsed * 0.045 + i * 0.00021) % 1;
          const dist = t * len;
          // 起点从彗核附近散开
          const spread = len * spreadScale * (0.25 + t);
          const ang = seed[i] * TAU * 3.1 + t * (kind === "dust" ? 3.2 : 0.6);
          const rr = Math.sqrt((i % 17) / 17);
          const ox = Math.cos(ang) * spread * rr;
          const oz = Math.sin(ang) * spread * rr * (kind === "dust" ? 1.0 : 0.55);

          let px, py, pz;
          if (kind === "ion") {
            // 离子尾：笔直背离太阳，越远越细
            px = vPos.x + vDir.x * dist + vPerp.x * ox + vPerp2.x * oz;
            py = vPos.y + vDir.y * dist + vPerp.y * ox + vPerp2.y * oz;
            pz = vPos.z + vDir.z * dist + vPerp.z * ox + vPerp2.z * oz;
          } else {
            // 尘埃尾：逐渐向轨道后方弯折，越远弯得越多
            const bend = t * t * len * 0.55;
            px = vPos.x + vDir.x * dist * 0.8 + trailDir.x * bend + vPerp.x * ox + vPerp2.x * oz;
            py = vPos.y + vDir.y * dist * 0.8 + trailDir.y * bend + vPerp.y * ox + vPerp2.y * oz;
            pz = vPos.z + vDir.z * dist * 0.8 + trailDir.z * bend + vPerp.z * ox + vPerp2.z * oz;
          }
          pos[i * 3] = px;
          pos[i * 3 + 1] = py;
          pos[i * 3 + 2] = pz;
          life[i] = t;
        }
        geo.attributes.position.needsUpdate = true;
        lifeAttr.needsUpdate = true;
      };

      writeTail(rec.ionTail, "ion", 1.3, 0.016);
      writeTail(rec.dustTail, "dust", 1.0, 0.045);

      rec.ionTail.mat.uniforms.uOpacity.value = clamp(0.12 + activity * 0.22, 0, 0.55);
      rec.dustTail.mat.uniforms.uOpacity.value = clamp(0.07 + activity * 0.16, 0, 0.4);
      rec.halo.material.opacity = clamp(0.2 + activity * 0.3, 0, 0.9);
      rec.halo.scale.setScalar(rec.radius * (2.6 + activity * 2.8));

      // 离子尾光带：始终朝向相机，沿背离太阳方向拉伸
      if (camera) {
        const rl = tailLen * 1.35;
        ribbonMid.copy(vPos).addScaledVector(vDir, rl * 0.5);
        rec.ribbon.position.copy(ribbonMid);
        ribbonZ.subVectors(camera.position, ribbonMid).normalize();
        ribbonX.crossVectors(vDir, ribbonZ).normalize();
        ribbonZ2.crossVectors(ribbonX, vDir).normalize();
        ribbonM.makeBasis(ribbonX, vDir, ribbonZ2);
        rec.ribbon.quaternion.setFromRotationMatrix(ribbonM);
        rec.ribbon.scale.set(rl * 0.13, rl, 1);
        rec.ribbon.material.uniforms.uOpacity.value = clamp(0.14 + activity * 0.22, 0, 0.5);
      }
    }
  }

  function updateLabels(camera, w, h) {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    for (const rec of list) {
      if (!rec.visible) { rec.label.style.display = "none"; continue; }
      tmp.copy(rec.node.position);
      const facing = tmp.clone().normalize().dot(camDir);
      if (facing < 0.2) { rec.label.style.display = "none"; continue; }
      const p = rec.node.position.clone().project(camera);
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (-p.y * 0.5 + 0.5) * h;
      if (x < 0 || x > w || y < 60 || y > h - 60) { rec.label.style.display = "none"; continue; }
      rec.label.style.display = "";
      rec.label.style.left = x + "px";
      rec.label.style.top = y + "px";
      rec.label.style.opacity = String(0.35 + 0.5 * smoothstep(0.2, 0.9, facing));
    }
  }

  function setQuality(preset) {
    const low = preset.key === "ultra" || preset.key === "low";
    const mid = preset.key === "medium";
    for (const rec of list) {
      rec.ionTail.points.visible = true;
      const ionN = low ? 380 : mid ? 900 : rec.ionTail.count;
      const dustN = low ? 280 : mid ? 620 : rec.dustTail.count;
      rec.ionTail.active = ionN;
      rec.dustTail.active = dustN;
      rec.ionTail.geo.setDrawRange(0, ionN);
      rec.dustTail.geo.setDrawRange(0, dustN);
    }
  }

  function getInfo(id) {
    const rec = list.find((r) => r.cfg.id === id);
    if (!rec) return null;
    const c = rec.cfg;
    return {
      id: c.id,
      zh: c.zh,
      en: c.en,
      type: "comet",
      kicker: "彗星 · COMET",
      color: c.color,
      swatch: c.swatch || c.color,
      desc: c.desc,
      rows: [
        ...(c.rows || []),
        ["当前日心距", `${rec.rAuNow.toFixed(2)} AU`],
      ],
      tags: c.tags || [],
    };
  }

  return {
    group, list, update, updateLabels, setQuality, getInfo,
    dispose() {
      for (const d of disposables) d.dispose && d.dispose();
      for (const rec of list) rec.label?.remove();
    },
  };
}
