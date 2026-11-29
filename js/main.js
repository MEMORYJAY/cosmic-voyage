import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createUniverse, probeWebGL } from "./universe.js";
import { createSky, createStarCatalog } from "./sky.js";
import { createSolarSystem, planetRadius, orbitDistance } from "./solar.js";
import { createGalaxy } from "./galaxy.js";
import { createConstellations, raDecToWorld } from "./constellations.js";
import { createAsterisms } from "./asterisms.js";
import { createComets } from "./comets.js";
import { createProbes } from "./probes.js";
import { createCosmic } from "./cosmic.js";
import { createExoplanets } from "./exoplanets.js";
import { createStations, STATIONS } from "./stations.js";
import { createEvolution } from "./timeline.js";
import { createJourney } from "./journey.js";
import { createBloom } from "./bloom.js";
import { createDemo } from "./demo.js";
import { nextEclipses, formatEclipseTime } from "./eclipse.js";
import { createQuality, PRESETS } from "./quality.js";
import { SUN, PLANETS, DWARFS, MOONS, COMETS, PROBES, SGR_A, EXO_SYSTEMS, SURFACE, TYPE_LABEL, STARS } from "./data.js";
import { clamp, rand, TAU } from "./util.js";

/* ==================================================================
 *  入口：装配场景 / 界面 / 交互
 * ================================================================== */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const canvas = $("#scene");
const loaderEl = $("#loader");
const loadBar = $("#load-bar");
const loadStatus = $("#load-status");
const labelsEl = $("#labels");

const setProgress = (p, text) => {
  loadBar.style.width = Math.round(p * 100) + "%";
  if (text) loadStatus.textContent = text;
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const toastEl = $("#toast");
let toastTimer = 0;
function toast(msg, ms = 2200) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
}

