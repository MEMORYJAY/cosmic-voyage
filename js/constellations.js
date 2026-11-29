import * as THREE from "three";
import { DEG, kelvinToRGB, clamp, smoothstep } from "./util.js";

/* ==================================================================
 *  真实星空层：1828 颗恒星（依巴谷星表，≤5.1 等）+ 46 个星座连线
 *  坐标：赤经 / 赤纬 (J2000) → 黄道 → 世界（Y 轴为黄道北极）
 *  风格：细淡连线 + 小字标签，不抢银河的层次
 * ================================================================== */

export const OBLIQ = 23.4392911 * DEG;

/** 赤经赤纬（度）→ 世界坐标方向 */
export function raDecToWorld(raDeg, decDeg, radius = 1, out = new THREE.Vector3()) {
  const ra = raDeg * DEG, dec = decDeg * DEG;
  const cd = Math.cos(dec);
  const xe = cd * Math.cos(ra);
  const ye = cd * Math.sin(ra);
  const ze = Math.sin(dec);
  const ce = Math.cos(OBLIQ), se = Math.sin(OBLIQ);
  const xEcl = xe;
  const yEcl = ye * ce + ze * se;
  const zEcl = -ye * se + ze * ce;
  // 黄道坐标 (x 春分点, y 黄经 90°, z 黄极) → 世界 (X, Y=上, Z)
  return out.set(xEcl * radius, zEcl * radius, -yEcl * radius);
}

/** 色指数 B−V → 色温（Ballesteros 公式） */
function bvToKelvin(bv) {
  const b = Math.max(-0.4, Math.min(2.0, bv));
  const t = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  return clamp(t, 2000, 40000);
}

/* 星座简介（只给会显示标签的主要星座） */
const INFO = {
  Ori: { desc: "全天最壮丽的星座，腰带三颗星几乎排成一条直线。猎户座大星云 M42 就在腰带下方，是肉眼可见的恒星诞生之地。", stars: "参宿四 · 参宿七 · 参宿五 · 猎户座腰带" },
  UMa: { desc: "北斗七星所在的星座。斗柄指向随季节转动，中国古人用「斗柄东指，天下皆春」判断时令。", stars: "天枢 · 天璇 · 天玑 · 天权 · 玉衡 · 开阳 · 摇光" },
  UMi: { desc: "北极星（勾陈一）所在的星座，小熊的尾巴尖。它几乎正对地球自转轴，是北天导航的关键。", stars: "北极星 · 小熊座 β" },
  Cas: { desc: "呈 W 形的明亮星座，位于银河之中。1572 年第谷在这里记录到一颗超新星，动摇了「天不变」的观念。", stars: "王良四 · 王良一 · 阁道三 · 阁道二 · 策" },
  Cyg: { desc: "天鹅座沿银河展开，形如一只飞翔的天鹅，十字形的「北十字」十分醒目。天津四是已知最亮的恒星之一。", stars: "天津四 · 辇道增七 · 天津二" },
  Lyr: { desc: "小巧而著名的星座，织女星是全天第五亮星，也是夏季大三角的一角。", stars: "织女星 · 渐台二" },
  Aql: { desc: "天鹰座横跨银河，牛郎星（河鼓二）与两侧的两颗星组成「扁担星」。", stars: "牛郎星 · 河鼓三 · 天桴一" },
  Sco: { desc: "黄道星座，天蝎之心宿二是红超巨星。星座形状酷似蝎子，夏季在南天低空十分醒目。", stars: "心宿二 · 尾宿八 · 房宿四" },
  Tau: { desc: "金牛座有毕宿五与昴星团（M45）两大明星。昴星团肉眼可见六到七颗星，被称为「七姊妹」。", stars: "毕宿五 · 昴星团 · 五车五" },
  Gem: { desc: "双子座的北河二与北河三是两颗亮星，双胞胎的头部。每年 12 月的双子座流星雨就源自这里。", stars: "北河二 · 北河三 · 井宿三" },
  Aur: { desc: "御夫座呈五边形，五车二是一颗黄巨星，靠得很近的五车三其实是三合星系统。", stars: "五车二 · 五车三 · 五车五" },
  Per: { desc: "英仙座位于银河中，有著名的双星团与大陵五（食变星）。每年 8 月的英仙座流星雨非常稳定。", stars: "天船三 · 大陵五 · 卷舌二" },
  And: { desc: "仙女座拥有肉眼可见的河外星系 M31——距离 250 万光年，是肉眼能看到的最远天体。", stars: "仙女座 α · 奎宿九 · 天大将军一" },
  Peg: { desc: "飞马座的「秋季四边形」由四颗星组成，是秋季认星的路标。", stars: "室宿一 · 室宿二 · 壁宿一 · 壁宿二" },
  Leo: { desc: "狮子座形如卧狮，春季大三角之一。轩辕十四是黄道上最亮的恒星。", stars: "轩辕十四 · 五帝座一 · 轩辕十二" },
  Vir: { desc: "处女座是黄道最大星座之一，角宿一是春季大三角的一角，其所在方向聚集着室女座星系团。", stars: "角宿一 · 东次将 · 天门一" },
  CMa: { desc: "大犬座拥有全天最亮的恒星天狼星，以及「天狼伴星」——一颗白矮星。", stars: "天狼星 · 军市一 · 弧矢七" },
  Car: { desc: "船底座在南天银河中极为灿烂，老人星是全天第二亮星，还有著名的船底座大星云。", stars: "老人星 · 南船五 · 海石一" },
  Cen: { desc: "半人马座拥有离太阳最近的恒星系统南门二（4.37 光年）以及最亮的球状星团 ω Centauri。", stars: "南门二 · 马腹一 · 库楼三" },
  Cet: { desc: "鲸鱼座横跨天球赤道，米拉（蒭藁增二）是长周期变星的原型，亮度变化可近千倍。", stars: "土司空 · 天仓五 · 米拉" },
  Ari: { desc: "白羊座是黄道第一个星座，春分点就位于它的方向附近，娄宿三是它的最亮星。", stars: "娄宿三 · 娄宿一 · 胃宿二" },
  Boo: { desc: "牧夫座形如风筝，大角星是北天最亮的恒星，也是春季大三角的一角。", stars: "大角星 · 招摇 · 梗河一" },
  Eri: { desc: "波江座是一条横跨南天的长河，水委一是全天第九亮星。", stars: "水委一 · 玉井三 · 天苑四" },
  Sgr: { desc: "人马座方向就是银河系中心，图中明亮的银河核心与银心黑洞人马座 A* 都在这里。", stars: "箕宿三 · 尾宿五 · 斗宿四" },
  Lib: { desc: "天秤座是唯一以器物命名的黄道星座，氐宿一是一对可供双筒望远镜分辨的双星。", stars: "氐宿一 · 氐宿四" },
  Cru: { desc: "南十字座虽小却极为醒目，是南半球导航的标志，十字一与十字二之间的暗区叫「煤袋星云」。", stars: "十字二 · 十字架三 · 十字一" },
};

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (5200.0 / dist), 1.4, 16.0);
  }
