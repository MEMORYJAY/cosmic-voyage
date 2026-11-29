import * as THREE from "three";
import { makeGlowTexture, clamp, TAU, smoothstep } from "./util.js";

/* ==================================================================
 *  空间站：国际空间站 / 中国天宫
 *  设计尺度约 12 单位，整体缩小到真实观感后绕地球运行；
 *  点进去可「拆解」查看各舱段，模块可点击查看介绍。
 * ================================================================== */

const WHITE = 0xe6e8ec;
const GRAY = 0xb9bec7;
const GOLD = 0xd3a44a;
const PANEL = 0x24365e;

const STATION_SCALE = 0.06;

const STATIONS = [
  {
    id: "iss",
    zh: "国际空间站",
    en: "International Space Station",
    orbitR: 2.15,
    periodMin: 92.7,
    incl: 51.6,
    phase: 0.4,
    desc:
      "人类在近地轨道上建造的最大结构，1998 年开始组装、2011 年建成，飞行高度约 400 km，每 92.7 分钟绕地球一圈，速度 7.66 km/s。它由 16 个国家合作，是微重力科学与长期载人航天的核心平台。",
    rows: [
      ["发射组装", "1998–2011"], ["轨道高度", "约 400 km"], ["绕地周期", "92.7 分钟"],
      ["质量", "约 420 吨"], ["翼展", "109 m"], ["常驻人数", "6–7 人"],
    ],
    tags: ["载人空间站", "微重力实验", "国际合作", "近地轨道"],
    modules: [
      { id: "truss", zh: "桁架结构", en: "Integrated Truss", role: "全长 109 m 的主骨架，托着太阳能翼与散热器。", pos: [0, 0, 0], explode: [0, 0, 0] },
      { id: "arrays", zh: "太阳能翼", en: "Solar Arrays", role: "8 块翼板，总功率约 120 kW，为整站供电。", pos: [0, 0, 0], explode: [0, 0, 0] },
      { id: "zarya", zh: "曙光号", en: "Zarya", role: "1998 年发射的第一个舱段，提供初期电源、推进与姿态控制。", pos: [0, 0, 2.6], explode: [0, 0, 2.2] },
      { id: "zvezda", zh: "星辰号", en: "Zvezda", role: "俄罗斯服务舱，包含生活区、生命保障与轨道推进系统。", pos: [0, 0, 0.6], explode: [0, 0, -2.2] },
      { id: "destiny", zh: "命运号", en: "Destiny", role: "美国主实验舱，装有 24 个标准实验机柜，微重力研究核心。", pos: [0, 0, 6.4], explode: [0, 0, 2.4] },
      { id: "harmony", zh: "和谐号", en: "Harmony", role: "节点舱，连接美国、欧洲、日本实验舱与生命支持系统。", pos: [0, 0, 8.6], explode: [0, 0, 4.2] },
      { id: "columbus", zh: "哥伦布号", en: "Columbus", role: "欧空局实验舱，负责材料科学、流体物理与地球观测。", pos: [1.45, 0, 7.6], explode: [2.2, 0, 0] },
      { id: "kibo", zh: "希望号", en: "Kibo", role: "日本实验舱，带有暴露平台与小型机械臂，可做舱外实验。", pos: [-1.55, 0, 7.6], explode: [-2.4, 0, 0] },
      { id: "tranquility", zh: "宁静号", en: "Tranquility", role: "生命支持与居住舱，配套 7 窗的穹顶观测舱。", pos: [0, 0, 9.4], explode: [0, 0, 6.0] },
      { id: "cupola", zh: "穹顶舱", en: "Cupola", role: "7 扇舷窗的全景观测舱，用于机械臂操作与拍摄地球。", pos: [0, -0.85, 9.4], explode: [0, -2.2, 6.0] },
      { id: "radiator", zh: "散热器", en: "Radiators", role: "把舱内设备产生的热量辐射到太空，共 3 组大型白色板。", pos: [0, 0, -1.7], explode: [0, 0, -4.4] },
      { id: "docked", zh: "对接飞船", en: "Docked Vehicles", role: "停靠的载人龙飞船与联盟号，负责运送航天员轮换。", pos: [0, 0, 10.6], explode: [0, 0, 8.0] },
      { id: "arm", zh: "加拿大臂 2", en: "Canadarm2", role: "17 米长的机械臂，能像尺蠖一样在桁架上爬行，用于抓取货运飞船与辅助航天员出舱。", pos: [2.6, 1.4, 0], explode: [2.2, 3.4, 0] },
      { id: "antenna", zh: "通信天线", en: "Ku-band Antenna", role: "Ku 波段高增益天线，负责把科学数据高速传回地面。", pos: [-3.2, 0.9, 0.2], explode: [-3.4, 2.2, 0] },
    ],
  },
  {
    id: "tiangong",
    zh: "中国空间站 · 天宫",
    en: "Tiangong Space Station",
    orbitR: 2.02,
    periodMin: 90.0,
    incl: 41.5,
    phase: 2.2,
    desc:
      "中国自主建造的常驻空间站，2022 年底完成「T」字基本构型：天和核心舱居中，问天、梦天两个实验舱分列两侧。轨道高度约 400 km，可长期驻留 3 名航天员（轮换时 6 名）。",
    rows: [
      ["发射组装", "2021–2022"], ["轨道高度", "约 400 km"], ["绕地周期", "90 分钟"],
      ["构型", "T 字基本构型"], ["常驻人数", "3 人（轮换 6 人）"], ["舱段", "天和 + 问天 + 梦天"],
    ],
    tags: ["载人空间站", "T 字构型", "中国航天", "近地轨道"],
    modules: [
      { id: "tianhe", zh: "天和核心舱", en: "Tianhe Core Module", role: "空间站的管理与控制中心，含生活区、节点舱与出舱口。", pos: [0, 0, 0], explode: [0, 0, 0] },
      { id: "wentian", zh: "问天实验舱", en: "Wentian Lab", role: "生命科学实验舱，配置备份气闸舱与大型柔性太阳翼。", pos: [-2.6, 0, -0.4], explode: [-3.4, 0, 0] },
      { id: "mengtian", zh: "梦天实验舱", en: "Mengtian Lab", role: "微重力科学实验舱，带货物气闸舱，可把实验设备送舱外。", pos: [2.6, 0, -0.4], explode: [3.4, 0, 0] },
      { id: "wings", zh: "柔性太阳翼", en: "Flexible Solar Wings", role: "四组柔性太阳翼，发电功率约 100 kW，供电能力国际领先。", pos: [0, 0, 0], explode: [0, 0, 0] },
      { id: "arm", zh: "机械臂", en: "Robotic Arm", role: "10 米长的七自由度机械臂，可爬行、抓取舱段与辅助出舱。", pos: [1.1, 0.9, 1.2], explode: [0, 2.6, 2.6] },
      { id: "dock", zh: "对接端口", en: "Docking Ports", role: "用于神舟载人飞船与天舟货运飞船的停靠。", pos: [0, 0, 3.4], explode: [0, 0, 4.4] },
      { id: "shenzhou", zh: "神舟飞船", en: "Shenzhou", role: "载人飞船，运送 3 名航天员往返地面与空间站，通常对接在前向端口。", pos: [0, 0, 6.0], explode: [0, 0, 7.5] },
      { id: "tianzhou", zh: "天舟货运飞船", en: "Tianzhou Cargo", role: "货运飞船，为空间站运送推进剂、实验设备与生活物资。", pos: [0, 0, -5.2], explode: [0, 0, -7.5] },
    ],
  },
  {
    id: "hubble",
    zh: "哈勃空间望远镜",
    en: "Hubble Space Telescope",
    orbitR: 2.06,
    periodMin: 95.4,
    incl: 28.5,
    phase: 4.1,
    scale: 0.2,
    desc:
      "1990 年发射，在约 540 km 的轨道上运行。它以 2.4 米口径的主镜观测紫外到近红外波段，30 多年里拍下了宇宙膨胀、星系演化与恒星诞生的决定性证据。",
    rows: [
      ["发射", "1990 年 4 月"], ["轨道高度", "约 540 km"], ["主镜口径", "2.4 m"],
      ["绕地周期", "95 分钟"], ["质量", "11 吨"], ["服役", "仍在运行"],
    ],
    tags: ["空间望远镜", "光学观测", "NASA/ESA"],
    modules: [
      { id: "tube", zh: "主镜筒", en: "Optical Tube", role: "2.4 米口径反射镜所在的镜筒，机身主体。", pos: [0, 0, 0], explode: [0, 0, 0] },
      { id: "panels", zh: "太阳能板", en: "Solar Panels", role: "两片可收放的太阳翼，为望远镜与仪器供电。", pos: [0, 0, 0], explode: [0, 0, 0] },
      { id: "instruments", zh: "科学仪器舱", en: "Instruments", role: "广域相机、光谱仪等仪器的安装位置，航天员曾多次在轨维修。", pos: [0, -0.9, -0.6], explode: [0, -2.0, -1.6] },
    ],
  },
  {
    id: "jwst",
    zh: "詹姆斯·韦布空间望远镜",
    en: "James Webb Space Telescope",
    orbitR: 9.5,
    periodMin: 525600,
    incl: 0,
    phase: 2.6,
    scale: 0.34,
    desc:
      "2021 年发射，工作在地球背阳侧的日地第二拉格朗日点（L2），距地球约 150 万公里。6.5 米口径的拼接主镜与网球场地大小的五层遮阳帆，让它能观测宇宙最早期的星系。",
    rows: [
      ["发射", "2021 年 12 月"], ["位置", "日地 L2"], ["距地球", "约 150 万 km"],
      ["主镜口径", "6.5 m"], ["遮阳帆", "约 21 × 14 m"], ["工作波段", "红外"],
    ],
    tags: ["空间望远镜", "红外观测", "L2 轨道"],
    modules: [
      { id: "mirror", zh: "拼接主镜", en: "Primary Mirror", role: "18 块六边形镀金铍镜拼成，口径 6.5 米，收集红外光。", pos: [0, 0.55, 0], explode: [0, 2.2, 0] },
      { id: "sunshield", zh: "五层遮阳帆", en: "Sunshield", role: "把来自太阳、地球与月球的辐射挡在外面，让仪器保持在 −233 °C。", pos: [0, -0.3, 0], explode: [0, -2.4, 0] },
      { id: "instruments", zh: "科学仪器舱", en: "Integrated Science", role: "近红外相机、光谱仪与中红外仪器，负责成像与光谱分析。", pos: [0, 0.15, 0.3], explode: [0, 0, 2.4] },
    ],
  },
];

