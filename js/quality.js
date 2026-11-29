/* ==================================================================
 *  画质管理
 *  电脑上卡顿最常见的两个原因：
 *   1) 浏览器退化为软件渲染（Microsoft Basic Render Driver / SwiftShader）
 *   2) 高分屏 + 150% 缩放下画布像素数是手机的 2~3 倍（填充率瓶颈）
 *  这里同时处理：自动检测软件渲染 → 立刻切到「流畅」档；按像素预算控制分辨率。
 * ================================================================== */

export const PRESETS = {
  // 软件渲染（WARP / SwiftShader）专用：像素与粒子都压到最低
  ultra: {
    key: "ultra", label: "极简",
    dprCap: 0.62, pixelBudget: 0.45e6,
    stars: 7000, galaxyStars: 14000,
    glow: false, atmosphere: 0.0, asteroids: 0.12, trails: false,
    background: true, bloom: false,
  },
  low: {
    key: "low", label: "流畅",
    dprCap: 0.8, pixelBudget: 0.75e6,
    stars: 16000, galaxyStars: 30000,
    glow: false, atmosphere: 0.0, asteroids: 0.3, trails: false,
    background: true, bloom: false,
  },
  medium: {
    key: "medium", label: "均衡",
    dprCap: 1.0, pixelBudget: 1.5e6,
    stars: 48000, galaxyStars: 70000,
    glow: true, atmosphere: 0.55, asteroids: 0.65, trails: true,
    background: true, bloom: true,
  },
  high: {
    key: "high", label: "精细",
    dprCap: 1.8, pixelBudget: 2.9e6,
    stars: 90000, galaxyStars: 140000,
    glow: true, atmosphere: 1.0, asteroids: 1.0, trails: true,
    background: true, bloom: true,
  },
};

const ORDER = ["ultra", "low", "medium", "high"];
const STORE_KEY = "cosmos.quality";

/* ---------------- GPU 探测 ---------------- */
export function detectGPU(renderer) {
  let name = "unknown";
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
  } catch (e) { /* ignore */ }
  const software = /basic render|swiftshader|llvmpipe|software|microsoft basic|mesa offscreen/i.test(name);
  const weak = /intel.*hd|radeon.*610m|uhd graphics|mali-4|adreno 5[0-9]{2}/i.test(name);
  return { name, software, weak };
}

/* ---------------- 画质控制器 ---------------- */
export function createQuality(renderer, hooks) {
  const state = {
    mode: "auto",          // auto | low | medium | high
    current: "medium",
    gpu: detectGPU(renderer),
    sustained: { good: 0, bad: 0 },
  };

  const listeners = [];
  const onChange = (fn) => listeners.push(fn);
  const emit = () => { for (const fn of listeners) fn(getState()); };

  function getState() {
    return {
      mode: state.mode,
      current: state.current,
      preset: PRESETS[state.current],
      gpu: state.gpu,
      pixelRatio: renderer.getPixelRatio(),
    };
  }

  /* 依据像素预算算出真正的 devicePixelRatio */
  function pixelRatioFor(preset) {
    const cssPx = Math.max(1, window.innerWidth * window.innerHeight);
    const byBudget = Math.sqrt((preset.pixelBudget || 1.5e6) / cssPx);
    return Math.max(0.6, Math.min(window.devicePixelRatio || 1, preset.dprCap, byBudget));
  }

  function apply(key, { silent = false } = {}) {
    const preset = PRESETS[key] || PRESETS.medium;
    state.current = preset.key;

    const pr = pixelRatioFor(preset);
    if (Math.abs(pr - renderer.getPixelRatio()) > 0.01) {
      renderer.setPixelRatio(pr);
      renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
    hooks.apply(preset);

    /* 关键：磨砂玻璃（backdrop-filter）叠在每帧刷新的画布上，在软件合成 / 弱 GPU 上
       会把帧率压到 1/4。低画质档下改成实色面板，帧率可提升 3~4 倍。 */
    const lite = preset.key === "ultra" || preset.key === "low" || state.gpu.software;
    document.body.classList.toggle("perf-lite", lite);

    try { localStorage.setItem(STORE_KEY, JSON.stringify({ mode: state.mode, level: state.current })); } catch (e) { /* ignore */ }
    if (!silent) emit();
  }

  /* 启动时决定初始档位 */
  function init() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (e) { /* ignore */ }

    if (state.gpu.software) {
      // 软件渲染：直接锁死在最省档（可由用户手动改档）
      state.mode = "ultra";
      apply("ultra", { silent: true });
      return getState();
    }
    if (saved && saved.mode && (saved.mode !== "auto" || saved.level)) {
      state.mode = saved.mode;
      apply(PRESETS[saved.level] ? saved.level : "medium", { silent: true });
      return getState();
    }
    state.mode = "auto";
    // 依据屏幕面积给一个保守起点，稳定后自动升降
    const cssPx = window.innerWidth * window.innerHeight;
    const start = cssPx > 1.4e6 || state.gpu.weak ? "medium" : "high";
    apply(start, { silent: true });
    return getState();
  }

  function setMode(mode) {
    state.mode = mode;
    if (mode === "auto") {
      // 自动模式从当前档位重新开始评估
      state.sustained.good = 0;
      state.sustained.bad = 0;
      apply(state.current, { silent: false });
    } else {
      apply(mode);
    }
  }

  /* 每帧喂入实测帧时间；仅在 auto 模式下自动升降档 */
  function feed(frameSeconds) {
    if (state.mode !== "auto" || state.gpu.software) return;
    const idx = ORDER.indexOf(state.current);
    if (frameSeconds > 1 / 40) {
      state.sustained.bad += frameSeconds;
      state.sustained.good = 0;
      if (state.sustained.bad > 2.5 && idx > 0) {
        state.sustained.bad = 0;
        apply(ORDER[idx - 1]);
      }
    } else if (frameSeconds < 1 / 56) {
      state.sustained.good += frameSeconds;
      state.sustained.bad = 0;
      if (state.sustained.good > 5 && idx < ORDER.length - 1) {
        state.sustained.good = 0;
        apply(ORDER[idx + 1]);
      }
    }
  }

  function resize() {
    if (state.mode === "auto" || state.mode === "low" || true) {
      const preset = PRESETS[state.current];
      const pr = pixelRatioFor(preset);
      if (Math.abs(pr - renderer.getPixelRatio()) > 0.01) {
        renderer.setPixelRatio(pr);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
      }
    }
  }

  return { init, apply, setMode, feed, resize, onChange, getState, detectGPU, state };
}