`;
const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.02, d), 1.6);
    gl_FragColor = vec4(vColor * (1.0 + a * 0.5), a);
  }
`;

export function createConstellations(catalog, { radius = 6600, starScale = 1.0 } = {}) {
  const group = new THREE.Group();
  group.name = "constellations";
  const disposables = [];

  /* ---------------- 真实恒星 ---------------- */
  const stars = catalog.stars;
  const pos = new Float32Array(stars.length * 3);
  const col = new Float32Array(stars.length * 3);
  const size = new Float32Array(stars.length);
  const v = new THREE.Vector3();
  const color = new THREE.Color();

  for (let i = 0; i < stars.length; i++) {
    const [ra, dec, mag, bv] = stars[i];
    raDecToWorld(ra, dec, radius, v);
    pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    const c = kelvinToRGB(bvToKelvin(bv));
    // 亮星偏白，暗星略降饱和，避免夜空变成彩色噪点
    color.copy(c).lerp(new THREE.Color(0xffffff), 0.25);
    const b = clamp(1.15 - (mag + 1.5) / 8.5, 0.35, 1.2);
    col[i * 3] = color.r * b;
    col[i * 3 + 1] = color.g * b;
    col[i * 3 + 2] = color.b * b;
    // 星等 → 点大小
    size[i] = Math.pow(clamp(6.3 - mag, 0.6, 6.3), 1.5) * 0.55 + 0.5;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
    transparent: true,
    depthWrite: true,
    blending: THREE.AdditiveBlending,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  starPoints.renderOrder = -8;
  group.add(starPoints);
  disposables.push(starGeo, starMat);

  /* ---------------- 星座连线 ---------------- */
  const linePos = [];
  const lineColors = [];
  const labelData = [];
  const ringColor = new THREE.Color(0x8fb6e8);

  for (const c of catalog.constellations) {
    const cPos = [];
    for (const seg of c.lines) {
      // 赤经在 ±180 处会绕回（例如大熊座），必须在短路径上插值拆分，
      // 否则会在天球上画出横跨半个天空的巨大三角形。
      const ra1 = ((seg[0] % 360) + 360) % 360;
      const ra2 = ((seg[2] % 360) + 360) % 360;
      const delta = ((ra2 - ra1 + 540) % 360) - 180;
      const steps = Math.max(1, Math.ceil(Math.abs(delta) / 12));
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps;
        const decA = seg[1] + (seg[3] - seg[1]) * t0;
        const decB = seg[1] + (seg[3] - seg[1]) * t1;
        raDecToWorld(ra1 + delta * t0, decA, radius * 0.999, v); cPos.push(v.clone());
        raDecToWorld(ra1 + delta * t1, decB, radius * 0.999, v); cPos.push(v.clone());
      }
    }
    // 主要星座更亮一点
    const strength = c.rank === 1 ? 1.0 : 0.5;
    for (const p of cPos) {
      linePos.push(p.x, p.y, p.z);
      lineColors.push(ringColor.r * strength, ringColor.g * strength, ringColor.b * strength);
    }
    if (c.label) {
      const center = new THREE.Vector3();
      const cen = c.center;
      raDecToWorld(cen[0], cen[1], radius * 0.985, center);
      labelData.push({ c, center });
    }
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePos, 3));
  lineGeo.setAttribute("color", new THREE.Float32BufferAttribute(lineColors, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  group.add(lines);
  disposables.push(lineGeo, lineMat);

  /* ---------------- 标签（DOM） ---------------- */
  const labels = [];
  const labelLayer = document.createElement("div");
  labelLayer.id = "constellation-labels";
  document.body.appendChild(labelLayer);
  for (const { c, center } of labelData) {
    const el = document.createElement("button");
    el.className = "constellation-label";
    el.type = "button";
    el.innerHTML = `${c.zh}<em>${c.en}</em>`;
    el.dataset.id = c.id;
    labelLayer.appendChild(el);
    labels.push({ data: c, center, el });
  }

  /* ---------------- 状态 ---------------- */
  const state = { showLines: true, showLabels: true, visible: true };
  const tmp = new THREE.Vector3();
  const camDir = new THREE.Vector3();

  function updateLabels(camera, w, h) {
    if (!state.visible || !state.showLabels) {
      for (const l of labels) l.el.style.display = "none";
      return;
    }
    camera.getWorldDirection(camDir);
    for (const l of labels) {
      tmp.copy(l.center).normalize();
      const facing = tmp.dot(camDir);
      if (facing < 0.35) { l.el.style.display = "none"; continue; }
      tmp.copy(l.center).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * w;
      const y = (-tmp.y * 0.5 + 0.5) * h;
      if (x < 20 || x > w - 20 || y < 60 || y > h - 60) { l.el.style.display = "none"; continue; }
      l.el.style.display = "";
      l.el.style.left = x.toFixed(1) + "px";
      l.el.style.top = y.toFixed(1) + "px";
      l.el.style.opacity = String(0.28 + 0.5 * smoothstep(0.35, 0.85, facing));
    }
  }

  function quality(preset) {
    starMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    const low = preset.key === "ultra" || preset.key === "low";
    lineMat.opacity = low ? 0.08 : 0.13;
  }

  return {
    group, labels, state,
    setVisible(on) {
      state.visible = on;
      group.visible = on;
      labelLayer.style.display = on ? "" : "none";
    },
    setLinesVisible(on) { state.showLines = on; lines.visible = on; },
    setLabelsVisible(on) { state.showLabels = on; },
    updateLabels, quality,
    getInfo(id) {
      const c = catalog.constellations.find((x) => x.id === id);
      if (!c) return null;
      const info = INFO[id] || {};
      const raH = c.center[0] / 15;
      const month = ((Math.round(raH / 2 + 9) - 1) % 12) + 1;
      return {
        id: c.id,
        zh: c.zh,
        en: c.en,
        type: "constellation",
        kicker: "星座 · CONSTELLATION",
        color: "#9ec4ff",
        swatch: "#9ec4ff",
        center: c.center,
        focus: 26,
        desc: info.desc || `${c.zh}是全天 88 星座之一。`,
        rows: [
          ["主要恒星", info.stars || "—"],
          ["最佳观测", `${month} 月前后（北半球）`],
          ["赤经 / 赤纬", `${c.center[0].toFixed(1)}° / ${c.center[1].toFixed(1)}°`],
          ["星座连线", `${c.lines.length} 段`],
        ],
        tags: ["88 星座之一", "真实星表", "依巴谷数据"],
      };
    },
    dispose() {
      labelLayer.remove();
      for (const d of disposables) d.dispose && d.dispose();
    },
  };
}
