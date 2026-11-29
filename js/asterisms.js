import * as THREE from "three";
import { raDecToWorld } from "./constellations.js";

/* ==================================================================
 *  中国星官：三垣 + 二十八宿 + 民间熟知的星官
 *  与西方星座并存，颜色用暖金区分，可独立开关
 * ================================================================== */

/* stars: [赤经(度), 赤纬(度)]；lines 缺省按顺序相连 */
const ASTERISMS = [
  {
    id: "ziwei", zh: "紫微垣", en: "ZIWEI ENCLOSURE",
    stars: [[37.95, 89.26], [165.93, 61.75], [165.46, 56.38], [178.46, 53.69]],
  },
  {
    id: "taiwei", zh: "太微垣", en: "TAIWEI ENCLOSURE",
    stars: [[177.25, 14.57], [168.53, 20.52], [168.56, 15.43], [154.99, 19.84]],
  },
  {
    id: "tianshi", zh: "天市垣", en: "TIANSHI ENCLOSURE",
    stars: [[262.69, 12.56], [263.73, 4.57], [271.35, 2.70], [245.48, -3.69], [244.58, -4.69], [250.32, -10.57]],
  },
  {
    id: "beidou", zh: "北斗", en: "NORTHERN DIpper",
    stars: [[165.93, 61.75], [165.46, 56.38], [178.46, 53.69], [183.86, 57.03], [193.51, 55.96], [200.98, 54.93], [206.89, 49.31]],
  },
  {
    id: "shen", zh: "参宿", en: "SHEN (ORION)",
    stars: [[88.79, 7.41], [81.28, 6.35], [83.00, -0.30], [84.05, -1.20], [85.19, -1.94], [86.94, -9.67], [78.63, -8.20]],
    lines: [[0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]],
  },
  {
    id: "xin", zh: "心宿", en: "HEART",
    stars: [[245.30, -25.59], [247.35, -26.43], [248.97, -28.22]],
  },
  {
    id: "wei", zh: "尾宿", en: "TAIL",
    stars: [[252.54, -34.29], [252.97, -38.05], [263.40, -37.10], [264.33, -42.99]],
  },
  {
    id: "ji", zh: "箕宿", en: "WINNOWING BASKET",
    stars: [[271.45, -30.42], [275.25, -29.83], [276.04, -34.38]],
  },
  {
    id: "dousu", zh: "斗宿", en: "SOUTHERN DIpper",
    stars: [[273.44, -21.06], [283.82, -26.30], [284.74, -29.88], [281.41, -26.99]],
  },
  {
    id: "niu", zh: "牛宿", en: "OX",
    stars: [[305.25, -14.78], [304.51, -12.54]],
  },
  {
    id: "nv", zh: "女宿", en: "MAIDEN",
    stars: [[311.92, -9.50], [313.15, -8.98], [318.59, -5.03]],
  },
  {
    id: "xu", zh: "虚宿", en: "EMPTINESS",
    stars: [[322.89, -5.57], [331.45, -0.32]],
  },
  {
    id: "weisu", zh: "危宿", en: "ROOFTOP",
    stars: [[331.45, -0.32], [326.09, 9.87], [340.37, 10.83]],
  },
  {
    id: "shi", zh: "室宿", en: "ENCAMPMENT",
    stars: [[346.19, 15.21], [345.94, 28.08]],
  },
  {
    id: "bi", zh: "壁宿", en: "WALL",
    stars: [[3.31, 15.18], [2.10, 29.09]],
  },
  {
    id: "kui", zh: "奎宿", en: "LEGS",
    stars: [[9.83, 30.86], [11.82, 24.27], [14.30, 23.42]],
  },
  {
    id: "lou", zh: "娄宿", en: "BOND",
    stars: [[28.66, 20.81], [31.79, 23.46]],
  },
  {
    id: "wei2", zh: "胃宿", en: "STOMACH",
    stars: [[40.83, 27.71], [41.98, 29.25]],
  },
  {
    id: "mao", zh: "昴宿", en: "PLEIADES",
    stars: [[56.22, 24.47], [56.87, 24.11], [57.29, 24.05], [56.96, 24.04]],
  },
  {
    id: "bi2", zh: "毕宿", en: "NET",
    stars: [[64.95, 15.63], [67.15, 15.87], [68.98, 16.51], [67.15, 19.18]],
  },
  {
    id: "zi", zh: "觜宿", en: "TURTLE BEAK",
    stars: [[83.71, 9.49], [83.78, 9.93]],
  },
  {
    id: "jing", zh: "井宿", en: "WELL",
    stars: [[95.74, 22.51], [99.43, 16.40], [101.32, 12.90]],
  },
  {
    id: "gui", zh: "鬼宿", en: "GHOSTS",
    stars: [[127.90, 18.10], [131.17, 18.15], [130.82, 21.47]],
  },
  {
    id: "liu", zh: "柳宿", en: "WILLOW",
    stars: [[129.41, 5.70], [129.69, 3.34], [130.81, 3.40]],
  },
  {
    id: "xing", zh: "星宿", en: "STAR",
    stars: [[141.90, -8.66], [142.29, -2.75]],
  },
  {
    id: "zhang", zh: "张宿", en: "EXTENDED NET",
    stars: [[147.87, -14.85], [154.47, -12.35]],
  },
  {
    id: "yi", zh: "翼宿", en: "WINGS",
    stars: [[164.94, -18.30], [167.91, -22.83]],
  },
  {
    id: "zhen", zh: "轸宿", en: "CHARIOT",
    stars: [[183.95, -17.54], [187.47, -16.52], [188.60, -23.40]],
  },
  {
    id: "jiao", zh: "角宿", en: "HORN",
    stars: [[199.60, -11.00], [201.30, -11.16]],
  },
  {
    id: "kang", zh: "亢宿", en: "NECK",
    stars: [[213.22, -10.27], [214.00, -6.00], [217.00, -2.20]],
  },
  {
    id: "di", zh: "氐宿", en: "ROOT",
    stars: [[222.72, -16.04], [229.25, -9.38]],
  },
  {
    id: "fang", zh: "房宿", en: "ROOM",
    stars: [[239.71, -26.11], [241.36, -19.81]],
  },
  {
    id: "sanjiao", zh: "夏季大三角", en: "SUMMER TRIANGLE",
    stars: [[279.23, 38.78], [297.70, 8.87], [310.36, 45.28]],
  },
  {
    id: "wuche", zh: "五车", en: "FIVE CHARIOTS",
    stars: [[79.17, 45.99], [89.88, 44.95], [81.57, 28.61], [74.25, 33.17]],
  },
  { id: "tianlang", zh: "天狼", en: "SIRIUS", stars: [[101.29, -16.72]] },
  { id: "laoren", zh: "老人", en: "CANOPUS", stars: [[95.99, -52.70]] },
  { id: "nanmen", zh: "南门二", en: "ALPHA CENTAURI", stars: [[219.90, -60.83]] },
  { id: "dajiao", zh: "大角", en: "ARCTURUS", stars: [[213.92, 19.18]] },
  { id: "beiluo", zh: "北落师门", en: "FOMALHAUT", stars: [[344.41, -29.62]] },
];

