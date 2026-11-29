import { PROBE_EPHEMERIS } from "./probe-ephemeris.js";
import * as THREE from "three";
import { orbitDistance } from "./solar.js";
import { raDecToWorld } from "./constellations.js";
import { clamp, TAU, DEG, makeGlowTexture, smoothstep } from "./util.js";

/* ==================================================================
 *  探测器：旅行者 1/2、新视野号、帕克太阳探测器
 *  轨迹用「日心距 + 天球方向」关键点拟合；位置随模拟时间推进。
 * ================================================================== */

function probeModel(size, color) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde6, roughness: 0.55, metalness: 0.5,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9b25e, roughness: 0.45, metalness: 0.7,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x2a3a55, roughness: 0.4, metalness: 0.6,
    emissive: new THREE.Color(color), emissiveIntensity: 0.08,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.62), bodyMat);
  g.add(body);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 9, 0, TAU, 0, Math.PI / 2), goldMat);
  dish.rotation.x = Math.PI / 2;
  dish.position.z = 0.36;
  g.add(dish);
  const panelL = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.03, 0.4), panelMat);
  panelL.position.set(-0.95, 0, 0);
  const panelR = panelL.clone();
  panelR.position.x = 0.95;
  g.add(panelL, panelR);
  g.scale.setScalar(size);
  return g;
}