/* ------------------------------------------------------------------ */
async function boot() {
  setProgress(0.06, "正在点亮星空 …");
  await nextFrame();

  const uni = createUniverse(canvas);
  const { renderer, scene, camera, controls } = uni;

  // 调试参数：?cfg=light 使用简化配置
  const TESTCFG = new URLSearchParams(location.search).get("cfg") || "all";
  const LIGHT = TESTCFG === "light";
  if (LIGHT) renderer.setPixelRatio(1);

  /* ---------- 星空 ---------- */
  const sky = createSky({
    milkywayB64: LIGHT ? null : window.ASSETS?.milkyway,
    starCount: LIGHT ? 20000 : 90000,
  });
  scene.add(sky.group);
  scene.background = new THREE.Color(0x02040a);
  canvas.addEventListener("webglcontextlost", (e) => {
    console.warn("[cosmos] webgl context lost", performance.now().toFixed(0));
  });

  /* ---------- 真实星座与亮星 ---------- */
  const constellations = createConstellations(window.STAR_CATALOG || { stars: [], constellations: [] }, {
    radius: 6600,
  });
  scene.add(constellations.group);
  const asterisms = createAsterisms({ radius: 6450 });
  asterisms.setVisible(false);
  scene.add(asterisms.group);
  setProgress(0.22, "正在生成 12 万颗恒星 …");
  await nextFrame();

  /* ---------- 太阳系 ---------- */
  const solar = createSolarSystem({ assets: window.ASSETS || {} });
  solar.state.home.set(0, 52, 114);
  solar.state.homeTarget.set(0, 7, 15);
  scene.add(solar.root);
  setProgress(0.4, "正在装载行星表面数据 …");
  await solar.ready;
  setProgress(0.78, "正在计算轨道与光照 …");
  await nextFrame();

  /* ---------- 天文演示（四季 / 日月食） ---------- */
  let demo = null;
  let demoOn = false;
  const ensureDemo = () => (demo || (demo = createDemo(canvas)));

  /* ---------- Bloom 后期 ---------- */
  const bloom = createBloom(renderer);
  let bloomWanted = true;
  let userBloom = true;
  function renderScene(sc, cam) {
    if (bloom.enabled) bloom.render(sc, cam);
    else renderer.render(sc, cam);
  }

  /* ---------- 十的幂 · 尺度之旅 ---------- */
  let journey = null;
  let journeyOn = false;
  const ensureJourney = () => (journey || (journey = createJourney()));

  /* ---------- 演化时间轴 ---------- */
  const evolution = createEvolution({ onApply: (stage) => applyEvolution(stage) });

  function applyEvolution(stage) {
    solar.sunMat.uniforms.uTint.value.set(stage.sun.tint);
    solar.state.evoSunScale = stage.sun.scale;
    solar.state.evoScale = stage.sun.scale;
    solar.coronaA.material.color.set(stage.sun.tint);
    solar.coronaB.material.color.set(stage.sun.tint);
    solar.coronaA.material.opacity = stage.sun.scale > 2 ? 0.45 : 0.9;
    solar.coronaB.material.opacity = stage.sun.scale > 2 ? 0.22 : 0.5;
    const earth = solar.bodies.earth;
    if (earth) {
      earth.mesh.material.color.set(stage.earth.tint);
      const g = stage.earth.glow || 0;
      earth.mesh.material.emissive.setRGB(1, 0.35, 0.1).multiplyScalar(g * 0.55);
    }
    const moon = solar.bodies.moon;
    if (moon && moon.holder) moon.holder.visible = !!stage.moon;
  }

  /* ---------- 空间站（挂在地球上） ---------- */
  const stations = createStations(solar.bodies.earth.holder);

  /* ---------- 彗星 ---------- */
  const comets = createComets(COMETS);
  scene.add(comets.group);

  /* ---------- 探测器 ---------- */
  const probes = createProbes(PROBES);
  scene.add(probes.group);

  /* ---------- 远景真实恒星 ---------- */
  const catalog = createStarCatalog(STARS);
  scene.add(catalog.group);
  catalog.group.visible = false;
  setProgress(0.86, "正在校准银河坐标 …");
  await nextFrame();

  /* ---------- 银河系视图 ---------- */
  const galaxy = createGalaxy();
  const galControls = new OrbitControls(galaxy.camera, canvas);
  galControls.enableDamping = true;
  galControls.dampingFactor = 0.06;
  galControls.rotateSpeed = 0.5;
  galControls.zoomSpeed = 0.9;
  galControls.minDistance = 40;
  galControls.maxDistance = 4200;
  galControls.target.set(0, 0, 0);
  galControls.enabled = false;

  /* ---------- 本星系群 + 宇宙微波背景 ---------- */
  const cosmic = createCosmic();
  const cosmicControls = new OrbitControls(cosmic.camera, canvas);
  cosmicControls.enableDamping = true;
  cosmicControls.dampingFactor = 0.06;
  cosmicControls.rotateSpeed = 0.5;
  cosmicControls.zoomSpeed = 0.9;
  cosmicControls.minDistance = 1;
  cosmicControls.maxDistance = 600;
  cosmicControls.target.set(0, 0, 0);
  cosmicControls.enabled = false;

  /* ---------- 系外行星系统 ---------- */
  const exo = createExoplanets(EXO_SYSTEMS);
  const exoControls = new OrbitControls(exo.camera, canvas);
  exoControls.enableDamping = true;
  exoControls.dampingFactor = 0.06;
  exoControls.rotateSpeed = 0.5;
  exoControls.zoomSpeed = 0.9;
  exoControls.minDistance = 6;
  exoControls.maxDistance = 260;
  exoControls.target.set(0, 0, 0);
  exoControls.enabled = false;

  /* ---------- 画质（自动检测软件渲染 + 像素预算） ---------- */
  const quality = createQuality(renderer, {
    apply(p) {
      sky.setStarCount(p.stars);
      sky.setGlow(p.glow);
      solar.setQuality(p);
      galaxy.setStarCount(p.galaxyStars);
      galaxy.setGlow(p.glow);
      constellations.quality(p);
      comets.setQuality(p);
      probes.setQuality(p);
      cosmic.setQuality(p);
      exo.setQuality(p);
      stations.setQuality(p);
      bloomWanted = p.bloom !== false;
      bloom.setEnabled(bloomWanted && userBloom);
      // 软件渲染时跳过银河天穹（省一次全屏贴图采样）
      sky.setMilkyWayVisible(p.background !== false);
    },
  });
  const qState = quality.init();

  /* 软件渲染提示条（这是电脑端卡顿最常见的原因） */
  function friendlyGpu(raw) {
    const s = String(raw || "");
    if (/basic render/i.test(s)) return "Microsoft Basic Render Driver（WARP 软件光栅化）";
    if (/swiftshader/i.test(s)) return "SwiftShader（软件光栅化）";
    if (/llvmpipe|softpipe/i.test(s)) return "llvmpipe（软件光栅化）";
    const m = s.match(/ANGLE \(([^,]+),\s*([^()]+(?:\([^)]*\))?)/);
    if (m) return `${m[1].trim()} · ${m[2].trim()}`.slice(0, 52);
    return s.slice(0, 52);
  }

  function showGpuWarning(gpuName) {
    const el = $("#gpu-warn");
    if (!el) return;
    const nameEl = el.querySelector(".gpu-name");
    if (nameEl) nameEl.textContent = friendlyGpu(gpuName);
    el.classList.remove("hidden");
    el.querySelector(".gw-help")?.addEventListener("click", () => {
      $("#help-panel").classList.remove("hidden");
      refreshHelpPerf();
      el.classList.add("hidden");
    });
    el.querySelector(".gw-close")?.addEventListener("click", () => el.classList.add("hidden"));
  }

  /* 帮助面板里的实时性能信息 */
  function refreshHelpPerf() {
    const box = $("#help-perf");
    if (!box) return;
    const q = quality.getState();
    const c = canvas;
    const soft = q.gpu.software;
    box.innerHTML =
      `<span>渲染器：<b>${friendlyGpu(q.gpu.name)}</b></span>` +
      `<span>分辨率：<b>${c.width}×${c.height}</b> · 画质：<b>${q.preset.label}</b>` +
      ` · 帧率：<b>${perf.fps} FPS</b></span>` +
      (soft
        ? `<span class="warn">检测到软件渲染：请在 Chrome 设置中开启「使用图形加速」，并确认显卡驱动正常。</span>`
        : `<span class="ok">硬件加速已启用。</span>`);
  }

  /* ================= 界面 ================= */
  buildCatalog(solar, galaxy);
  buildLabels();
  bindUI();
  if (qState.gpu.software) showGpuWarning(qState.gpu.name);
  setProgress(1, "准备就绪");
  await wait(360);

  loaderEl.classList.add("done");
  setTimeout(() => $("#hint")?.classList.remove("hidden"), 1400);
  setTimeout(() => $("#hint")?.classList.add("hidden"), 13000);

  /* ================= 主循环 ================= */
  const clock = new THREE.Clock();
  let elapsed = 0;
  let view = "solar";
  let transitioning = false;

  const viewState = {
    active: "solar",
    tour: false,
    tourIdx: 0,
    tourTimer: 0,
    started: false,
  };

  /* 开场：从更远处飞入，最终停在内太阳系 + 木星的构图 */
  const CAM_HOME = new THREE.Vector3(0, 52, 114);
  const intro = {
    t: 0, dur: 3.6, active: true,
    from: new THREE.Vector3(0, 104, 212),
    to: CAM_HOME.clone(),
  };
  camera.position.copy(intro.from);
  controls.target.set(0, 7, 15);

  const tmpV = new THREE.Vector3();
  const perf = { frames: 0, fpsT: 0, fps: 60 };
  const fpsEl = document.getElementById("fps");

  function onResize() {
    uni.onResize();
    galaxy.camera.aspect = window.innerWidth / window.innerHeight;
    galaxy.camera.updateProjectionMatrix();
    cosmic.camera.aspect = window.innerWidth / window.innerHeight;
    cosmic.camera.updateProjectionMatrix();
    exo.camera.aspect = window.innerWidth / window.innerHeight;
    exo.camera.updateProjectionMatrix();
    if (journey) {
      journey.camera.aspect = window.innerWidth / window.innerHeight;
      journey.camera.updateProjectionMatrix();
    }
    quality.resize();
    bloom.setSize(renderer.domElement.width, renderer.domElement.height);
  }
  window.addEventListener("resize", onResize);

  function animate() {
    requestAnimationFrame(animate);
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    elapsed += dt;

    // 画质自适应：帧时间持续偏高就降档（软件渲染时锁死在「流畅」）
    quality.feed(raw);
    perf.frames++;
    perf.fpsT += dt;
    if (perf.fpsT >= 0.5) {
      perf.fps = Math.round(perf.frames / perf.fpsT);
      perf.frames = 0;
      perf.fpsT = 0;
      if (!fpsEl.classList.contains("hidden")) {
        const q = quality.getState();
        const c = canvas;
        fpsEl.textContent =
          `${perf.fps} FPS · ${c.width}×${c.height} · ${q.preset.label}` +
          (q.gpu.software ? " · 软件渲染" : "");
      }
    }

    if (demoOn) {
      demo.update(dt);
      demo.controls.update();
      renderScene(demo.scene, demo.camera);
      syncDemoHUD();
      return;
    }

    if (stationView) {
      stationFill.visible = true;
      stationFill.position.copy(camera.position);
    } else {
      stationFill.visible = false;
    }

    if (journeyOn) {
      journey.update(dt);
      syncJourneyHUD();
      renderScene(journey.scene, journey.camera);
      return;
    }

    if (view === "solar") {
      sky.update(elapsed, dt);
      solar.update(dt, elapsed, camera, controls);
      comets.update(solar.state.days, dt, elapsed, camera);
      probes.update(solar.state.days, elapsed);
      stations.update(dt, camera);

      // 太阳光晕随镜头距离自适应，近观时不会糊满屏幕
      {
        const camDist = camera.position.length();
        const near = clamp((camDist - 6) / 40, 0, 1);
        const cc = solar.coronaC;
        cc.material.opacity = (0.03 + 0.2 * near) * (0.92 + Math.sin(elapsed * 0.45) * 0.08);
        cc.scale.setScalar(2.6 * (6 + 30 * near));
      }

      // 开场动画（按真实时间推进，不受帧率影响）
      if (intro.active) {
        intro.t += Math.min(raw, 0.25);
        const k = clamp(intro.t / intro.dur, 0, 1);
        const e = 1 - Math.pow(1 - k, 3);
        camera.position.lerpVectors(intro.from, intro.to, e);
        if (k >= 1) {
          intro.active = false;
        } else if (k > 0.98) {
          controls.target.copy(solar.state.homeTarget);
        }
      } else {
        solar.preCamera(dt, camera, controls);
        controls.update();
        solar.postCamera(camera, controls);
      }

      // 巡游
      if (viewState.tour && !transitioning) {
        viewState.tourTimer += dt;
        if (viewState.tourTimer > 5.2) {
          viewState.tourTimer = 0;
          viewState.tourIdx = (viewState.tourIdx + 1) % TOUR_LIST.length;
          solar.focusOn(TOUR_LIST[viewState.tourIdx], camera, controls);
          highlightCatalog(TOUR_LIST[viewState.tourIdx]);
        }
      }

      updateLabels();
      renderScene(scene, camera);
    } else if (view === "galaxy") {
      galaxy.update(dt);
      galControls.update();
      renderScene(galaxy.scene, galaxy.camera);
      updateGalaxyLabels();
    } else if (view === "cosmic") {
      cosmic.update(dt);
      cosmicControls.update();
      renderScene(cosmic.scene, cosmic.camera);
      updateCosmicLabels();
    } else {
      exo.update(dt);
      exoControls.update();
      renderScene(exo.scene, exo.camera);
      exo.updateLabels(exo.camera, window.innerWidth, window.innerHeight, true);
    }
  }

  /* ---------------- 标签 ---------------- */
  function buildLabels() {
    const all = [
      { id: "sun", zh: SUN.zh, en: SUN.en, cls: "label sun" },
      ...PLANETS.map((p) => ({ id: p.id, zh: p.zh, en: p.en, cls: "label" })),
      ...DWARFS.map((p) => ({ id: p.id, zh: p.zh, en: p.en, cls: "label dim" })),
      { id: "moon", zh: "月球", en: "Moon", cls: "label dim" },
      ...MOONS.map((m) => ({ id: m.id, zh: m.zh, en: m.en, cls: "label dim" })),
    ];
    all.forEach((item) => {
      const el = document.createElement("div");
      el.className = item.cls;
      el.dataset.id = item.id;
      el.innerHTML = `${item.zh}<em>${item.en}</em>`;
      el.style.opacity = "0";
      labelsEl.appendChild(el);
      solar.registerLabel(item.id, el);
    });
  }

  function updateLabels() {
    const show = solar.state.showLabels && view === "solar";
    labelsEl.style.display = show ? "" : "none";
    if (!show) {
      constellations.updateLabels(camera, 0, 0);
      return;
    }
    solar.updateLabels(camera, window.innerWidth, window.innerHeight);
    constellations.updateLabels(camera, window.innerWidth, window.innerHeight);
    asterisms.updateLabels(camera, window.innerWidth, window.innerHeight);
    comets.updateLabels(camera, window.innerWidth, window.innerHeight);
    probes.updateLabels(camera, window.innerWidth, window.innerHeight);
    updateStationLabels();
    // 选中/悬停高亮
    for (const lr of solar.labelRegistry) {
      const on = solar.state.selected === lr.id;
      lr.el.classList.toggle("selected", on);
      lr.el.classList.toggle("hover", !on && hoverId === lr.id);
      const dist = lr.el.style.display === "none" ? 0 : 1;
      lr.el.style.opacity = String(0.34 + 0.66 * (on ? 1 : hoverId === lr.id ? 0.9 : 1));
    }
  }

  /* ---------------- 空间站标签与模块标签 ---------------- */
  const stationLabels = STATIONS.map((cfg) => {
    const el = document.createElement("div");
    el.className = "label station-label";
    el.dataset.id = cfg.id;
    el.innerHTML = `${cfg.zh}<em>${cfg.en}</em>`;
    el.style.display = "none";
    labelsEl.appendChild(el);
    return { cfg, el };
  });

  const moduleLabelEls = [];
  let stationView = null; // { id, savedPlaying }
  const stationFill = new THREE.PointLight(0xdfe9ff, 3.2, 0, 0);
  stationFill.visible = false;
  scene.add(stationFill);

  function makeModuleLabel(id) {
    let el = moduleLabelEls.find((x) => x.id === id)?.el;
    if (!el) {
      el = document.createElement("button");
      el.className = "label module-label";
      el.type = "button";
      el.dataset.id = id;
      labelsEl.appendChild(el);
      moduleLabelEls.push({ id, el });
    }
    return el;
  }

  function updateStationLabels() {
    for (const s of stationLabels) {
      const wp = stations.stationWorldPos(s.cfg.id);
      if (!wp) { s.el.style.display = "none"; continue; }
      const p = wp.clone().project(camera);
      const dist = camera.position.distanceTo(wp);
      if (p.z > 1 || dist > 60) { s.el.style.display = "none"; continue; }
      const x = (p.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      s.el.style.display = "";
      s.el.style.left = x + "px";
      s.el.style.top = (y - 16) + "px";
      s.el.style.opacity = String(clamp(1.1 - dist / 60, 0.35, 1));
    }

    // 模块标签：仅在「结构查看」时显示
    if (!stationView) {
      for (const m of moduleLabelEls) m.el.style.display = "none";
      return;
    }
    const list = stations.moduleWorldPositions(stationView.id);
    const seen = new Set();
    for (const item of list) {
      seen.add(item.id);
      const el = makeModuleLabel(item.id);
      const rec = stations.getInfo(stationView.id, item.id);
      if (!el.dataset.filled) {
        el.innerHTML = `${rec.zh}<em>${rec.en}</em>`;
        el.dataset.filled = "1";
      }
      const p = item.pos.clone().project(camera);
      if (p.z > 1) { el.style.display = "none"; continue; }
      const x = (p.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      el.style.display = "";
      el.style.left = x + "px";
      el.style.top = y + "px";
    }
    for (const m of moduleLabelEls) {
      if (!seen.has(m.id)) m.el.style.display = "none";
    }
  }

  /* ---------------- 银河标签 ---------------- */
  const galLabelSun = document.createElement("div");
  galLabelSun.className = "label selected galaxy";
  galLabelSun.innerHTML = `太阳系<em>SOLAR SYSTEM</em>`;
  const galLabelCore = document.createElement("div");
  galLabelCore.className = "label star galaxy";
  galLabelCore.innerHTML = `银心 · 人马座 A*<em>SGR A*</em>`;
  galLabelCore.style.pointerEvents = "auto";
  galLabelCore.style.cursor = "pointer";
  galLabelCore.addEventListener("click", (e) => {
    e.stopPropagation();
    showInfo(SGR_A);
  });
  [galLabelSun, galLabelCore].forEach((el) => {
    el.style.opacity = "0";
    el.style.display = "none";
    labelsEl.appendChild(el);
  });

  // 旋臂标注
  const galArmLabels = galaxy.armLabels.map((a) => {
    const el = document.createElement("div");
    el.className = "label star galaxy arm-label";
    el.innerHTML = `${a.zh}<em>${a.en}</em>`;
    el.style.opacity = "0";
    el.style.display = "none";
    labelsEl.appendChild(el);
    return { data: a, el };
  });

  function updateGalaxyLabels() {
    const w = window.innerWidth, h = window.innerHeight;
    if (view !== "galaxy") {
      galLabelSun.style.display = "none";
      galLabelCore.style.display = "none";
      for (const a of galArmLabels) a.el.style.display = "none";
      return;
    }
    const s = galaxy.sunScreen(galaxy.camera, w, h);
    const c = galaxy.coreScreen(galaxy.camera, w, h);
    placeLabel(galLabelSun, s, 22, s.visible ? 1 : 0);
    placeLabel(galLabelCore, c, 26, 0.95);
    for (const a of galArmLabels) {
      if (viewState.galArms === false) { a.el.style.display = "none"; continue; }
      const p = galaxy.projectPoint(a.data.pos, galaxy.camera, w, h);
      placeLabel(a.el, p, 0, p.visible ? 0.45 : 0);
    }
  }

  /* ---------------- 本星系群标签 ---------------- */
  /* 更大尺度的资料卡 */
  const COSMIC_INFO = {
    m87: {
      id: "m87", zh: "M87", en: "Virgo A · Messier 87", type: "galaxy",
      kicker: "巨椭圆星系 · GIANT ELLIPTICAL",
      color: "#ffd9a0", swatch: "#ffe9b8",
      desc: "室女座星系团中心的巨椭圆星系，直径约 12 万光年，质量相当于 2.4 万亿个太阳。它中心的超大质量黑洞（65 亿倍太阳质量）在 2019 年被事件视界望远镜拍下人类第一张黑洞照片，2021 年又公布了它的偏振光图像。",
      rows: [["类型", "E0 巨椭圆"], ["直径", "约 12 万光年"], ["距我们", "约 5,350 万光年"], ["中心黑洞", "65 亿倍太阳"], ["著名特征", "相对论喷流 5,000 光年"]],
      tags: ["巨椭圆星系", "黑洞照片", "相对论喷流", "室女座星系团"],
    },
    "virgo-t": {
      id: "virgo-cluster", zh: "室女座星系团", en: "Virgo Cluster", type: "cluster",
      kicker: "星系团 · GALAXY CLUSTER",
      color: "#bfd4ff", swatch: "#cdd9ff",
      desc: "离我们最近的富星系团，包含 1300 个以上星系，直径约 1500 万光年。它的引力是室女座超星系团的主导力量，银河系正以约 200 km/s 向它靠近。",
      rows: [["成员星系", "1300+"], ["距我们", "约 5,400 万光年"], ["直径", "约 1,500 万光年"], ["中心天体", "M87"], ["质量", "约 1.2 千万亿太阳"]],
      tags: ["富星系团", "室女座超星系团中心", "M87"],
    },
    localgroup: {
      id: "lg-virgo", zh: "本星系群", en: "Local Group", type: "cluster",
      kicker: "我们的家园 · OUR HOME",
      color: "#ffd9a0", swatch: "#ffe9b8",
      desc: "银河系与仙女座星系所在的星系群，直径约 1000 万光年，成员 50 个以上。它位于室女座超星系团的边缘，正以约 200 km/s 朝室女座星系团方向运动。",
      rows: [["成员", "54+"], ["直径", "约 1000 万光年"], ["距室女座", "约 5,400 万光年"], ["主导天体", "银河系 / 仙女座"]],
      tags: ["本星系群", "室女座超星系团边缘"],
    },
    "laniakea-t": {
      id: "laniakea", zh: "拉尼亚凯亚超星系团", en: "Laniakea Supercluster", type: "cluster",
      kicker: "超星系团 · SUPERCLUSTER",
      color: "#9fc0ff", swatch: "#bfd4ff",
      desc: "银河系所属的超星系团，2014 年由天文学家以星系运动速度场划分界定，直径约 5.2 亿光年，包含约 10 万个星系。名字来自夏威夷语，意为「无尽的天空」。",
      rows: [["直径", "约 5.2 亿光年"], ["成员星系", "约 10 万"], ["中心", "巨引源方向"], ["包含", "室女座、长蛇-半人马等"]],
      tags: ["超星系团", "巨引源", "本超星系团"],
    },
    ga: {
      id: "ga", zh: "巨引源", en: "Great Attractor", type: "cluster",
      kicker: "引力中心 · ATTRACTOR",
      color: "#ffb77a", swatch: "#ffd0a0",
      desc: "位于长蛇-半人马座方向、距我们约 1.5 亿至 2.5 亿光年的一个巨大引力异常，本星系群正以约 600 km/s 朝它运动。它被银河系的盘面遮挡（所谓「隐带」），直到射电观测才逐渐显露。",
      rows: [["方向", "长蛇-半人马座"], ["距离", "约 1.5–2.5 亿光年"], ["我们的速度", "约 600 km/s"], ["位置", "隐带之后"]],
      tags: ["巨引源", "引力异常", "隐带"],
    },
    hydra: {
      id: "hydra", zh: "长蛇-半人马超星系团", en: "Hydra–Centaurus", type: "cluster",
      kicker: "超星系团 · SUPERCLUSTER",
      color: "#bfd4ff", swatch: "#cdd9ff",
      desc: "拉尼亚凯亚内部质量最大的组成部分之一，距离约 1.5 亿光年，包含长蛇座星系团与半人马座星系团。它和矩尺座星系团一起构成了「巨引源」的主体。",
      rows: [["距离", "约 1.5 亿光年"], ["主要成员", "长蛇座 / 半人马座"], ["角色", "巨引源主体"]],
      tags: ["超星系团", "巨引源"],
    },
    norma: {
      id: "norma", zh: "矩尺座星系团", en: "Norma Cluster", type: "cluster",
      kicker: "星系团 · GALAXY CLUSTER",
      color: "#bfd4ff", swatch: "#cdd9ff",
      desc: "位于矩尺座方向的富星系团，距我们约 2.2 亿光年，是巨引源区域最密集的星系团之一。它同样被银河系盘面严重遮挡。",
      rows: [["距离", "约 2.2 亿光年"], ["位置", "矩尺座"], ["角色", "巨引源核心"]],
      tags: ["星系团", "隐带"],
    },
    virgo: {
      id: "virgo-node", zh: "室女座星系团", en: "Virgo Cluster", type: "cluster",
      kicker: "星系团 · GALAXY CLUSTER",
      color: "#bfd4ff", swatch: "#cdd9ff",
      desc: "拉尼亚凯亚中离我们最近的核心成员，距我们约 5400 万光年，1300 个以上星系。它主导着本星系群周围的引力场。",
      rows: [["距离", "5,400 万光年"], ["成员", "1300+"], ["中心", "M87"]],
      tags: ["室女座星系团", "室女座超星系团"],
    },
    lg: {
      id: "lg-laniakea", zh: "本星系群", en: "Local Group", type: "cluster",
      kicker: "我们在这里 · YOU ARE HERE",
      color: "#ffd9a0", swatch: "#ffe9b8",
      desc: "银河系与仙女座星系所在的星系群，位于拉尼亚凯亚超星系团的边缘。整个超星系团的星系都沿着纤维结构朝巨引源方向流动。",
      rows: [["成员", "54+"], ["位置", "拉尼亚凯亚边缘"], ["运动", "朝巨引源方向"]],
      tags: ["本星系群", "我们在这里"],
    },
  };

  const cosmicLabels = cosmic.labelsData.map((d) => {
    const el = document.createElement("div");
    el.className = "label cosmic-label";
    el.dataset.id = d.id;
    el.innerHTML = `${d.zh}<em>${d.en}</em>`;
    el.style.opacity = "0";
    el.style.display = "none";
    if (COSMIC_INFO[d.id]) {
      el.style.pointerEvents = "auto";
      el.style.cursor = "pointer";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        showInfo(COSMIC_INFO[d.id]);
      });
    }
    labelsEl.appendChild(el);
    return { data: d, el };
  });

  function updateCosmicLabels() {
    const w = window.innerWidth, h = window.innerHeight;
    if (view !== "cosmic") {
      for (const c of cosmicLabels) c.el.style.display = "none";
      return;
    }
    const cmbMode = cosmic.state.mode === "cmb";
    const level = cosmic.state.level || "local";
    // 视角很远时只显示主要成员，避免矮星系标签糊成一团
    const camDist = cosmic.camera.position.length();
    const showMinor = camDist < 34;

    // 先按重要程度排序，再做简单的矩形避让，避免标签叠在一起
    const priority = (d) => (d.big ? 0 : d.small ? 2 : 1);
    const active = [];
    for (const c of cosmicLabels) {
      if (cmbMode || (c.data.level || "local") !== level) { c.el.style.display = "none"; continue; }
      if (c.data.small && !showMinor) { c.el.style.display = "none"; continue; }
      c.el.classList.toggle("big-label", !!c.data.big);
      c.el.classList.toggle("small-label", !!c.data.small);
      const p = cosmic.project(c.data.pos, cosmic.camera, w, h);
      if (!p.visible) { c.el.style.display = "none"; continue; }
      c._p = p;
      active.push(c);
    }
    active.sort((a, b) => priority(a.data) - priority(b.data));

    const placed = [];
    const overlaps = (x, y, bw, bh) => {
      for (const r of placed) {
        if (Math.abs(x - r.x) < (bw + r.w) / 2 && Math.abs(y - r.y) < (bh + r.h) / 2) return true;
      }
      return false;
    };
    for (const c of active) {
      const p = c._p;
      const text = c.el.textContent || "";
      const bw = Math.min(360, Math.max(60, text.length * 7.2));
      const bh = c.data.big ? 24 : 18;
      if (overlaps(p.x, p.y, bw, bh)) { c.el.style.display = "none"; continue; }
      placed.push({ x: p.x, y: p.y, w: bw, h: bh });
      const alpha = c.data.big ? 0.95 : 0.8;
      placeLabel(c.el, p, c.data.offset || 0, alpha);
    }
  }

  function placeLabel(el, p, offset, opacity) {
    if (!p.visible || opacity <= 0.02) { el.style.display = "none"; return; }
    el.style.display = "";
    el.style.left = p.x + "px";
    el.style.top = p.y - offset + "px";
    el.style.opacity = String(opacity);
  }

  /* ---------------- 目录 ---------------- */
  function buildCatalog() {
    const body = $("#cat-body");
    const groups = [
      { title: "恒星 STAR", items: [{ data: SUN, color: SUN.swatch }] },
      { title: "行星 PLANETS", items: PLANETS.map((p) => ({ data: p, color: p.swatch })) },
      {
        title: "卫星 MOONS", items: [
          { data: { id: "moon", zh: "月球", en: "Moon" }, color: "#d5d5d5" },
          ...MOONS.map((m) => ({ data: m, color: m.swatch })),
        ],
      },
      {
        title: "矮行星 DWARFS", items: DWARFS.map((d) => ({ data: d, color: d.swatch })),
      },
      {
        title: "彗星 COMETS", items: COMETS.map((c) => ({ data: c, color: c.swatch })),
      },
      {
        title: "探测器 PROBES", items: PROBES.map((p) => ({ data: p, color: p.swatch })),
      },
    ];

    let count = 0;
    groups.forEach((g) => {
      const box = document.createElement("div");
      box.className = "cat-group";
      box.innerHTML = `<h4>${g.title}</h4>`;
      g.items.forEach(({ data, color }) => {
        const b = document.createElement("button");
        b.className = "cat-item";
        b.dataset.id = data.id;
        b.innerHTML = `<span class="swatch" style="color:${color}"></span><span class="zh">${data.zh}</span><span class="en">${data.en}</span>`;
        b.addEventListener("click", () => selectBody(data.id, true));
        box.appendChild(b);
        count++;
      });
      body.appendChild(box);
    });

    // 银河系
    const galaxyGroup = document.createElement("div");
    galaxyGroup.className = "cat-group";
    galaxyGroup.innerHTML = `<h4>星系 GALAXY</h4>`;
    const gb = document.createElement("button");
    gb.className = "cat-item";
    gb.dataset.id = "galaxy";
    gb.innerHTML = `<span class="swatch" style="color:#9fc4ff"></span><span class="zh">银河系</span><span class="en">Milky Way</span>`;
    gb.addEventListener("click", () => switchView("galaxy"));
    galaxyGroup.appendChild(gb);
    body.appendChild(galaxyGroup);
    count++;

    $("#cat-count").textContent = `${count} 个天体`;
  }

  function highlightCatalog(id) {
    $$(".cat-item").forEach((el) => el.classList.toggle("active", el.dataset.id === id));
  }

  /* ---------------- 信息卡 ---------------- */
  const infoCard = $("#infocard");
  let currentInfo = null;

  function showInfo(data) {
    if (!data) { infoCard.classList.add("hidden"); currentInfo = null; return; }
    currentInfo = data;
    infoCard.classList.remove("hidden");
    $("#info-kicker").textContent = data.kicker || TYPE_LABEL[data.type] || "天体";
    $("#info-name").textContent = data.zh;
    $("#info-en").textContent = data.en;
    $("#info-desc").textContent = data.desc || "";
    const grid = $("#info-grid");
    grid.innerHTML = "";
    (data.rows || []).forEach(([k, v]) => {
      const row = document.createElement("div");
      row.className = "info-row";
      row.innerHTML = `<span class="k">${k}</span><span class="v">${v}</span>`;
      grid.appendChild(row);
    });
    const tags = $("#info-tags");
    tags.innerHTML = "";
    (data.tags || []).forEach((t) => {
      const s = document.createElement("span");
      s.textContent = t;
      tags.appendChild(s);
    });

    // 站在表面会看到什么
    const surf = SURFACE[data.id];
    const surfWrap = $("#info-surface");
    if (surf) {
      const cells = [
        ["表面重力", surf.g],
        ["一个昼夜", surf.day],
        ["天空", surf.sky],
      ];
      $("#is-grid").innerHTML =
        cells
          .map(
            ([k, v]) =>
              `<div class="is-cell"><span class="k">${k}</span><span class="v">${v}</span></div>`
          )
          .join("") +
        (surf.sky ? `<div class="is-feel">${surf.feel}</div>` : "");
      surfWrap.classList.remove("hidden");
    } else {
      surfWrap.classList.add("hidden");
    }
    infoCard.style.animation = "none";
    void infoCard.offsetWidth;
    infoCard.style.animation = "";
  }

  function selectBody(id, fly = false) {
    if (view !== "solar") return;
    const isGalaxy = id === "galaxy";
    if (isGalaxy) { switchView("galaxy"); return; }

    // 彗星
    const cometInfo = comets.getInfo(id);
    if (cometInfo) {
      highlightCatalog(id);
      showInfo(cometInfo);
      if (fly) {
        const rec = comets.list.find((c) => c.cfg.id === id);
        if (rec) flyToComet(rec);
        viewState.tour = false;
        syncTourButton();
      }
      return;
    }

    // 探测器
    const probeInfo = probes.getInfo(id);
    if (probeInfo) {
      highlightCatalog(id);
      showInfo(probeInfo);
      if (fly) {
        const rec = probes.list.find((c) => c.cfg.id === id);
        if (rec) flyToProbe(rec);
        viewState.tour = false;
        syncTourButton();
      }
      return;
    }

    const rec = solar.bodies[id];
    const data = id === "sun" ? SUN : rec?.cfg;
    if (!data) return;
    highlightCatalog(id);
    showInfo(data);
    if (fly) {
      solar.focusOn(id, camera, controls);
      viewState.tour = false;
      syncTourButton();
    }
  }

  /* 飞向彗星 */
  function flyToComet(rec, dur = 1.5) {
    solar.state.focus = null;
    const fromPos = camera.position.clone();
    const fromT = controls.target.clone();
    const pos = rec.node.position.clone();
    const away = pos.clone().normalize();
    const side = new THREE.Vector3().crossVectors(away, new THREE.Vector3(0, 1, 0)).normalize();
    const toPos = pos.clone().addScaledVector(side, 9).addScaledVector(away, 2.5).add(new THREE.Vector3(0, 3.4, 0));
    const start = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / (dur * 1000));
      const e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(fromPos, toPos, e);
      controls.target.lerpVectors(fromT, pos, e);
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  /* 飞向探测器：停在它旁边，能看清太阳能板 */
  function flyToProbe(rec, dur = 1.5) {
    solar.state.focus = null;
    const fromPos = camera.position.clone();
    const fromT = controls.target.clone();
    const pos = rec.node.position.clone();
    const away = pos.clone().normalize();
    const side = new THREE.Vector3().crossVectors(away, new THREE.Vector3(0, 1, 0)).normalize();
    const toPos = pos.clone().addScaledVector(side, 12).addScaledVector(away, 2.5).add(new THREE.Vector3(0, 4.5, 0));
    const start = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / (dur * 1000));
      const e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(fromPos, toPos, e);
      controls.target.lerpVectors(fromT, pos, e);
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  /* ---------------- 空间站结构查看 ---------------- */
  function flyCameraTo(toPos, toTarget, dur = 1.4, minDist = null) {
    const fromPos = camera.position.clone();
    const fromT = controls.target.clone();
    if (minDist !== null) controls.minDistance = minDist;
    const start = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / (dur * 1000));
      const e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(fromPos, toPos, e);
      controls.target.lerpVectors(fromT, toTarget, e);
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  function setStationExploded(on) {
    if (!stationView) return;
    stations.setExploded(stationView.id, on);
    const btn = $("#btn-station-explode");
    if (btn) {
      btn.classList.toggle("active", on);
      btn.textContent = on ? "合拢结构" : "拆解结构";
    }
  }

  function showStationPanel(cfg) {
    $("#station-title").textContent = cfg.zh;
    $("#station-desc").textContent = cfg.desc;
    $("#station-facts").innerHTML = (cfg.rows || [])
      .slice(0, 4)
      .map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`)
      .join("");
    $("#station-panel").classList.remove("hidden");
  }

  function openStation(id) {
    const cfg = STATIONS.find((c) => c.id === id);
    if (!cfg) return;
    if (stationView) closeStation(false);
    stationView = { id, savedPlaying: solar.state.playing };
    solar.state.playing = false;
    solar.state.focus = null;
    stations.setFrozen(id, true);
    const wp = stations.stationWorldPos(id);
    if (wp) {
      const dir = wp.clone().normalize();
      const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      const rec = stations.list.find((r) => r.cfg.id === id);
      const R = rec?.worldRadius || 0.4;
      const toPos = wp.clone().addScaledVector(side, R * 2.4).addScaledVector(dir, R * 1.4).add(new THREE.Vector3(0, R * 0.9, 0));
      flyCameraTo(toPos, wp.clone(), 1.5, 0.04);
    }
    showStationPanel(cfg);
    bloom.setStrength(0.1);
    infoCard.classList.add("hidden");
    setStationExploded(true);
    highlightCatalog(id);
    toast(`已暂停时间，可拆解查看 ${cfg.zh}`);
  }

  function closeStation(restore = true) {
    if (!stationView) return;
    stations.setExploded(stationView.id, false);
    stations.setFrozen(stationView.id, false);
    if (restore) solar.state.playing = stationView.savedPlaying;
    stationView = null;
    $("#station-panel").classList.add("hidden");
    bloom.setStrength(0.5);
    controls.minDistance = 3.4;
    for (const m of moduleLabelEls) m.el.style.display = "none";
    highlightCatalog(null);
  }

  /* ---------------- 悬停 / 点击拾取 ---------------- */
  let hoverId = null;
  let pointerDown = null;
  let lastPointer = { x: 0, y: 0 };

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pointerDown = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    lastPointer = { x: e.clientX, y: e.clientY };
    if (pointerDown && Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > 6) {
      pointerDown.moved = true;
    }
    if (view === "solar" && !pointerDown) {
      // 悬停检测（节流）
      if (!hoverThrottle) {
        hoverThrottle = setTimeout(() => {
          hoverThrottle = 0;
          const d = solar.pick(
            (lastPointer.x / window.innerWidth) * 2 - 1,
            -(lastPointer.y / window.innerHeight) * 2 + 1,
            camera
          );
          hoverId = d ? d.id : null;
          canvas.classList.toggle("pointing", !!hoverId);
          canvas.style.cursor = hoverId ? "pointer" : "";
        }, 90);
      }
    }
  });
  let hoverThrottle = 0;
  window.addEventListener("pointerup", (e) => {
    canvas.classList.remove("dragging");
    if (!pointerDown) return;
    const dt = performance.now() - pointerDown.t;
    const moved = pointerDown.moved;
    pointerDown = null;
    if (moved || dt > 400) return;
    if (e.target !== canvas) return;
    if (view === "solar") {
      const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
      const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
      const d = solar.pick(ndcX, ndcY, camera);
      if (d) {
        selectBody(d.id, true);
        return;
      }
      // 空间站：点击进入结构查看
      const st = stations.pick(ndcX, ndcY, camera);
      if (st) {
        openStation(st.station);
        return;
      }
      // 点击空白：取消选中
      solar.focusOverview(camera, controls);
      showInfo(null);
      highlightCatalog(null);
      viewState.tour = false;
      syncTourButton();
    }
  });

  /* ---------------- 键盘 ---------------- */
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.key === "Escape" && demoOn) { exitDemo(); return; }
    if (e.key === "Escape" && journeyOn) {
      exitJourney();
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      setPlaying(!solar.state.playing);
    } else if (e.key === "Escape") {
      if (view === "galaxy") switchView("solar");
      else {
        solar.focusOverview(camera, controls);
        showInfo(null);
        highlightCatalog(null);
        viewState.tour = false;
        syncTourButton();
      }
    } else if (/^[0-9]$/.test(e.key)) {
      const map = { 0: "sun", 1: "mercury", 2: "venus", 3: "earth", 4: "mars", 5: "jupiter", 6: "saturn", 7: "uranus", 8: "neptune" };
      if (map[e.key]) { if (view === "galaxy") switchView("solar"); selectBody(map[e.key], true); }
    } else if (e.key === "g" || e.key === "G") {
      switchView(view === "solar" ? "galaxy" : "solar");
    } else if (e.key === "f" || e.key === "F") {
      $("#fps").classList.toggle("hidden");
    } else if (e.key === "?" || e.key === "h" || e.key === "H") {
      $("#help-panel").classList.toggle("hidden");
    }
  });

  /* ---------------- 控件绑定 ---------------- */
  function bindUI() {
    // 视图切换
    $$("#view-tabs button").forEach((b) => {
      b.addEventListener("click", () => switchView(b.dataset.view));
    });

    // 时间
    $("#btn-play").addEventListener("click", () => setPlaying(!solar.state.playing));
    $$("#speed-group button").forEach((b) => {
      b.addEventListener("click", () => {
        $$("#speed-group button").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        solar.setSpeed(parseFloat(b.dataset.speed));
        toast(`时间流速 ${b.textContent}`);
      });
    });

    // 选项
    /* ---------------- 天体目录收起 ---------------- */
    const catalogEl = $("#catalog");
    const catCollapse = $("#cat-collapse");
    const CAT_KEY = "cosmos.catalog.collapsed";
    const applyCatCollapsed = (v) => {
      catalogEl.classList.toggle("collapsed", v);
      catCollapse.textContent = v ? "＋" : "−";
      catCollapse.setAttribute("aria-expanded", v ? "false" : "true");
      catCollapse.setAttribute("aria-label", v ? "展开天体目录" : "收起天体目录");
    };
    catCollapse.addEventListener("click", () => {
      const next = !catalogEl.classList.contains("collapsed");
      applyCatCollapsed(next);
      try { localStorage.setItem(CAT_KEY, next ? "1" : "0"); } catch {}
    });
    try {
      if (localStorage.getItem(CAT_KEY) === "1") applyCatCollapsed(true);
    } catch {}

    /* ---------------- 全屏 ---------------- */
    const fsBtn = $("#btn-fullscreen");
    const fsOn = $("#ico-fs-on");
    const fsOff = $("#ico-fs-off");
    const fsSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const updateFsIcon = () => {
      const on = isFs();
      fsBtn?.classList.toggle("active", on);
      fsOn?.classList.toggle("hidden", on);
      fsOff?.classList.toggle("hidden", !on);
      if (fsBtn) fsBtn.title = on ? "退出全屏" : "全屏显示";
    };
    if (!fsSupported) {
      fsBtn?.classList.add("hidden");
    } else {
      fsBtn.addEventListener("click", async () => {
        try {
          if (isFs()) {
            await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
          } else {
            const el = document.documentElement;
            await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
          }
        } catch {
          toast("浏览器拒绝了全屏请求，可以按 F11 手动全屏");
        }
      });
      document.addEventListener("fullscreenchange", updateFsIcon);
      document.addEventListener("webkitfullscreenchange", updateFsIcon);
      updateFsIcon();
    }

    /* ---------------- 时间机器 ---------------- */
    const timeRange = $("#time-range");
    const timeDate = $("#time-date");
    const timeMode = $("#time-mode");
    const T_MIN = Math.ceil(solar.msToDays(Date.UTC(1900, 0, 1)));
    const T_MAX = Math.floor(solar.msToDays(Date.UTC(2100, 0, 1)));
    timeRange.min = String(T_MIN);
    timeRange.max = String(T_MAX);
    let scrubbing = false;

    const pad2 = (n) => String(n).padStart(2, "0");
    const localIso = (ms) => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    };

    function syncTimeUI() {
      const days = solar.state.days;
      if (!scrubbing) timeRange.value = String(Math.round(days));
      if (document.activeElement !== timeDate) timeDate.value = localIso(solar.daysToMs(days));
      const live = solar.state.realTime;
      timeMode.textContent = live ? "实时" : "手动";
      timeMode.classList.toggle("live", live);
    }

    timeRange.addEventListener("input", () => {
      scrubbing = true;
      solar.setDays(Number(timeRange.value));
      syncTimeUI();
    });
    timeRange.addEventListener("change", () => {
      scrubbing = false;
      if (solar.state.days > solar.msToDays(Date.now()) - 0.01) {
        solar.setRealTime(true);
      }
      syncTimeUI();
    });
    timeDate.addEventListener("change", () => {
      if (!timeDate.value) return;
      const t = new Date(`${timeDate.value}T00:00:00`).getTime();
      solar.setDays(solar.msToDays(t));
      syncTimeUI();
      toast("时间已设为 " + timeDate.value);
    });
    $("#time-now").addEventListener("click", () => {
      solar.setRealTime(true);
      syncTimeUI();
      toast("已回到当前时刻");
    });
    syncTimeUI();
    window.__syncTimeUI = syncTimeUI;

    $("#opt-cons").addEventListener("change", (e) => {
      constellations.setVisible(e.target.checked);
      constellations.setLinesVisible(e.target.checked);
      toast(e.target.checked ? "星座连线：开" : "星座连线：关");
    });
    $("#opt-orbit").addEventListener("change", (e) => {
      solar.setOrbitsVisible(e.target.checked);
      solar.beltGroup.visible = e.target.checked;
    });
    $("#opt-label").addEventListener("change", (e) => solar.setLabelsVisible(e.target.checked));
    $("#opt-bloom").addEventListener("change", (e) => {
      userBloom = e.target.checked;
      bloom.setEnabled(bloomWanted && userBloom);
      toast(userBloom ? "光晕：已开启" : "光晕：已关闭");
    });
    $("#opt-aster").addEventListener("change", (e) => {
      asterisms.setVisible(e.target.checked);
      toast(e.target.checked ? "中国星官：三垣二十八宿（暖金色连线）" : "中国星官：已关闭");
    });
    $("#opt-mw").addEventListener("change", (e) => {
      sky.setMilkyWayVisible(e.target.checked);
    });
    $("#opt-real").addEventListener("change", (e) => {
      solar.state.realLight = e.target.checked;
      toast(e.target.checked ? "真实光照：亮度随距离平方衰减" : "增强光照：远日行星同样可见");
    });

    /* 真实距离比例 */
    $("#opt-scale").addEventListener("change", (e) => {
      const mode = solar.setScaleMode(e.target.checked ? "real" : "compressed");
      solar.focusOverview(camera, controls);
      toast(
        mode === "real"
          ? "真实距离比例：行星按真实 AU 展开，尺寸仍放大约 1000 倍"
          : "压缩比例：便于同屏观察整个太阳系"
      );
    });

    /* ---------------- 尺度对比面板 ---------------- */
    const SCALE_SIZES = [
      { zh: "太阳", d: 1392700, sun: true },
      { zh: "木星", d: 139820 }, { zh: "土星", d: 116460 },
      { zh: "天王星", d: 50724 }, { zh: "海王星", d: 49244 },
      { zh: "地球", d: 12742 }, { zh: "金星", d: 12104 },
      { zh: "火星", d: 6779 }, { zh: "水星", d: 4879 },
      { zh: "月球", d: 3474 },
    ];
    let scaleBuilt = false;
    function buildScalePanel() {
      if (scaleBuilt) return;
      scaleBuilt = true;
      const K = 110 / 139820; // 木星 = 110px 时的像素/公里
      const wrap = $("#sp-sizes");
      wrap.innerHTML = "";
      const sunRow = document.createElement("div");
      sunRow.className = "sp-row";
      const sunPx = Math.round((1392700 * K) / 6);
      const sun = document.createElement("div");
      sun.className = "sp-body";
      sun.innerHTML = `<div class="sp-circle" style="width:${sunPx}px;height:${sunPx}px;background:radial-gradient(circle at 42% 38%, #fff6dd, #ffcf7a 40%, #ff9d3c 70%, #b8561a)"></div>
        <span>太阳<em>直径 1,392,700 km · 缩小 6×</em></span>`;
      sunRow.appendChild(sun);

      const planetRow = document.createElement("div");
      planetRow.className = "sp-row";
      for (const b of SCALE_SIZES) {
        if (b.sun) continue;
        const px = Math.max(4, Math.round(b.d * K));
        const el = document.createElement("div");
        el.className = "sp-body";
        el.innerHTML = `<div class="sp-circle" style="width:${px}px;height:${px}px"></div>
          <span>${b.zh}<em>直径 ${b.d.toLocaleString("en-US")} km</em></span>`;
        planetRow.appendChild(el);
      }
      wrap.appendChild(sunRow);
      wrap.appendChild(planetRow);

      const buildTrack = (el, maxAu, bodies, labelSet = null) => {
        const showLabel = (zh) => !labelSet || labelSet.includes(zh);
        el.innerHTML = "";
        for (const p of bodies) {
          const dot = document.createElement("div");
          dot.className = "sp-dot" + (["地球", "木星", "海王星"].includes(p.zh) ? " major" : "") + (showLabel(p.zh) ? "" : " nolabel");
          dot.style.left = (p.dist / maxAu) * 100 + "%";
          dot.dataset.name = p.zh;
          dot.title = `${p.zh} · ${p.dist} AU`;
          el.appendChild(dot);
        }
      };
      const inner = PLANETS.filter((p) => p.dist <= 2.0);
      buildTrack($("#sp-inner"), 2.0, inner);
      buildTrack($("#sp-outer"), 31, PLANETS, ["地球", "木星", "土星", "天王星", "海王星"]);
    }

    $("#btn-evo").addEventListener("click", () => {
      if (view !== "solar") { toast("请先回到太阳系视图"); return; }
      solar.state.focus = null;
      flyCameraTo(new THREE.Vector3(0, 24, 56), new THREE.Vector3(0, 0, 0), 1.2, 2.0);
      evolution.open();
    });
    $("#evo-close").addEventListener("click", () => evolution.close());

    /* 面板折叠 */
    document.querySelectorAll(".panel-collapse").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const panel = document.getElementById(btn.dataset.target);
        if (!panel) return;
        const collapsed = panel.classList.toggle("collapsed");
        btn.textContent = collapsed ? "＋" : "－";
        btn.title = collapsed ? "展开面板" : "折叠面板";
      });
    });

    /* 手势提示 */
    const gHint = document.getElementById("gesture-hint");
    document.getElementById("gesture-hint-close")?.addEventListener("click", () => {
      gHint?.classList.add("hidden");
    });
    // 手机屏幕小：展示 10 秒后自动淡出，避免一直挡视线
    if (window.matchMedia("(max-width: 620px)").matches) {
      setTimeout(() => gHint?.classList.add("hidden"), 10000);
    }

    /* 天文演示 */
    const moreBtn = document.getElementById("btn-more");
    if (moreBtn) {
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const extra = document.getElementById("extra-actions");
        const open = extra.classList.toggle("open");
        moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
      document.addEventListener("click", (e) => {
        const extra = document.getElementById("extra-actions");
        if (!extra || !extra.classList.contains("open")) return;
        if (e.target.closest("#extra-actions") || e.target.closest("#btn-more")) return;
        extra.classList.remove("open");
        moreBtn.setAttribute("aria-expanded", "false");
      });
      document.querySelectorAll("#extra-actions button").forEach((b) =>
        b.addEventListener("click", () => {
          document.getElementById("extra-actions")?.classList.remove("open");
          moreBtn.setAttribute("aria-expanded", "false");
        })
      );
    }
    $("#btn-demo").addEventListener("click", () => enterDemo());
    document.getElementById("dh-close").addEventListener("click", () => exitDemo());
    const seasonButtons = () => document.querySelectorAll("#dh-presets button");
    const eclipseButtons = () => document.querySelectorAll("#dh-presets button");
    document.querySelectorAll(".dh-modes button").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll(".dh-modes button").forEach((x) => x.classList.toggle("active", x === b));
        demo.setMode(b.dataset.mode);
        const range = document.getElementById("dh-range");
        range.value = String(demo.state.mode === "eclipse" ? demo.state.moonPhase : demo.state.earthAngle);
        // 预设按钮切换成对应模式
        const presets = document.getElementById("dh-presets");
        if (b.dataset.mode === "seasons") {
          presets.innerHTML =
            '<button data-season="0">冬至</button><button data-season="1.5708">春分</button>' +
            '<button data-season="3.1416" class="active">夏至</button><button data-season="4.7124">秋分</button>';
        } else {
          presets.innerHTML =
            '<button data-phase="0" class="active">新月</button><button data-phase="1.5708">上弦</button>' +
            '<button data-phase="3.1416">满月</button><button data-phase="4.7124">下弦</button>';
        }
        bindPresets();
        syncDemoHUD();
      });
    });
    function bindPresets() {
      document.querySelectorAll("#dh-presets button").forEach((btn) => {
        btn.onclick = () => {
          document.querySelectorAll("#dh-presets button").forEach((x) => x.classList.toggle("active", x === btn));
          const range = document.getElementById("dh-range");
          if (btn.dataset.season !== undefined) {
            demo.state.earthAngle = parseFloat(btn.dataset.season);
            range.value = String(demo.state.earthAngle);
          } else {
            demo.state.moonPhase = parseFloat(btn.dataset.phase);
            range.value = String(demo.state.moonPhase);
          }
          demo.frame();
          syncDemoHUD();
        };
      });
    }
    bindPresets();
    document.getElementById("dh-range").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (demo.state.mode === "eclipse") demo.state.moonPhase = v;
      else demo.state.earthAngle = v;
      demo.frame();
      syncDemoHUD();
    });
    document.getElementById("dh-range2").addEventListener("input", (e) => {
      demo.state.nodeAngle = parseFloat(e.target.value);
      demo.frame();
      syncDemoHUD();
    });

    /* 十的幂 · 尺度之旅 */
    $("#btn-journey").addEventListener("click", () => enterJourney());
    document.getElementById("jh-close").addEventListener("click", () => exitJourney());
    document.getElementById("jh-range").addEventListener("input", (e) => {
      journey.state.L = parseFloat(e.target.value);
      journey.state.playing = false;
      syncJourneyHUD();
    });
    document.getElementById("jh-play").addEventListener("click", () => {
      journey.state.playing = !journey.state.playing;
      syncJourneyHUD();
    });
    document.getElementById("jh-restart").addEventListener("click", () => {
      journey.state.L = journey.RUNGS[0].exp;
      journey.state.playing = true;
      syncJourneyHUD();
    });
    window.addEventListener(
      "wheel",
      (e) => {
        if (!journeyOn) return;
        e.preventDefault();
        const last = journey.RUNGS[journey.RUNGS.length - 1].exp;
        journey.state.L = clamp(journey.state.L + e.deltaY * 0.006, journey.RUNGS[0].exp - 0.4, last);
        journey.state.playing = false;
        syncJourneyHUD();
      },
      { passive: false }
    );
    $("#btn-scale").addEventListener("click", () => {
      buildScalePanel();
      $("#scale-panel").classList.remove("hidden");
    });
    $("#sp-close").addEventListener("click", () => $("#scale-panel").classList.add("hidden"));

    // 信息卡按钮
    $("#info-close").addEventListener("click", () => {
      infoCard.classList.add("hidden");
    });
    $("#btn-focus").addEventListener("click", () => {
      if (!currentInfo || view !== "solar") return;
      if (currentInfo.type === "constellation") {
        const dir = raDecToWorld(currentInfo.center[0], currentInfo.center[1], 1);
        lookAtDirection(dir);
        return;
      }
      if (currentInfo.type === "comet") {
        const rec = comets.list.find((c) => c.cfg.id === currentInfo.id);
        if (rec) flyToComet(rec);
        return;
      }
      if (currentInfo.type === "probe") {
        const rec = probes.list.find((c) => c.cfg.id === currentInfo.id);
        if (rec) flyToProbe(rec);
        return;
      }
      solar.focusOn(currentInfo.id, camera, controls);
    });
    $("#btn-return").addEventListener("click", () => {
      if (view === "galaxy") switchView("solar");
      else {
        solar.focusOverview(camera, controls);
        highlightCatalog(null);
        viewState.tour = false;
        syncTourButton();
      }
    });

    // 帮助
    $("#btn-help").addEventListener("click", () => {
      const panel = $("#help-panel");
      panel.classList.toggle("hidden");
      if (!panel.classList.contains("hidden")) refreshHelpPerf();
    });

    // 画质（自动 / 流畅 / 均衡 / 精细）
    const QMODES = ["auto", "ultra", "low", "medium", "high"];
    const QNAME = { auto: "自动", ultra: "极简", low: "流畅", medium: "均衡", high: "精细" };
    const qualityLabel = $("#quality-label");
    const syncQuality = () => {
      const st = quality.getState();
      const key = st.mode === "auto" ? "auto" : st.current;
      qualityLabel.textContent = `画质 ${QNAME[key]}`;
    };
    $("#btn-quality").addEventListener("click", () => {
      const st = quality.getState();
      const cur = st.mode === "auto" ? "auto" : st.current;
      const next = QMODES[(QMODES.indexOf(cur) + 1) % QMODES.length];
      quality.setMode(next);
      syncQuality();
      toast(next === "auto" ? "画质：自动（按帧率自动升降档）" : `画质：${QNAME[next]}`);
    });
    quality.onChange(syncQuality);
    syncQuality();

    // 巡游
    $("#btn-tour").addEventListener("click", () => {
      if (view !== "solar") switchView("solar");
      viewState.tour = !viewState.tour;
      syncTourButton();
      if (viewState.tour) {
        viewState.tourIdx = 0;
        viewState.tourTimer = 0;
        solar.focusOn(TOUR_LIST[0], camera, controls);
        highlightCatalog(TOUR_LIST[0]);
        selectBody(TOUR_LIST[0], false);
        toast("自动巡游：每 5 秒前往下一个天体");
      } else {
        toast("巡游已停止");
      }
    });

    // 银河面板
    $("#btn-back-solar").addEventListener("click", () => switchView("solar"));

    /* 本星系群 / CMB 面板 */
    document.querySelectorAll("#cosmic-levels button").forEach((b) => {
      b.addEventListener("click", () => {
        cosmic.setLevel(b.dataset.level);
        applyCosmicLevel(b.dataset.level);
        toast(b.textContent + "：已切换到该尺度");
      });
    });

    $("#btn-cosmic-back").addEventListener("click", () => switchView("galaxy"));

    /* 系外行星面板 */
    const applyExoPanel = (sys) => {
      $("#exo-title").textContent = sys.zh;
      $("#exo-desc").textContent = sys.desc;
      const facts = [
        [sys.distance, "光年"],
        [sys.planets.length, "颗行星"],
        [sys.star.tempK + " K", "恒星温度"],
        [sys.planets[0]?.period ?? "—", "最短周期 / 日"],
      ];
      const dirLine = document.getElementById("exo-dir");
      if (dirLine) {
        dirLine.textContent = sys.dir
          ? `在天空中的位置：${sys.dir} · 距太阳 ${sys.distance} ${sys.distanceUnit}`
          : `距太阳 ${sys.distance} ${sys.distanceUnit}`;
      }
      $("#exo-facts").innerHTML = facts
        .map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`)
        .join("");
      $$("#exo-systems button").forEach((b) =>
        b.classList.toggle("active", b.dataset.system === sys.id)
      );
    };
    applyExoPanel(EXO_SYSTEMS[0]);
    $$("#exo-systems button").forEach((b) => {
      b.addEventListener("click", () => {
        const sys = EXO_SYSTEMS.find((s) => s.id === b.dataset.system);
        if (!sys) return;
        exo.setSystem(sys.id);
        applyExoPanel(sys);
        exoControls.target.set(0, 0, 0);
        exo.camera.position.set(0, 16, 42);
        exoControls.update();
        toast(`切换到 ${sys.zh}`);
      });
    });
    $("#btn-exo-back").addEventListener("click", () => switchView("cosmic"));

    /* 空间站面板 */
    $("#btn-station-explode").addEventListener("click", () => {
      if (!stationView) return;
      const rec = stations.list.find((r) => r.cfg.id === stationView.id);
      const next = !(rec?.exploded);
      stations.setExploded(stationView.id, next);
      const btn = $("#btn-station-explode");
      btn.classList.toggle("active", next);
      btn.textContent = next ? "合拢结构" : "拆解结构";
    });
    $("#btn-station-back").addEventListener("click", () => {
      closeStation();
      solar.focusOverview(camera, controls);
    });

    // 点击星座标签 → 资料卡
    $("#constellation-labels")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".constellation-label");
      if (!btn || view !== "solar") return;
      const info = constellations.getInfo(btn.dataset.id);
      if (!info) return;
      showInfo(info);
      highlightCatalog(null);
      document.querySelectorAll(".constellation-label").forEach((el) => {
        el.classList.toggle("active", el === btn);
      });
    });

    // 点击银心标签 → 黑洞资料卡（在标签创建处绑定）

    // 点击彗星 / 探测器标签 → 资料卡
    labelsEl.addEventListener("click", (e) => {
      if (view !== "solar") return;
      const cometBtn = e.target.closest(".comet-label");
      if (cometBtn) {
        e.stopPropagation();
        const info = comets.getInfo(cometBtn.dataset.id);
        if (!info) return;
        showInfo(info);
        highlightCatalog(cometBtn.dataset.id);
        return;
      }
      const probeBtn = e.target.closest(".probe-label");
      if (probeBtn) {
        e.stopPropagation();
        const info = probes.getInfo(probeBtn.dataset.id);
        if (!info) return;
        showInfo(info);
        highlightCatalog(probeBtn.dataset.id);
        return;
      }
    });

    // 系外行星标签（在所有视图下都可点击）
    labelsEl.addEventListener("click", (e) => {
      const exoBtn = e.target.closest(".exo-label");
      if (!exoBtn) return;
      e.stopPropagation();
      const info = exo.getInfo(exoBtn.dataset.id);
      if (info) showInfo(info);
    });

    // 空间站标签 → 进入结构查看
    labelsEl.addEventListener("click", (e) => {
      const stBtn = e.target.closest(".station-label");
      if (stBtn) {
        e.stopPropagation();
        openStation(stBtn.dataset.id || "iss");
        return;
      }
      const modBtn = e.target.closest(".module-label");
      if (modBtn && stationView) {
        e.stopPropagation();
        const info = stations.getInfo(stationView.id, modBtn.dataset.id);
        if (info) showInfo(info);
      }
    });

    // 点击目录里的「太阳系邻居」标签时更新银河信息卡
    document.addEventListener("click", (e) => {
      if (e.target.closest("#btn-gal-sun")) {
        const p = galaxy.sunPos.clone();
        galControls.target.copy(p);
        flyGalaxyCamera(p.clone().add(new THREE.Vector3(70, 55, 70)), 1.5);
      }
      if (e.target.closest("#btn-gal-back")) {
        galControls.target.set(0, -62, 0);
        flyGalaxyCamera(new THREE.Vector3(78, 320, 442), 1.6);
      }
      if (e.target.closest("#btn-gal-grid")) {
        const on = !galaxy.state.grid;
        galaxy.setGridVisible(on);
        e.target.closest("#btn-gal-grid").classList.toggle("active", on);
        toast(on ? "银道坐标网格：开" : "银道坐标网格：关");
      }
      if (e.target.closest("#btn-gal-arms")) {
        viewState.galArms = !(viewState.galArms !== false);
        e.target.closest("#btn-gal-arms").classList.toggle("active", viewState.galArms);
      }
      if (e.target.closest("#btn-gal-spin")) {
        galaxy.state.autoRotate = !galaxy.state.autoRotate;
        e.target.closest("#btn-gal-spin").classList.toggle("active", galaxy.state.autoRotate);
        toast(galaxy.state.autoRotate ? "星系自转：开" : "星系自转：关");
      }
    });
  }

  const TOUR_LIST = ["sun", "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];
  const GAL_SUN_X = 260, GAL_SUN_Z = 0;

  function syncTourButton() {
    const b = $("#btn-tour");
    b.classList.toggle("on", viewState.tour);
    b.querySelector("span").textContent = viewState.tour ? "巡游中" : "巡游";
  }

  function setPlaying(p) {
    if (!p && solar.state.realTime) solar.setRealTime(false);
    solar.setPlaying(p);
    $("#ico-pause").classList.toggle("hidden", !p);
    $("#ico-play").classList.toggle("hidden", p);
  }

  /* ---------------- 视图切换 / 跃迁 ---------------- */
  const warp = document.createElement("div");
  warp.id = "warp";
  warp.innerHTML = `<div class="warp-streaks"></div><div class="warp-core"></div><div class="warp-text">跃迁中<em>HYPERSPACE TRANSIT</em></div>`;
  document.body.appendChild(warp);

  /* ---------------- 十的幂 · 尺度之旅 ---------------- */
  function syncJourneyHUD() {
    const L = journey.state.L;
    const list = journey.RUNGS;
    let idx = 0;
    for (let i = 0; i < list.length; i++) if (L >= list[i].exp - 0.45) idx = i;
    const r = list[idx];
    document.getElementById("jh-pow").textContent = L.toFixed(1);
    document.getElementById("jh-zh").textContent = r.zh;
    document.getElementById("jh-en").textContent = r.en;
    document.getElementById("jh-note").textContent = r.note;
    const range = document.getElementById("jh-range");
    if (document.activeElement !== range) range.value = String(L);
    const span = list[list.length - 1].exp - list[0].exp;
    document.getElementById("jh-fill").style.width =
      clamp(((L - list[0].exp) / span) * 100, 0, 100).toFixed(1) + "%";
    document.getElementById("jh-play").textContent = journey.state.playing ? "暂停" : "播放";
  }

  function enterJourney() {
    if (journeyOn) return;
    ensureJourney();
    journeyOn = true;
    journey.state.L = journey.RUNGS[0].exp;
    journey.state.playing = true;
    controls.enabled = false;
    galControls.enabled = false;
    cosmicControls.enabled = false;
    exoControls.enabled = false;
    labelsEl.style.display = "none";
    document.getElementById("journey-hud").classList.remove("hidden");
    $("#catalog").style.opacity = "0.2";
    $("#catalog").style.pointerEvents = "none";
    infoCard.classList.add("hidden");
    document.body.classList.add("journey-active");
    syncJourneyHUD();
  }

  function exitJourney() {
    if (!journeyOn) return;
    journeyOn = false;
    document.getElementById("journey-hud").classList.add("hidden");
    document.body.classList.remove("journey-active");
    labelsEl.style.display = "";
    $("#catalog").style.opacity = view === "solar" ? "" : "0.35";
    $("#catalog").style.pointerEvents = view === "solar" ? "" : "none";
    controls.enabled = view === "solar";
    galControls.enabled = view === "galaxy";
    cosmicControls.enabled = view === "cosmic";
    exoControls.enabled = view === "exo";
  }

  /* ---------------- 天文演示 ---------------- */
  function demoPhaseName() {
    const p = ((demo.state.moonPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const q = p / Math.PI;
    if (q < 0.12 || q > 1.88) return "新月";
    if (q < 0.38) return "娥眉月";
    if (q < 0.62) return "上弦";
    if (q < 0.88) return "盈凸月";
    if (q < 1.12) return "满月";
    if (q < 1.38) return "亏凸月";
    if (q < 1.62) return "下弦";
    return "残月";
  }

  function renderEclipseForecast() {
    const box = document.getElementById("dh-eclipses");
    if (!box) return;
    const { solar, lunar } = nextEclipses(Date.now());
    const solarTime = solar ? formatEclipseTime(solar.ms) : "近期无";
    const solarType = solar ? solar.type : "";
    const lunarTime = lunar ? formatEclipseTime(lunar.ms) : "近期无";
    const lunarType = lunar ? lunar.type : "";
    box.innerHTML =
      '<div>下一次日食 · <b>' + solarTime + "</b>" +
      (solarType ? " <span>" + solarType + "</span>" : "") + "</div>" +
      '<div style="margin-top:6px">下一次月食 · <b>' + lunarTime + "</b>" +
      (lunarType ? " <span>" + lunarType + "</span>" : "") + "</div>" +
      '<div style="margin-top:6px;opacity:.6">按朔望与月球黄纬推算，日期为本地时间</div>';
  }

  function syncDemoHUD() {
    const isEclipse = demo.state.mode === "eclipse";
    const label = document.getElementById("dh-label");
    const value = document.getElementById("dh-value");
    const note = document.getElementById("dh-note");
    const row2 = document.getElementById("dh-row2");
    const range2 = document.getElementById("dh-range2");
    if (!label) return;

    if (!isEclipse) {
      label.textContent = "地球公转位置";
      value.textContent = demo.seasonName();
      const dec = (demo.declination() * 180) / Math.PI;
      const dayN = demo.dayLength(40);
      const dayS = demo.dayLength(-40);
      note.textContent =
        `太阳直射点 ${dec >= 0 ? "北纬" : "南纬"} ${Math.abs(dec).toFixed(1)}° · ` +
        `北纬 40° 昼长 ${dayN.toFixed(1)} 小时 · 南纬 40° 昼长 ${dayS.toFixed(1)} 小时`;
      row2.style.display = "none";
      range2.style.display = "none";
    } else {
      const info = demo.eclipseInfo();
      label.textContent = "月相";
      value.textContent = demoPhaseName();
      const latDeg = info.lat;
      let status;
      if (info.solar) status = "发生日食";
      else if (info.lunar) status = "发生月食";
      else status = "无食";
      note.textContent =
        `${status} · 月球黄纬 ${latDeg.toFixed(2)}° · ` +
        `只有月球靠近黄道面时（黄纬 ≈ 0°）才会发生食`;
      row2.style.display = "";
      range2.style.display = "";
      document.getElementById("dh-value2").textContent =
        `${((demo.state.nodeAngle * 180) / Math.PI).toFixed(0)}°`;
    }
  }

  function enterDemo() {
    if (demoOn) return;
    ensureDemo();
    demoOn = true;
    demo.controls.enabled = true;
    labelsEl.style.display = "none";
    document.body.classList.add("demo-active");
    document.getElementById("demo-hud").classList.remove("hidden");
    $("#catalog").style.opacity = "0.2";
    $("#catalog").style.pointerEvents = "none";
    infoCard.classList.add("hidden");
    demo.setMode(demo.state.mode);
    renderEclipseForecast();
    syncDemoHUD();
  }

  function exitDemo() {
    if (!demoOn) return;
    demoOn = false;
    if (demo) demo.controls.enabled = false;
    labelsEl.style.display = "";
    document.body.classList.remove("demo-active");
    document.getElementById("demo-hud").classList.add("hidden");
    $("#catalog").style.opacity = view === "solar" ? "" : "0.35";
    $("#catalog").style.pointerEvents = view === "solar" ? "" : "none";
  }

  function updateScaleChip(viewName) {
    const chip = document.getElementById("scale-chip");
    const txt = document.getElementById("scale-chip-text");
    if (!chip || !txt) return;
    const map = {
      solar: "太阳系 · 约 90 亿公里",
      galaxy: "银河系 · 约 10 万光年",
      cosmic: "本星系群 · 约 1000 万光年",
      exo: "系外行星系统 · 约 1 个天文单位",
    };
    if (!map[viewName]) { chip.classList.add("hidden"); return; }
    txt.textContent = map[viewName];
    chip.classList.remove("hidden");
  }

const COSMIC_GROUP = {
  kicker: "本星系群 · THE LOCAL GROUP",
  title: "我们的邻居",
  desc: "银河系与仙女座星系（M31）是这片空间里最大的两个成员，相距 250 万光年，正以约 110 km/s 相互接近，约 45 亿年后将合并成一个大星系。本星系群还包括三角座星系和数十个矮星系，直径约 1000 万光年。",
  facts: [["250 万", "到 M31 / 光年"], ["1000 万", "本星系群直径 / 光年"], ["54+", "成员星系"], ["45 亿", "年后合并 / 年"]],
};
const COSMIC_CMB = {
  kicker: "宇宙微波背景 · CMB",
  title: "第一缕光",
  desc: "宇宙诞生约 38 万年后，温度降到 3000 K 左右，光子第一次可以自由穿行——这就是我们今天看到的宇宙微波背景。它如今冷却到 2.725 K，图中红蓝斑块代表约十万分之一的温度涨落，正是后来所有星系与星系团的种子。",
  facts: [["2.725", "当前温度 / K"], ["38 万年", "光子退耦时刻"], ["138 亿", "光行时间 / 年"], ["1/10⁵", "温度涨落幅度"]],
};
const applyCosmicPanel = (data, mode) => {
  $("#cosmic-kicker").textContent = data.kicker;
  $("#cosmic-title").textContent = data.title;
  $("#cosmic-desc").textContent = data.desc;
  $("#cosmic-facts").innerHTML = data.facts
    .map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`)
    .join("");
  $("#btn-cosmic-cmb").classList.toggle("hidden", mode === "cmb");
  $("#btn-cosmic-group").classList.toggle("hidden", mode !== "cmb");
};
$("#btn-cosmic-cmb").addEventListener("click", () => {
  cosmic.setMode("cmb");
  applyCosmicPanel(COSMIC_CMB, "cmb");
  cosmicControls.target.set(12, 4, 10);
  cosmicControls.update();
  toast("宇宙微波背景：38 万年后释放的第一缕光");
});
$("#btn-cosmic-group").addEventListener("click", () => {
  cosmic.setMode("group");
  applyCosmicPanel(COSMIC_GROUP, "group");
  cosmic.camera.position.set(12, 26, 44);
  cosmicControls.target.set(12, 4, 10);
  cosmicControls.update();
});
const COSMIC_VIRGO = {
  kicker: "室女座星系团 · VIRGO CLUSTER",
  title: "最近的星系团",
  desc: "室女座星系团是离我们最近的富星系团，距地球约 5400 万光年，包含 1300 个以上星系。它是室女座超星系团的中心，我们的银河系正被它的引力缓慢牵引。中央的 M87 是一个直径约 10 万光年的巨椭圆星系，其中心的超大质量黑洞在 2019 年被事件视界望远镜拍下人类第一张黑洞照片。",
  facts: [["5400 万", "距我们 / 光年"], ["1300+", "成员星系"], ["65 亿", "M87 黑洞 / 太阳质量"], ["10 万", "M87 直径 / 光年"]],
};
const COSMIC_LANIAKEA = {
  kicker: "拉尼亚凯亚超星系团 · LANIAKEA",
  title: "我们的超星系团",
  desc: "拉尼亚凯亚是银河系所属的超星系团，直径约 5.2 亿光年，包含约 10 万个星系。它的名字在夏威夷语中意为「无尽的天空」。超星系团内部的星系沿着纤维状结构流动，最终都朝向「巨引源」——一个位于长蛇-半人马座方向的巨大引力中心。",
  facts: [["5.2 亿", "直径 / 光年"], ["10 万", "成员星系"], ["巨引源", "引力中心方向"], ["6000 亿", "太阳质量"]],
};
const COSMIC_DATA = { local: COSMIC_GROUP, virgo: COSMIC_VIRGO, laniakea: COSMIC_LANIAKEA };
function applyCosmicLevel(level) {
  const data = COSMIC_DATA[level] || COSMIC_GROUP;
  applyCosmicPanel(data, "group");
  document.querySelectorAll("#cosmic-levels button").forEach((b) => {
    const on = b.dataset.level === level;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  const targets = { local: [14, 6, 10], virgo: [3, -9, 3], laniakea: [0, -16, 0] };
  cosmicControls.target.set(...(targets[level] || targets.local));
  cosmicControls.update();
  const chip = document.getElementById("scale-chip-text");
  if (chip && view === "cosmic") {
    chip.textContent =
      level === "virgo" ? "室女座星系团 · 约 5400 万光年"
      : level === "laniakea" ? "拉尼亚凯亚 · 约 5.2 亿光年"
      : "本星系群 · 约 1000 万光年";
  }
}

  function switchView(next) {
    // 防呆：处于天文演示 / 十的幂 / 空间站 / 演化等模式时，点页签先退出这些模式
    const inSpecial = demoOn || journeyOn || !!stationView;
    if (inSpecial) {
      if (journeyOn) exitJourney();
      if (demoOn) exitDemo();
      if (stationView) closeStation();
      document.getElementById("scale-panel")?.classList.add("hidden");
      evolution.close();
      if (next === view) return;
    }
    if (transitioning || next === view) {
      if (next === view) {
        toast(next === "solar" ? "已在太阳系视图" : next === "galaxy" ? "已在银河系视图" : "已在本星系群视图");
      }
      return;
    }
    transitioning = true;
    const warpText = warp.querySelector(".warp-text");
    warpText.style.opacity = "1";
    warp.classList.add("active");

    setTimeout(() => {
      view = next;
      viewState.active = next;
      const isGalaxy = next === "galaxy";
      const isCosmic = next === "cosmic";
      const isExo = next === "exo";
      const isSolar = next === "solar";

      // 控件与场景可见性
      galControls.enabled = isGalaxy;
      cosmicControls.enabled = isCosmic;
      exoControls.enabled = isExo;
      controls.enabled = isSolar;
      scene.visible = isSolar;
      cosmic.scene.visible = isCosmic;

      updateScaleChip(next);
      labelsEl.classList.toggle("solar-mode", isSolar);
      labelsEl.classList.toggle("galaxy-mode", isGalaxy);
      labelsEl.classList.toggle("cosmic-mode", isCosmic);
      labelsEl.classList.toggle("exo-mode", isExo);
      document.body.classList.toggle("galaxy-active", isGalaxy);
      document.body.classList.toggle("cosmic-active", isCosmic);
      document.body.classList.toggle("exo-active", isExo);
      $$("#view-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === next));
      $("#galaxy-panel").classList.toggle("hidden", !isGalaxy);
      $("#cosmic-panel").classList.toggle("hidden", !isCosmic);
      $("#exo-panel").classList.toggle("hidden", !isExo);
      $("#catalog").style.opacity = isSolar ? "" : "0.35";
      $("#catalog").style.pointerEvents = isSolar ? "" : "none";
      infoCard.classList.add("hidden");

      if (isGalaxy) {
        galaxy.camera.position.set(78, 320, 442);
        galControls.target.set(0, -62, 0);
        galaxy.camera.fov = 58;
        galaxy.camera.updateProjectionMatrix();
        galControls.update();
        galaxy.root.rotation.y = 0;
        galControls.autoRotate = false;
      } else if (isCosmic) {
        cosmic.setMode(cosmic.state.mode);
        applyCosmicLevel(cosmic.state.level || "local");
        cosmicControls.target.set(0, 0, 0);
        cosmic.camera.position.set(12, 26, 44);
        cosmicControls.target.set(12, 4, 10);
        cosmicControls.update();
      } else if (isExo) {
        exo.build(exo.state.systemId);
        exoControls.target.set(0, 0, 0);
        exoControls.update();
      } else {
        setPlaying(solar.state.playing);
      }
    }, 520);

    setTimeout(() => {
      warp.classList.remove("active");
      warpText.style.opacity = "0";
      transitioning = false;
    }, 1250);
  }

  /* 把镜头转向天空中的某个方向（用于星座聚焦） */
  function lookAtDirection(dir, dur = 1.6) {
    solar.state.focus = null;
    const fromPos = camera.position.clone();
    const fromT = controls.target.clone();
    const d = dir.clone().normalize();
    const toPos = d.clone().multiplyScalar(26);
    const toT = d.clone().multiplyScalar(240);
    const start = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / (dur * 1000));
      const e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(fromPos, toPos, e);
      controls.target.lerpVectors(fromT, toT, e);
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  function flyGalaxyCamera(to, dur = 1.4) {
    const from = galaxy.camera.position.clone();
    const fromT = galControls.target.clone();
    const toT = galControls.target.clone();
    const start = performance.now();
    const step = () => {
      const k = clamp((performance.now() - start) / (dur * 1000), 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      galaxy.camera.position.lerpVectors(from, to, e);
      galControls.target.lerpVectors(fromT, toT, e);
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  /* ---------------- 时钟显示 ---------------- */
  const clockDay = $("#clock-day");
  const clockDate = $("#clock-date");
  let clockTimer = 0;

  // 时钟 / 速度显示挂到主循环里（避免再开一个 RAF）
  const loopHook = () => {
    clockTimer += 1;
    if (clockTimer % 6 === 0) {
      const c = solar.clockText();
      clockDay.textContent = `第 ${Math.floor(c.days).toLocaleString()} 天 · ${(c.days / 365.25).toFixed(1)} 年`;
      clockDate.textContent = `${c.date} ${c.time}`;
      window.__syncTimeUI?.();
    }
    requestAnimationFrame(loopHook);
  };
  loopHook();

  setPlaying(true);
  animate();

  // 暴露调试
  window.__COSMOS = {
    solar, sky, galaxy, camera, controls, galControls, viewState, switchView, selectBody,
    renderer, scene, uni, catalog, intro, quality, constellations, comets, probes, cosmic, cosmicControls, exo, exoControls, stations, asterisms, bloom,
    get journey() { return journey; },
    get demo() { return demo; },
  };
  // 调试时可直接跳过开场
  window.__COSMOS.skipIntro = () => {
    intro.active = false;
    camera.position.copy(CAM_HOME);
    controls.target.copy(solar.state.homeTarget);
  };
}

/* 启动 */
function showBootError(err) {
  console.error(err);
  const status = document.getElementById("load-status");
  const bar = document.querySelector("#loader .bar");
  const hint = document.querySelector("#loader .load-hint");
  if (status) status.textContent = "启动失败";
  if (bar) bar.style.display = "none";
  if (hint) hint.style.display = "none";
  const box = document.getElementById("loader-error");
  const detail = document.getElementById("le-detail");
  if (detail) {
    let diag = {};
    try { diag = probeWebGL(); } catch (e) { diag = { error: e.message }; }
    detail.textContent =
      (err.detail || err.message) +
      "\\n\\n" +
      JSON.stringify(diag, null, 2) +
      "\\nUA: " + navigator.userAgent;
  }
  // 按浏览器类型给出可执行的建议
  const hintEl = document.getElementById("le-hint");
  if (hintEl) {
    const ua = navigator.userAgent;
    let tip = "";
    if (/MicroMessenger|WeChat/i.test(ua)) {
      tip = "<b>你在微信内置浏览器里打开。</b>微信的 WebView 经常关闭 WebGL，请点右上角「···」→「在浏览器中打开」，用系统浏览器访问。";
    } else if (/QQBrowser|MQQBrowser|Weibo|AlipayClient|DingTalk/i.test(ua)) {
      tip = "<b>你在应用内置浏览器里打开。</b>这类 WebView 通常不支持 WebGL，请用「在浏览器中打开」，或复制链接到 Chrome / Edge / Safari。";
    } else if (/Android|iPhone|iPad|Mobile/i.test(ua)) {
      tip = "<b>移动端浏览器未启用 WebGL。</b>请改用 Chrome（安卓）或 Safari（iPad / iPhone），并确认没有开启省电模式或浏览器省流量模式。";
    } else {
      tip = "<b>桌面浏览器没有可用的 WebGL。</b>先完全退出浏览器再重开；仍不行的话检查 <code>chrome://gpu</code> 里 WebGL 是否为 Enabled，并在 <code>chrome://settings/system</code> 打开硬件加速。";
    }
    hintEl.innerHTML = tip;
    hintEl.classList.remove("hidden");
  }
  document.getElementById("btn-copy-diag")?.addEventListener("click", async () => {
    const text = (document.getElementById("le-detail")?.textContent || "") + "\nUA: " + navigator.userAgent;
    try {
      await navigator.clipboard.writeText(text);
      const btn = document.getElementById("btn-copy-diag");
      if (btn) { btn.textContent = "已复制"; setTimeout(() => { btn.textContent = "复制诊断信息"; }, 1600); }
    } catch {
      alert(text);
    }
  });
  if (box) box.classList.remove("hidden");
}

document.getElementById("btn-retry")?.addEventListener("click", () => location.reload());

window.addEventListener("load", () => {
  boot().catch(showBootError);
});
