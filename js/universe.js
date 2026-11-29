import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export const DEG = Math.PI / 180;

/* ---------------- 银河坐标基（日心黄道坐标系下） ---------------- */
export const GAL = (() => {
  const zen = new THREE.Vector3(-0.867666, -0.198076, 0.455984).normalize(); // 北银极
  const z = new THREE.Vector3(0.494109, -0.444829, 0.746982).normalize();    // 指向银心
  z.addScaledVector(zen, -z.dot(zen)).normalize();                           // 正交化
  const x = new THREE.Vector3().crossVectors(zen, z).normalize();
  return { zen, x, y: z, z: x }; // x: l=90°, y: 银心, z: l=0°,b=0°→ l=90°
})();

/* 把「银道坐标系」的向量转到世界坐标：银心 → +Z 方向，银道面 → XZ 面 */
export function galacticToWorld(v) {
  return new THREE.Vector3()
    .addScaledVector(GAL.zen, v.z)   // 银极方向 = 世界 +Y
    .addScaledVector(GAL.y, v.x)     // 银心方向 = 世界 +Z
    .addScaledVector(GAL.z, v.y);
}

/* ------------------------------------------------------------------ */
/** 探测浏览器到底能不能开 WebGL，返回可读的诊断信息 */
export function probeWebGL() {
  const out = { webgl2: false, webgl1: false, renderer: "unknown", vendor: "unknown" };
  const c = document.createElement("canvas");
  try {
    const gl2 = c.getContext("webgl2");
    out.webgl2 = !!gl2;
    const gl = gl2 || c.getContext("webgl") || c.getContext("experimental-webgl");
    out.webgl1 = !!gl;
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) {
        out.renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "unknown";
        out.vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "unknown";
      } else {
        out.renderer = gl.getParameter(gl.RENDERER) || "unknown";
        out.vendor = gl.getParameter(gl.VENDOR) || "unknown";
      }
    }
  } catch (e) {
    out.error = e.message;
  }
  return out;
}

/** 依次尝试几组参数，尽量把渲染器建起来（有的机器高功耗 GPU 不可用会直接失败） */
function createRenderer(canvas) {
  const combos = [
    { antialias: true, alpha: false, powerPreference: "high-performance" },
    { antialias: true, alpha: false, powerPreference: "default" },
    { antialias: false, alpha: false, powerPreference: "default" },
    { antialias: false, alpha: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: false },
  ];
  const failures = [];
  for (const opts of combos) {
    try {
      const r = new THREE.WebGLRenderer({ canvas, ...opts });
      if (failures.length) console.warn("[cosmos] 渲染器降级成功：", JSON.stringify(opts), failures);
      return r;
    } catch (e) {
      failures.push(`${JSON.stringify(opts)} -> ${e.message}`);
    }
  }
  const diag = probeWebGL();
  const detail =
    `WebGL2: ${diag.webgl2} · WebGL1: ${diag.webgl1}\n` +
    `渲染器: ${diag.renderer}\n厂商: ${diag.vendor}\n` +
    `尝试记录:\n${failures.join("\n")}`;
  const err = new Error("Error creating WebGL context.");
  err.detail = detail;
  throw err;
}

export function createUniverse(canvas) {
  const renderer = createRenderer(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);

  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.02, 20000);
  camera.position.set(0, 34, 74);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 1.05;
  controls.panSpeed = 0.7;
  controls.minDistance = 3.4;
  controls.maxDistance = 520;
  controls.enablePan = true;
  controls.screenSpacePanning = false;
  controls.target.set(0, 0, 0);

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener("resize", onResize);

  return { renderer, scene, camera, controls, onResize };
}