function mat(color, rough = 0.6, metal = 0.35) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function cyl(r, len, color, axis = "z") {
  const geo = new THREE.CylinderGeometry(r, r, len, 20, 1);
  const m = new THREE.Mesh(geo, mat(color));
  if (axis === "z") m.rotation.x = Math.PI / 2;
  if (axis === "x") m.rotation.z = Math.PI / 2;
  return m;
}

function box(w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts.rough ?? 0.55, opts.metal ?? 0.4));
  return m;
}

/* ---------------- 哈勃空间望远镜 ---------------- */
function buildHubble() {
  const g = new THREE.Group();
  const parts = new Map();
  const add = (id, obj, pos = [0, 0, 0]) => {
    obj.position.set(pos[0], pos[1], pos[2]);
    g.add(obj);
    if (!parts.has(id)) parts.set(id, []);
    parts.get(id).push(obj);
    return obj;
  };
  // 镜筒
  add("tube", cyl(0.75, 4.2, 0xd8dce4, "z"));
  add("tube", cyl(0.6, 0.5, 0x9aa2ae, "z"), [0, 0, 2.3]);
  add("tube", new THREE.Mesh(new THREE.SphereGeometry(0.78, 18, 12), mat(0xd8dce4)), [0, 0, -2.2]);
  // 太阳能板
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x2a3c62, roughness: 0.35, metalness: 0.6,
    emissive: new THREE.Color(0x16233f), emissiveIntensity: 0.25,
  });
  for (const x of [-1.5, 1.5]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 2.2), panelMat);
    p.position.set(x, -0.1, -0.4);
    add("panels", p, [x, -0.1, -0.4]);
  }
  // 仪器舱
  add("instruments", box(1.4, 1.0, 1.2, GRAY), [0, -0.9, -0.6]);
  return { group: g, parts };
}

