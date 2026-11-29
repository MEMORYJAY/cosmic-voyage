import * as THREE from "three";

/* ==================================================================
 *  演化时间轴：从 46 亿年前到 80 亿年后
 *  拖动滑块 → 太阳大小/颜色、地球外观、月球有无随之变化
 * ================================================================== */

export const EVO_STAGES = [
  { at: -4.60, zh: "分子云坍缩", en: "MOLECULAR CLOUD",
    desc: "一片寒冷的气体云在自身引力下塌缩，中心温度不断升高——太阳系的起点。", sun: { scale: 0.35, tint: "#ff9a5a" }, earth: { tint: "#2a1b16", glow: 0 }, moon: false },
  { at: -4.57, zh: "原行星盘", en: "PROTOPLANETARY DISK",
    desc: "尘埃与气体在赤道面聚成盘，颗粒碰撞粘合成星子，行星开始吸积生长。", sun: { scale: 0.6, tint: "#ffb070" }, earth: { tint: "#8a3a1e", glow: 0 }, moon: false },
  { at: -4.51, zh: "月球形成", en: "MOON-FORMING IMPACT",
    desc: "一颗火星大小的天体撞上新生的地球，抛出的碎片在轨道上聚成月球。", sun: { scale: 0.85, tint: "#ffc890" }, earth: { tint: "#b33c18", glow: 0.8 }, moon: true },
  { at: -4.40, zh: "岩浆海冷却", en: "MAGMA OCEAN",
    desc: "地表仍是一片炽热的岩浆，频繁的撞击不断把它重新熔化。", sun: { scale: 0.92, tint: "#ffd0a0" }, earth: { tint: "#8c4a2a", glow: 0.35 }, moon: true },
  { at: -4.00, zh: "原始海洋", en: "FIRST OCEANS",
    desc: "温度降到水的沸点以下，水蒸气凝结成雨，汇成最早的海洋。", sun: { scale: 0.95, tint: "#ffe0b8" }, earth: { tint: "#4a6f9a", glow: 0.05 }, moon: true },
  { at: -3.80, zh: "生命出现", en: "FIRST LIFE",
    desc: "深海热泉或潮间带里出现单细胞生命，地球开始被生物改造。", sun: { scale: 0.96, tint: "#fff0d0" }, earth: { tint: "#3f6b7a", glow: 0.02 }, moon: true },
  { at: -2.40, zh: "大氧化事件", en: "GREAT OXIDATION",
    desc: "蓝细菌的光合作用让大气中的氧急剧增加，天空与海洋的颜色开始改变。", sun: { scale: 0.98, tint: "#ffffff" }, earth: { tint: "#5a7f6a", glow: 0.0 }, moon: true },
  { at: -0.54, zh: "寒武纪爆发", en: "CAMBRIAN EXPLOSION",
    desc: "在不到四千万年里，几乎今天所有动物门类同时出现。", sun: { scale: 1.0, tint: "#ffffff" }, earth: { tint: "#6f9a6a", glow: 0 }, moon: true },
  { at: -0.066, zh: "恐龙灭绝", en: "K–Pg EXTINCTION",
    desc: "一颗直径约 10 km 的小行星撞击尤卡坦半岛，非鸟恐龙灭绝。", sun: { scale: 1.0, tint: "#ffffff" }, earth: { tint: "#5f8f7a", glow: 0 }, moon: true },
  { at: -0.002, zh: "人类出现", en: "HUMANS",
    desc: "智人走出非洲，开始用火、工具与语言改造这个世界。", sun: { scale: 1.0, tint: "#ffffff" }, earth: { tint: "#b8c9c0", glow: 0 }, moon: true },
  { at: 0, zh: "今天", en: "TODAY",
    desc: "太阳已经燃烧了 46 亿年，还能再稳定燃烧约 50 亿年。", sun: { scale: 1.0, tint: "#ffffff" }, earth: { tint: "#ffffff", glow: 0 }, moon: true },
  { at: 5.0, zh: "红巨星", en: "RED GIANT",
    desc: "太阳核心的氢耗尽后外层膨胀，吞没水星与金星，地球被烤成焦炭。", sun: { scale: 2.6, tint: "#ff7a4a" }, earth: { tint: "#6a3020", glow: 0 }, moon: true },
  { at: 7.8, zh: "白矮星", en: "WHITE DWARF",
    desc: "外层抛散成行星状星云，只剩一颗地球大小、炽白的高温残核。", sun: { scale: 0.16, tint: "#cfe0ff" }, earth: { tint: "#3a3028", glow: 0 }, moon: true },
];

export function createEvolution({ onApply }) {
  const el = {};
  let time = 0;

  function stageFor(t) {
    let s = EVO_STAGES[0];
    for (const st of EVO_STAGES) if (t >= st.at) s = st;
    return s;
  }

  function fmt(t) {
    const a = Math.abs(t);
    const txt = a < 0.1 ? `${Math.round(a * 1000)} 百万年` : `${(a * 10).toFixed(1)} 亿年`;
    return t < 0 ? `${txt}前` : t === 0 ? "今天" : `${txt}后`;
  }

  function init() {
    el.panel = document.getElementById("evo-panel");
    el.range = document.getElementById("evo-range");
    el.name = document.getElementById("evo-name");
    el.en = document.getElementById("evo-en");
    el.desc = document.getElementById("evo-desc");
    el.time = document.getElementById("evo-time");
    el.ticks = document.getElementById("evo-ticks");
    if (!el.panel) return;

    // 刻度
    el.ticks.innerHTML = EVO_STAGES.map(
      (s) => `<span style="left:${((s.at + 4.6) / 12.6) * 100}%" title="${s.zh}"></span>`
    ).join("");

    el.range.addEventListener("input", () => {
      time = parseFloat(el.range.value);
      apply();
    });
  }

  function apply() {
    const st = stageFor(time);
    if (el.name) el.name.textContent = st.zh;
    if (el.en) el.en.textContent = st.en;
    if (el.desc) el.desc.textContent = st.desc;
    if (el.time) el.time.textContent = fmt(time);
    onApply(st, time);
  }

  function setTime(t) {
    time = t;
    if (el.range) el.range.value = String(t);
    apply();
  }

  function open() {
    init();
    el.panel?.classList.remove("hidden");
    setTime(0);
  }
  function close() {
    el.panel?.classList.add("hidden");
    setTime(0);
  }

  return { open, close, setTime, get time() { return time; }, stages: EVO_STAGES };
}