export function createAsterisms({ radius = 6450 } = {}) {
  const group = new THREE.Group();
  group.name = "asterisms";
  const disposables = [];
  const labels = [];

  const lineMat = new THREE.LineBasicMaterial({
    color: 0xe8c07a,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(lineMat);

  const labelLayer = document.getElementById("labels");

  for (const a of ASTERISMS) {
    const pts = a.stars.map(([ra, dec]) => raDecToWorld(ra, dec, radius));
    if (pts.length > 1) {
      const segs = [];
      const pairs = a.lines || pts.map((_, i) => [i, (i + 1) % pts.length]).slice(0, -1);
      for (const [i, j] of pairs) {
        if (pts[i] && pts[j]) segs.push(pts[i], pts[j]);
      }
      const geo = new THREE.BufferGeometry().setFromPoints(segs);
      const line = new THREE.LineSegments(geo, lineMat);
      line.frustumCulled = false;
      group.add(line);
      disposables.push(geo);
    }

    // 标签位置：星官中心
    const c = new THREE.Vector3();
    for (const p of pts) c.add(p);
    c.multiplyScalar(1 / Math.max(1, pts.length));

    const el = document.createElement("div");
    el.className = "label asterism-label";
    el.innerHTML = `${a.zh}<em>${a.en}</em>`;
    el.style.display = "none";
    labelLayer?.appendChild(el);
    labels.push({ el, pos: c, data: a });
  }

  const tmp = new THREE.Vector3();

  function updateLabels(camera, w, h) {
    const show = group.visible;
    for (const l of labels) {
      if (!show) { l.el.style.display = "none"; continue; }
      tmp.copy(l.pos).project(camera);
      if (tmp.z > 1) { l.el.style.display = "none"; continue; }
      const x = (tmp.x * 0.5 + 0.5) * w;
      const y = (-tmp.y * 0.5 + 0.5) * h;
      if (x < -40 || x > w + 40 || y < -20 || y > h + 20) {
        l.el.style.display = "none";
        continue;
      }
      l.el.style.display = "";
      l.el.style.left = x + "px";
      l.el.style.top = y + "px";
      l.el.style.opacity = "0.62";
    }
  }

  return {
    group, labels,
    updateLabels,
    setVisible(on) {
      group.visible = on;
      for (const l of labels) if (!on) l.el.style.display = "none";
    },
    dispose() {
      for (const d of disposables) d.dispose && d.dispose();
      for (const l of labels) l.el.remove();
    },
  };
}

export { ASTERISMS };