/* ---------------- 詹姆斯·韦布空间望远镜 ---------------- */
function buildJWST() {
  const g = new THREE.Group();
  const parts = new Map();
  const add = (id, obj, pos = [0, 0, 0]) => {
    obj.position.set(pos[0], pos[1], pos[2]);
    g.add(obj);
    if (!parts.has(id)) parts.set(id, []);
    parts.get(id).push(obj);
    return obj;
  };
  // 遮阳帆：五层菱形膜
  for (let i = 0; i < 5; i++) {
    const shield = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4 - i * 0.1, 2.2 - i * 0.06),
      new THREE.MeshStandardMaterial({
        color: 0xc9b48a, roughness: 0.35, metalness: 0.7,
        transparent: true, opacity: 0.92, side: THREE.DoubleSide,
      })
    );
    shield.rotation.x = -Math.PI / 2;
    shield.position.set(0, -0.15 - i * 0.06, 0);
    add("sunshield", shield, [0, -0.15 - i * 0.06, 0]);
  }
  // 主镜：18 块六边形拼成
  const mirrorMat = new THREE.MeshStandardMaterial({
    color: 0xd8c48a, roughness: 0.2, metalness: 0.9,
    emissive: new THREE.Color(0x2a2410), emissiveIntensity: 0.3,
  });
  const hexGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.06, 6);
  const positions = [[0, 0], [0.55, 0], [-0.55, 0], [0.28, 0.48], [-0.28, 0.48], [0.28, -0.48], [-0.28, -0.48]];
  for (const [x, z] of positions) {
    const hex = new THREE.Mesh(hexGeo, mirrorMat);
    hex.position.set(x, 0.55, z);
    add("mirror", hex, [x, 0.55, z]);
  }
  // 副镜支架
  add("mirror", box(0.08, 1.1, 0.08, GRAY), [0, 1.2, 0]);
  add("mirror", box(0.5, 0.06, 0.5, 0xbfc6d0), [0, 1.7, 0]);
  // 科学仪器舱
  add("instruments", box(0.9, 0.5, 0.7, GRAY), [0, 0.15, 0.3]);
  return { group: g, parts };
}