export function createProbes(probeData) {
  const group = new THREE.Group();
  group.name = "probes";
  const disposables = [];
  const list = [];

  const glowTex = makeGlowTexture([
    [0, "rgba(255,255,255,0.95)"],
    [0.25, "rgba(190,225,255,0.45)"],
    [0.6, "rgba(130,180,255,0.1)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(glowTex);

  for (const cfg of probeData) {
    let curve = null;
    let line = null, traveled = null;
    let ellipse = null;
    const color = new THREE.Color(cfg.color);

    if (cfg.parker) {
      // 帕克：大椭圆轨道（近日点极近太阳）
      const { perihelion, aphelion, incl } = cfg.parker;
      const a = (perihelion + aphelion) / 2;
      const e = (aphelion - perihelion) / (aphelion + perihelion);
      cfg.parker.a = a;
      cfg.parker.e = e;
      const pts = [];
      const N = 512;
      const si = Math.sin(incl * DEG), ci = Math.cos(incl * DEG);
      for (let i = 0; i <= N; i++) {
        const nu = (i / N) * TAU;
        const rAu = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
        const r = orbitDistance(rAu);
        const x = Math.cos(nu) * r, z = Math.sin(nu) * r;
        pts.push(new THREE.Vector3(x, -z * si, z * ci));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      group.add(line);
      disposables.push(geo, mat);
      ellipse = { a, e, incl, N };
    } else {
      const eph0 = PROBE_EPHEMERIS[cfg.id];
      let pts;
      let times = null;
      if (eph0 && eph0.xyz.length > 2) {
        // 有真实星历：轨迹线直接由星历采样生成（保留每个点的时间，用于进度显示）
        const step = Math.max(1, Math.floor(eph0.xyz.length / 240));
        pts = [];
        times = [];
        for (let i = 0; i < eph0.xyz.length; i += step) {
          const [X, Y, Z] = eph0.xyz[i];
          const rAu = Math.hypot(X, Y, Z);
          const r = orbitDistance(rAu);
          pts.push(new THREE.Vector3((X / rAu) * r, (Z / rAu) * r, (Y / rAu) * r));
          times.push(eph0.t0 + i * eph0.step);
        }
        // 数据到 2019 年为止：按末段速度外推到 2040 年
        const last = eph0.xyz[eph0.xyz.length - 1];
        for (let k = 1; k <= 48; k++) {
          const dt = k * 160;
          const X = last[0] + eph0.vel[0] * dt;
          const Y = last[1] + eph0.vel[1] * dt;
          const Z = last[2] + eph0.vel[2] * dt;
          const rAu = Math.hypot(X, Y, Z);
          const r = orbitDistance(rAu);
          pts.push(new THREE.Vector3((X / rAu) * r, (Z / rAu) * r, (Y / rAu) * r));
          times.push(eph0.tEnd + dt);
        }
      } else {
        curve = new THREE.CatmullRomCurve3(
          cfg.waypoints.map(([au, ra, dec]) => raDecToWorld(ra, dec, orbitDistance(au))),
          false, "catmullrom", 0.25
        );
        pts = curve.getPoints(400);
      }

      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      group.add(line);
      disposables.push(geo, mat);

      const tGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const tMat = new THREE.LineBasicMaterial({
        color, transparent: true, opacity: 0.6,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      traveled = new THREE.Line(tGeo, tMat);
      traveled.frustumCulled = false;
      traveled.geometry.setDrawRange(0, 0);
      group.add(traveled);
      disposables.push(tGeo, tMat);

      if (times) {
        traveled.userData.times = times;
      }
    }

    /* 探测器本体 + 光点 */
    const model = probeModel(cfg.size || 1, cfg.color);
    model.visible = true;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex,
      color,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    glow.scale.setScalar(7);
    const node = new THREE.Group();
    node.add(model, glow);
    group.add(node);
    disposables.push(glow.material);

    const rec = {
      cfg, node, model, glow, curve, line, traveled, ellipse,
      pathLength: curve ? curve.getLength() : 0,
      visible: true, auNow: 0,
    };
    list.push(rec);

    const el = document.createElement("button");
    el.className = "label probe-label";
    el.type = "button";
    el.innerHTML = `${cfg.zh}<em>${cfg.en}</em>`;
    el.dataset.id = cfg.id;
    document.getElementById("labels")?.appendChild(el);
    rec.label = el;
  }

  /* ---------------- 位置计算 ---------------- */
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  function update(days, elapsed) {
    for (const rec of list) {
      const cfg = rec.cfg;
      const eph = PROBE_EPHEMERIS[cfg.id];
      if (eph && eph.xyz.length > 1) {
        // 真实星历：线性插值日心黄道坐标（AU）
        const fi = (days - eph.t0) / eph.step;
        let X, Y, Z;
        if (fi > eph.xyz.length - 1 && eph.vel) {
          // 超出采样范围：按最后一段速度直线外推（探测器在深空近似匀速）
          const last = eph.xyz[eph.xyz.length - 1];
          const dt = days - eph.tEnd;
          X = last[0] + eph.vel[0] * dt;
          Y = last[1] + eph.vel[1] * dt;
          Z = last[2] + eph.vel[2] * dt;
        } else {
          const i0 = Math.max(0, Math.min(eph.xyz.length - 2, Math.floor(fi)));
          const f = Math.max(0, Math.min(1, fi - i0));
          const a0 = eph.xyz[i0];
          const a1 = eph.xyz[i0 + 1];
          X = a0[0] + (a1[0] - a0[0]) * f;
          Y = a0[1] + (a1[1] - a0[1]) * f;
          Z = a0[2] + (a1[2] - a0[2]) * f;
        }
        const rAu = Math.hypot(X, Y, Z);
        const r = orbitDistance(rAu);
        // 黄道 (X, Y, Z) → 场景 (x, y=Z, z=Y)
        rec.node.position.set((X / rAu) * r, (Z / rAu) * r, (Y / rAu) * r);
        rec.auNow = rAu;
        if (rec.traveled) {
          // 按每个顶点的时间做二分查找，进度与位置严格一致
          const times = rec.traveled.userData.times;
          if (times) {
            let lo = 0, hi = times.length - 1;
            while (lo < hi) {
              const mid = (lo + hi + 1) >> 1;
              if (times[mid] <= days) lo = mid; else hi = mid - 1;
            }
            const total = rec.traveled.geometry.attributes.position.count;
            const n = Math.min(total, lo + 1) * 3;
            rec.traveled.geometry.setDrawRange(0, Math.floor(n / 3));
            rec.traveled.geometry.computeBoundingSphere();
          }
        }
      } else if (cfg.parker) {
        const { a, e, incl, periodDays } = cfg.parker;
        const M = ((days / periodDays) % 1 + 1) % 1 * TAU;
        let E = M;
        for (let i = 0; i < 5; i++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
        const rAu = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
        const r = orbitDistance(rAu);
        const si = Math.sin(incl * DEG), ci = Math.cos(incl * DEG);
        const x = Math.cos(nu) * r, z = Math.sin(nu) * r;
        rec.node.position.set(x, -z * si, z * ci);
        rec.auNow = rAu;
        rec.speed = 0.69; // 近似 km/s 峰值
      } else {
        const span = cfg.nowDay - cfg.launchDay;
        const t = clamp((days - cfg.launchDay) / span, 0, 1.6);
        if (t <= 1) {
          rec.curve.getPointAt(clamp(t, 0, 1), tmpA);
          rec.curve.getTangentAt(clamp(t, 0.999, 1), tmpB);
        } else {
          rec.curve.getPointAt(1, tmpA);
          rec.curve.getTangentAt(1, tmpB);
          tmpA.addScaledVector(tmpB, (t - 1) * rec.pathLength * 0.35);
        }
        rec.node.position.copy(tmpA);
        // 当前日心距（粗略线性插值）
        const wps = cfg.waypoints;
        const u = clamp(t, 0, 1);
        rec.auNow = wps[0][0] + (wps[wps.length - 1][0] - wps[0][0]) * Math.pow(u, 0.8);
        if (rec.traveled) {
          const total = rec.traveled.geometry.attributes.position.count;
          const n = Math.round(clamp(t, 0, 1) * total);
          rec.traveled.geometry.setDrawRange(0, n);
          rec.traveled.geometry.computeBoundingSphere();
        }
      }
      // 光点随距离略微放大，远处也能看见
      rec.glow.scale.setScalar(3.2 + Math.min(7, rec.node.position.length() * 0.01));
      // 模型朝向：背向太阳，稍微摆动
      rec.model.rotation.y = elapsed * 0.2;
      rec.model.rotation.z = Math.sin(elapsed * 0.3) * 0.1;
    }
  }

  function updateLabels(camera, w, h) {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    for (const rec of list) {
      if (!rec.visible) { rec.label.style.display = "none"; continue; }
      const p = rec.node.position.clone().project(camera);
      const facing = rec.node.position.clone().normalize().dot(camDir);
      if (facing < 0.05 || p.z > 1) { rec.label.style.display = "none"; continue; }
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (-p.y * 0.5 + 0.5) * h;
      if (x < 0 || x > w || y < 60 || y > h - 60) { rec.label.style.display = "none"; continue; }
      rec.label.style.display = "";
      rec.label.style.left = x + "px";
      rec.label.style.top = y + "px";
      rec.label.style.opacity = String(0.35 + 0.5 * smoothstep(0.05, 0.8, facing));
    }
  }

  function setVisible(on) {
    group.visible = on;
    for (const rec of list) rec.label.style.display = on ? "" : "none";
  }

  function setQuality(preset) {
    const low = preset.key === "ultra" || preset.key === "low";
    for (const rec of list) {
      rec.line.material.opacity = low ? 0.1 : 0.16;
      if (rec.traveled) rec.traveled.material.opacity = low ? 0.35 : 0.6;
    }
  }

  function getInfo(id) {
    const rec = list.find((r) => r.cfg.id === id);
    if (!rec) return null;
    const c = rec.cfg;
    return {
      id: c.id, zh: c.zh, en: c.en, type: "probe",
      kicker: "探测器 · SPACECRAFT",
      color: c.color, swatch: c.swatch,
      desc: c.desc,
      rows: [...(c.rows || []), ["模拟日心距", `${rec.auNow.toFixed(1)} AU`]],
      tags: c.tags || [],
    };
  }

  return { group, list, update, updateLabels, setVisible, setQuality, getInfo, dispose() {
    for (const d of disposables) d.dispose && d.dispose();
    for (const rec of list) rec.label?.remove();
  } };
}
