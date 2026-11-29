import * as THREE from "three";
import { rand, TAU, clamp, makeGlowTexture, smoothstep } from "./util.js";

/* ==================================================================
 *  系外行星系统：TRAPPIST-1 / 比邻星 b / 开普勒-452b
 *  轨道与尺寸做了压缩，便于同屏观察；点击行星查看资料。
 * ================================================================== */

const ORBIT_SCALE = 62;
const PLANET_SCALE = 2.7;

function planetTexture(base, accent, seed = 3) {
  const W = 256, H = 128;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const img = g.createImageData(W, H);
  const a = new THREE.Color(base), b = new THREE.Color(accent);
  let s = seed * 7919;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const hash = (x, y, k) => {
    let n = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  };
  const sm = (t) => t * t * (3 - 2 * t);
  const n2 = (x, y, k) => {
    const xi = Math.floor(x), yi = Math.floor(y), tx = sm(x - xi), ty = sm(y - yi);
    const v00 = hash(xi, yi, k), v10 = hash(xi + 1, yi, k);
    const v01 = hash(xi, yi + 1, k), v11 = hash(xi + 1, yi + 1, k);
    const top = v00 + (v10 - v00) * tx, bot = v01 + (v11 - v01) * tx;
    return top + (bot - top) * ty;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0, amp = 0.55, f = 4;
      for (let o = 0; o < 4; o++) { v += n2((x / W) * f, (y / H) * f, o + 1) * amp; amp *= 0.5; f *= 2.2; }
      v = clamp(v, 0, 1);
      const c = a.clone().lerp(b, Math.pow(v, 1.4));
      const i = (y * W + x) * 4;
      img.data[i] = c.r * 255; img.data[i + 1] = c.g * 255; img.data[i + 2] = c.b * 255; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createExoplanets(systems) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010206);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 4000);
  camera.position.set(0, 16, 42);

  const root = new THREE.Group();
  scene.add(root);
  const disposables = [];
  const labels = [];
  const state = { systemId: systems[0].id, t: 0, planets: [], star: null };

  const glowTex = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.15, "rgba(255,236,200,0.7)"],
    [0.45, "rgba(255,160,90,0.18)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(glowTex);

  const labelLayer = document.getElementById("labels");

  function clearSystem() {
    for (const d of disposables.splice(0)) d.dispose && d.dispose();
    while (root.children.length) root.remove(root.children[0]);
    for (const l of labels.splice(0)) l.el.remove();
  }

  function build(id) {
    clearSystem();
    const sys = systems.find((s) => s.id === id) || systems[0];
    state.systemId = sys.id;

    /* 恒星 */
    const starColor = new THREE.Color(sys.star.color);
    const starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 40, 28),
      new THREE.MeshBasicMaterial({ color: starColor, toneMapped: false })
    );
    root.add(starMesh);
    disposables.push(starMesh.geometry, starMesh.material);

    const corona = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: starColor, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    corona.scale.setScalar(30);
    root.add(corona);
    disposables.push(corona.material);

    const light = new THREE.PointLight(starColor, 3.2, 0, 0);
    root.add(light);

    /* 行星 */
    state.planets = [];
    sys.planets.forEach((p, i) => {
      const R = Math.max(0.55, p.radius * PLANET_SCALE);
      const orbitR = p.orbit * ORBIT_SCALE + 6.0;

      const orbitGeo = new THREE.BufferGeometry();
      const pts = [];
      for (let k = 0; k <= 128; k++) {
        const a = (k / 128) * TAU;
        pts.push(new THREE.Vector3(Math.cos(a) * orbitR, 0, Math.sin(a) * orbitR));
      }
      orbitGeo.setFromPoints(pts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: 0x6f9fd8, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      root.add(new THREE.Line(orbitGeo, orbitMat));
      disposables.push(orbitGeo, orbitMat);

      const tex = planetTexture(p.color || "#8fb0c9", "#3a4658", i + 3);
      disposables.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, roughness: 0.9, metalness: 0.02,
        emissiveMap: tex, emissive: new THREE.Color(0x30404f), emissiveIntensity: 0.06,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 24), mat);
      const holder = new THREE.Group();
      holder.add(mesh);
      root.add(holder);
      disposables.push(mesh.geometry, mat);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: new THREE.Color(p.color || "#8fb0c9"),
        transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo.scale.setScalar(R * 4.2);
      holder.add(halo);
      disposables.push(halo.material);

      const rec = {
        data: p, orbitR, R, holder, mesh, halo,
        phase: rand(0, TAU),
        speed: TAU / Math.max(0.6, Math.log10(p.period + 10) * 3.2),
        parent: sys,
      };
      state.planets.push(rec);

      const el = document.createElement("button");
      el.className = "label exo-label";
      el.type = "button";
      el.innerHTML = `${p.zh}<em>${p.radius.toFixed(2)} R⊕</em>`;
      el.dataset.id = p.id;
      labelLayer?.appendChild(el);
      labels.push({ rec, el, dy: (i % 2 === 0 ? -18 : -34) });
    });

    // 恒星标签
    const starEl = document.createElement("button");
    starEl.className = "label exo-label star-label";
    starEl.type = "button";
    starEl.innerHTML = `${sys.star.zh}<em>${sys.zh}</em>`;
    starEl.dataset.id = "exo-star";
    labelLayer?.appendChild(starEl);
    labels.push({ star: true, el: starEl });

    state.star = sys.star;

    // 相机取景
    const maxOrbit = Math.max(...sys.planets.map((p) => p.orbit)) * ORBIT_SCALE + 4.2;
    const dist = maxOrbit * 2.25 + 18;
    camera.position.set(0, dist * 0.42, dist);
    camera.lookAt(0, -42, 0);
  }

  function update(dt) {
    state.t += dt;
    for (const rec of state.planets) {
      const a = rec.phase + state.t * rec.speed * 0.05;
      rec.holder.position.set(Math.cos(a) * rec.orbitR, 0, Math.sin(a) * rec.orbitR);
      rec.mesh.rotation.y += dt * 0.4;
      // 潮汐锁定示意：始终一面朝向恒星
      rec.mesh.rotation.y = -a + Math.PI / 2;
    }
  }

  const tmp = new THREE.Vector3();
  function project(v, camera, w, h) {
    tmp.copy(v).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, visible: tmp.z < 1 };
  }

  function updateLabels(camera, w, h, visible) {
    for (const l of labels) {
      if (!visible) { l.el.style.display = "none"; continue; }
      const pos = l.star ? new THREE.Vector3(0, 0, 0) : l.rec.holder.position;
      const p = project(pos, camera, w, h);
      if (!p.visible || p.x < 0 || p.x > w || p.y < 60 || p.y > h - 40) {
        l.el.style.display = "none";
        continue;
      }
      l.el.style.display = "";
      l.el.style.left = p.x + "px";
      l.el.style.top = (p.y - 22) + "px";
      l.el.style.opacity = l.star ? "0.75" : "0.9";
    }
  }

  function getInfo(id) {
    const sys = systems.find((s) => s.id === state.systemId);
    if (!sys) return null;
    if (id === "exo-star") {
      return {
        id: sys.id + "-star",
        zh: sys.star.zh,
        en: sys.zh,
        type: "star",
        kicker: "母恒星 · HOST STAR",
        color: sys.star.color,
        swatch: sys.star.color,
        desc: sys.desc,
        rows: [
          ["恒星半径", `${sys.star.radius} 倍太阳`],
          ["表面温度", `${sys.star.tempK} K`],
          ["距地球", `${sys.distance} ${sys.distanceUnit}`],
          ["行星数量", `${sys.planets.length} 颗`],
        ],
        tags: sys.tags || [],
      };
    }
    const p = sys.planets.find((x) => x.id === id);
    if (!p) return null;
    return {
      id: p.id,
      zh: p.zh,
      en: p.id.toUpperCase(),
      type: "exoplanet",
      kicker: "系外行星 · EXOPLANET",
      color: p.color,
      swatch: p.color,
      desc: p.desc,
      rows: [
        ["半径", `${p.radius.toFixed(2)} 地球半径`],
        ["公转周期", `${p.period} 地球日`],
        ["相对轨道", `${(p.orbit * 52).toFixed(1)} 单位（压缩）`],
        ["表面温度", p.temp],
        ["母恒星", sys.zh],
        ["距地球", `${sys.distance} ${sys.distanceUnit}`],
      ],
      tags: ["系外行星", sys.zh, "凌星法发现", "潮汐锁定"],
    };
  }

  build(systems[0].id);

  return {
    scene, camera, root, state, labels,
    build, update, project, updateLabels, getInfo,
    setSystem(id) { build(id); },
    setQuality(preset) {
      const low = preset.key === "ultra" || preset.key === "low";
      for (const rec of state.planets) {
        rec.halo.visible = !low;
      }
    },
    dispose() { clearSystem(); },
  };
}