/* ---------------- 国际空间站模型 ---------------- */
function buildISS() {
  const g = new THREE.Group();
  const parts = new Map();
  const add = (id, obj, pos = [0, 0, 0]) => {
    obj.position.set(pos[0], pos[1], pos[2]);
    g.add(obj);
    if (!parts.has(id)) parts.set(id, []);
    parts.get(id).push(obj);
    return obj;
  };

  // 桁架
  const truss = box(12, 0.34, 0.34, GRAY);
  add("truss", truss, [0, 0, 0]);
  for (const x of [-6, -2, 2, 6]) {
    add("truss", box(0.14, 0.5, 0.5, GRAY), [x, 0, 0]);
  }

  // 太阳能翼：4 组，上下展开
  const panelGeo = new THREE.BoxGeometry(0.08, 5.2, 2.6);
  const panelMat = new THREE.MeshStandardMaterial({
    color: PANEL, roughness: 0.35, metalness: 0.6,
    emissive: new THREE.Color(0x16233f), emissiveIntensity: 0.25,
  });
  for (const x of [-7.2, -4.8, 4.8, 7.2]) {
    for (const y of [3.1, -3.1]) {
      const p = new THREE.Mesh(panelGeo, panelMat);
      p.position.set(x, y, 0);
      add("arrays", p, [x, y, 0]);
    }
    add("truss", box(0.16, 0.9, 0.16, GRAY), [x, 0, 0]);
  }

  // 散热器
  for (const x of [-2.4, 0, 2.4]) {
    const r = box(1.5, 0.06, 2.0, 0xf0f2f5, { metal: 0.2 });
    r.position.set(x, 0.45, -1.7);
    add("radiator", r, [x, 0.45, -1.7]);
  }

  // 舱段
  add("zvezda", cyl(0.62, 2.8, WHITE), [0, 0, 0.7]);
  add("zvezda", cyl(0.5, 1.0, WHITE, "z"), [0, 0, -0.9]);
  add("zarya", cyl(0.55, 2.4, WHITE), [0, 0, 2.5]);
  add("destiny", cyl(0.62, 3.0, WHITE), [0, 0, 5.2]);
  add("harmony", cyl(0.58, 2.0, WHITE), [0, 0, 7.8]);
  add("columbus", cyl(0.52, 2.2, WHITE), [1.45, 0, 7.2]);
  add("kibo", cyl(0.58, 2.6, WHITE), [-1.6, 0, 7.2]);
  add("kibo", box(0.9, 0.9, 1.2, WHITE), [-1.6, 0.85, 7.2]);
  add("tranquility", cyl(0.5, 1.6, WHITE), [0, 0, 9.6]);
  add("cupola", new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12, 0, TAU, 0, Math.PI / 2), mat(0xcfd6e2, 0.3, 0.5)), [0, -0.62, 9.6]);

  // 对接飞船
  add("docked", cyl(0.42, 1.6, 0xf2f1ea), [0, 0, 10.9]);
  add("docked", cyl(0.32, 0.9, 0xf2f1ea, "z"), [0, 0, 12.0]);
  add("docked", cyl(0.36, 1.4, GOLD), [0, 0, -2.1]);

  // 加拿大臂 2（分段折线）
  const armMat = mat(0xe4e8ee, 0.5, 0.5);
  const armSeg = [
    [2.2, 0.55, 0.0, 0.3],
    [2.9, 1.25, 0.0, -0.7],
    [2.6, 1.95, 0.0, 1.1],
    [3.2, 2.6, 0.0, -0.6],
  ];
  for (const [x, y, z, rot] of armSeg) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.5, 10), armMat);
    seg.rotation.z = rot;
    add("arm", seg, [x, y, z]);
  }
  add("arm", box(0.5, 0.3, 0.4, 0xd8dde5), [3.7, 2.5, 0]);

  // Ku 波段通信天线
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 10, 0, TAU, 0, Math.PI / 3), mat(0xf0f2f5, 0.4, 0.3));
  dish.rotation.x = Math.PI * 0.5;
  add("antenna", dish, [-3.2, 0.9, 0.2]);
  add("antenna", box(0.14, 0.8, 0.14, GRAY), [-3.2, 0.35, 0.2]);

  // 桁架上的设备与扶手
  for (const x of [-5.4, -3.6, -1.8, 1.8, 3.6, 5.4]) {
    add("truss", box(0.5, 0.22, 0.62, 0xd2d7df), [x, 0.32, 0]);
  }

  return { group: g, parts };
}

/* ---------------- 天宫模型 ---------------- */
function buildTiangong() {
  const g = new THREE.Group();
  const parts = new Map();
  const add = (id, obj, pos = [0, 0, 0]) => {
    obj.position.set(pos[0], pos[1], pos[2]);
    g.add(obj);
    if (!parts.has(id)) parts.set(id, []);
    parts.get(id).push(obj);
    return obj;
  };

  // 天和核心舱
  add("tianhe", cyl(0.78, 5.2, WHITE), [0, 0, 0]);
  add("tianhe", cyl(0.62, 1.4, GRAY), [0, 0, 3.0]);
  add("tianhe", new THREE.Mesh(new THREE.SphereGeometry(0.8, 20, 14), mat(WHITE)), [0, 0, 0]);

  // 两侧实验舱
  add("wentian", cyl(0.66, 3.6, WHITE, "x"), [-3.1, 0, 0.2]);
  add("mengtian", cyl(0.66, 3.6, WHITE, "x"), [3.1, 0, 0.2]);
  add("wentian", box(1.2, 1.4, 1.4, WHITE), [-4.6, 0, 0.2]);
  add("mengtian", box(1.2, 1.4, 1.4, WHITE), [4.6, 0, 0.2]);

  // 柔性太阳翼
  const wingGeo = new THREE.BoxGeometry(0.06, 4.6, 2.4);
  const wingMat = new THREE.MeshStandardMaterial({
    color: PANEL, roughness: 0.3, metalness: 0.6,
    emissive: new THREE.Color(0x16233f), emissiveIntensity: 0.28,
  });
  for (const x of [-7.4, -5.9, 5.9, 7.4]) {
    for (const y of [2.8, -2.8]) {
      const w = new THREE.Mesh(wingGeo, wingMat);
      w.position.set(x, y, 0.2);
      add("wings", w, [x, y, 0.2]);
    }
  }

  // 机械臂（分段）
  const armMat = mat(0xd9dde4, 0.5, 0.6);
  let px = 0.8, py = 1.0, pz = 0.6;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.5, 10), armMat);
    seg.rotation.z = Math.PI / 2.6;
    seg.position.set(px + i * 0.9, py + i * 0.5, pz);
    add("arm", seg, [px + i * 0.9, py + i * 0.5, pz]);
  }

  // 对接端口
  add("dock", cyl(0.4, 1.0, GRAY), [0, 0, 3.9]);
  add("dock", cyl(0.34, 0.9, GOLD, "z"), [0, 0, -3.3]);

  // 神舟飞船（前向对接口）
  add("shenzhou", cyl(0.5, 1.6, 0xf2f1ea), [0, 0, 5.2]);
  add("shenzhou", cyl(0.42, 1.0, 0xf2f1ea, "z"), [0, 0, 6.3]);
  add("shenzhou", cyl(0.28, 0.8, GOLD, "z"), [0, 0, 7.0]);

  // 天舟货运飞船（后向）
  add("tianzhou", cyl(0.55, 1.9, 0xdfe4ea), [0, 0, -4.6]);
  add("tianzhou", box(0.9, 1.4, 1.2, 0xd6dbe2), [0, 0, -5.8]);

  // 实验舱端部细节
  add("wentian", cyl(0.5, 0.6, GRAY, "x"), [-5.0, 0, 0.2]);
  add("mengtian", cyl(0.5, 0.6, GRAY, "x"), [5.0, 0, 0.2]);

  return { group: g, parts };
}

export function createStations(parent) {
  const root = new THREE.Group();
  root.name = "stations";
  parent.add(root);
  const list = [];
  const disposables = [];

  const glowTex = makeGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.22, "rgba(200,230,255,0.5)"],
    [0.55, "rgba(140,190,255,0.12)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  disposables.push(glowTex);

  for (const cfg of STATIONS) {
    const built = cfg.id === "iss" ? buildISS() : cfg.id === "tiangong" ? buildTiangong() : cfg.id === "hubble" ? buildHubble() : buildJWST();
    const pivot = new THREE.Group();
    pivot.rotation.x = (cfg.incl || 0) * Math.PI / 180;
    pivot.rotation.y = cfg.phase || 0;
    root.add(pivot);

    const holder = new THREE.Group();
    holder.position.x = cfg.orbitR;
    pivot.add(holder);

    const model = built.group;
    model.scale.setScalar(STATION_SCALE * (cfg.scale || 1));
    model.rotation.set(0.18, 0.5, Math.PI / 2); // 让舱段沿轨道切线方向，并略微倾斜便于观察
    holder.add(model);
    model.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(model);
    const worldRadius = bbox.getBoundingSphere(new THREE.Sphere()).radius || 0.4;

    // 光点（远景可见）
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xbfe0ff, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(0.22);
    holder.add(glow);
    disposables.push(glow.material);

    // 记录每个模块的初始位置，供拆解动画使用
    const modules = cfg.modules.map((m) => ({
      data: m,
      meshes: built.parts.get(m.id) || [],
      home: new THREE.Vector3(...m.pos),
      explode: new THREE.Vector3(...m.explode),
    }));

    const rec = {
      cfg, pivot, holder, model, glow, modules, worldRadius,
      periodDays: cfg.periodMin / 1440,
      angle: 0,
      exploded: false,
      explodeT: 0,
      visible: true,
    };
    list.push(rec);
  }

  /* ---------------- 动画 ---------------- */
  function update(dt, camera) {
    for (const rec of list) {
      // LOD：远景只画光点，近景才渲染细节模型
      if (camera) {
        const d = camera.position.distanceTo(rec.holder.getWorldPosition(tmpWorld));
        const near = d < 60;
        rec.model.visible = near;
      }
      if (!rec.frozen) rec.angle += (dt / 86400) * (TAU / rec.periodDays) * 6; // 加速自转，便于观察
      rec.pivot.rotation.y = rec.cfg.phase + rec.angle;
      // 拆解动画
      const target = rec.exploded ? 1 : 0;
      rec.explodeT += (target - rec.explodeT) * Math.min(1, dt * 5);
      for (const m of rec.modules) {
        const p = rec.explodeT;
        for (const mesh of m.meshes) {
          if (!mesh.userData.home) mesh.userData.home = mesh.position.clone();
          mesh.position.copy(mesh.userData.home).addScaledVector(m.explode, p * 0.5);
        }
      }
      // 光点随距离
      rec.glow.material.opacity = 0.55 + Math.sin(performance.now() * 0.001 + rec.cfg.phase) * 0.15;
    }
  }

  function setFrozen(id, on) {
    const rec = list.find((r) => r.cfg.id === id);
    if (rec) rec.frozen = on;
  }

  function setExploded(id, on) {
    const rec = list.find((r) => r.cfg.id === id);
    if (rec) rec.exploded = on;
  }

  function getInfo(stationId, moduleId) {
    const rec = list.find((r) => r.cfg.id === stationId);
    if (!rec) return null;
    if (!moduleId) {
      const c = rec.cfg;
      return {
        id: c.id, zh: c.zh, en: c.en, type: "station",
        kicker: "空间站 · SPACE STATION",
        color: "#9fd0ff", swatch: "#bfe0ff",
        desc: c.desc, rows: c.rows, tags: c.tags,
      };
    }
    const m = rec.modules.find((x) => x.data.id === moduleId);
    if (!m) return null;
    return {
      id: m.data.id, zh: m.data.zh, en: m.data.en, type: "module",
      kicker: "空间站模块 · MODULE",
      color: "#9fd0ff", swatch: "#bfe0ff",
      desc: m.data.role,
      rows: [["所属", rec.cfg.zh], ["模块", m.data.en]],
      tags: ["人造结构", rec.cfg.zh],
    };
  }

  /* 世界坐标下某个模块的位置（用于标签） */
  function moduleWorldPositions(stationId, out = []) {
    out.length = 0;
    const rec = list.find((r) => r.cfg.id === stationId);
    if (!rec) return out;
    for (const m of rec.modules) {
      if (!m.meshes.length) continue;
      const v = new THREE.Vector3();
      m.meshes[0].getWorldPosition(v);
      out.push({ id: m.data.id, zh: m.data.zh, pos: v });
    }
    return out;
  }

  function stationWorldPos(stationId) {
    const rec = list.find((r) => r.cfg.id === stationId);
    if (!rec) return null;
    return rec.holder.getWorldPosition(new THREE.Vector3());
  }

  const tmpWorld = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  function pick(ndcX, ndcY, camera) {
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const targets = [];
    for (const rec of list) targets.push(...rec.model.children);
    const hits = ray.intersectObjects(targets, true);
    if (!hits.length) return null;
    // 找到命中的模块
    for (const rec of list) {
      for (const m of rec.modules) {
        for (const mesh of m.meshes) {
          if (mesh === hits[0].object || mesh.children?.includes(hits[0].object)) {
            return { station: rec.cfg.id, module: m.data.id };
          }
        }
      }
    }
    return null;
  }

  return {
    root, list, update, setExploded, setFrozen, getInfo, pick,
    stationWorldPos, moduleWorldPositions,
    setVisible(on) { root.visible = on; },
    setQuality(preset) {
      const low = preset.key === "ultra" || preset.key === "low";
      for (const rec of list) rec.glow.visible = !low;
    },
    dispose() { for (const d of disposables) d.dispose && d.dispose(); },
  };
}

export { STATION_SCALE, STATIONS };
