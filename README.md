# 漫游宇宙 · Cosmic Voyage

一个纯前端的 3D 宇宙漫游：从太阳系的每一颗行星，到银河系、本星系群、室女座星系团，
再到 5.2 亿光年外的拉尼亚凯亚超星系团，全部跑在浏览器里。零后端、零构建依赖、可离线。

**在线体验：<https://memoryjay.github.io/cosmic-voyage/>** ｜ **English:** [README.en.md](README.en.md)

![build](https://github.com/MEMORYJAY/cosmic-voyage/actions/workflows/build.yml/badge.svg)
![license](https://img.shields.io/github/license/MEMORYJAY/cosmic-voyage)

![总览](docs/overview.png)

## 能看什么

**太阳系**
- 八大行星、矮行星（冥王星、谷神星、阋神星…）、主要卫星，轨道与自转按真实数据
- 土星环、地球云层与晨昏线、大气散射边缘光
- 彗星：离子尾 + 尘埃尾，随日心距离实时变化形态
- 探测器：旅行者 1/2 号、新视野号、帕克太阳探测器，真实飞行轨迹
- 空间站：国际空间站、天宫、哈勃、韦布，可展开结构、点击查看每个舱段
- 真实比例模式，可与「压缩排版」一键对比

**星空**
- 全天 8,900 颗真实恒星（依巴谷星表），按真实亮度与色温着色
- 88 星座连线与名称，三垣二十八宿（中国星官）叠加显示
- 银河系程序化天空穹顶

**更大尺度**
- 银河系：四条旋臂、银心 Sgr A*、太阳绕银心轨道
- 本星系群：银河系、仙女座、三角座、大小麦哲伦云 + 25 个具名矮星系
- 室女座星系团：1300+ 星系、M87 与它的喷流
- 拉尼亚凯亚超星系团：纤维状结构、巨引源
- 宇宙微波背景（CMB）

**其他**
- 时间机器：默认跟随系统时间，可拖动回放 1900–2100 年，也能直接选日期
- 天体目录可收起，留出干净的视野；右上角一键全屏
- 时间轴：从大爆炸到今天，一键看宇宙演化
- 十的幂：从 1 米到 10²⁶ 米的尺度之旅（环状对比）
- 天文演示：四季成因、日食月食沙盘
- 日夜与季节、实时星等、时间倍速

## 快速开始

**方式一：单文件版（最省事）**

到 [Releases](../../releases) 下载 `宇宙漫游-单文件版.html`，双击即可。
贴图与代码全部内联，无需服务器、无需联网。

**方式二：源码版**

```bash
# 任意静态服务器都可以，例如
python -m http.server 8000
# 然后打开 http://localhost:8000
```

> 源码版使用 ES Module，浏览器的安全策略不允许 `file://` 直接加载模块，
> 所以需要通过本地服务器打开（Windows 下双击 `启动.bat` 即可）。

## 操作

- **鼠标**：拖动旋转 · 滚轮缩放 · 点击天体或标签查看资料卡
- **触屏**：单指旋转 · 双指平移/缩放 · 点击直接飞过去
- 顶部页签切换四个尺度；左上角目录可直接飞到任意天体

## 目录结构

```
├── index.html              # 入口
├── css/style.css           # 全部样式
├── js/
│   ├── main.js             # 启动、渲染循环、UI 绑定
│   ├── universe.js         # WebGL 探测与渲染器降级
│   ├── sky.js              # 星空、恒星
│   ├── solar.js            # 太阳系、行星、卫星、轨道
│   ├── comets.js           # 彗星与彗尾
│   ├── probes.js           # 探测器轨迹
│   ├── stations.js         # 空间站模型与舱段
│   ├── galaxy.js           # 银河系结构
│   ├── cosmic.js           # 本星系群 + 更大尺度入口
│   ├── largescale.js       # 室女座星系团、拉尼亚凯亚
│   ├── constellations.js   # 88 星座
│   ├── asterisms.js        # 三垣二十八宿
│   ├── exoplanets.js       # 系外行星系统
│   ├── journey.js          # 十的幂
│   ├── demo.js             # 四季 / 日食沙盘
│   ├── eclipse.js          # 月相与日月食预测
│   ├── timeline.js         # 宇宙演化时间轴
│   ├── bloom.js            # 泛光后处理
│   ├── quality.js          # 画质档位
│   ├── assets.js           # 内联贴图（构建产物）
│   └── star-catalog.js     # 星表数据（构建产物）
├── vendor/                 # 本地化的 three.js r160
├── tools/                  # 构建脚本
└── dist/                   # 单文件构建产物
```

## 构建

```bash
cd tools
npm install            # 或 pnpm install，只装 esbuild

node build.mjs         # 打包单文件版 → dist/宇宙漫游-单文件版.html
python optimize_assets.py   # 可选：把贴图重新编码为 WebP
```


## 部署到 GitHub Pages

1. 新建仓库，把本目录推上去：

   ```bash
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git branch -M main
   git push -u origin main
   ```

2. 仓库 **Settings → Pages**，Source 选 **Deploy from a branch**，分支选 `main`、目录选 `/ (root)`。
3. 等一两分钟，访问 `https://<你的用户名>.github.io/<仓库名>/`。

源码版依赖 ES Module 与 import map，Pages 走 HTTPS 静态托管，可以直接跑，无需构建。
单文件版也可以从 `dist/` 直接下载后双击打开。


## 时间机器

底部时间条上有一条独立的时间轨道：

- **默认实时同步**：打开页面即对齐你的系统时间，行星位置按真实日期计算
- **拖动滑块**：在 1900–2100 年之间任意时刻「倒带」或「快进」
- **选择日期**：右侧日期框可直接跳到某一天
- **「现在」按钮**：一键回到当前时刻
- 加速档（0.5× ~ 1000×）会从当前时刻开始演算，暂停则停在当时

行星位置由 VSOP87D 截断级数直接计算（10,720 项），与真实星历相比黄经误差 < 0.1″。
月球位置用 Meeus《Astronomical Algorithms》第 47 章的 ELP2000 截断级数，黄经误差约 0.4°，
因此月相与实际天象一致。彗星（哈雷、67P、海尔-波普）使用真实轨道根数与近日点时刻解算开普勒方程。
探测器轨迹仍为示意曲线（JPL Horizons 星历需要单独的数据通道）。


## 天文精度

| 对象 | 方法 | 误差 |
| --- | --- | --- |
| 行星 | VSOP87D 截断级数（10,720 项，IMCCE 公开数据），含岁差改正 | < 0.1 角秒 |
| 月球 | Meeus《Astronomical Algorithms》第 47 章 ELP2000 截断级数 | 黄经约 0.4°，距离约 0.1% |
| 彗星 | 真实轨道根数 + 近日点时刻，解算开普勒方程 | 与真实轨道一致（示意精度） |
| 恒星 | 依巴谷星表，J2000 坐标 | 未做岁差（26 年约 0.36°） |
| 探测器 | 旅行者 1/2 号用 JPL Horizons 星历（1977–2019 采样 + 外推）；新视野号用 PDS 官方轨迹表（2006–2028，HAE J2000）；帕克为椭圆轨道模型 | 旅行者与真实值差 < 0.5 AU，新视野号与官方值一致（2015 年冥王星 32.9 AU） |

时间轴以 J2000 为起点，支持 1900–2100 年拖动回放；行星位置随所选日期实时重算。

## 数据与素材来源

- 行星贴图：[Solar System Scope](https://www.solarsystemscope.com/textures/)，CC BY 4.0
- 恒星与星座：依巴谷星表 / IAU 88 星座
- 行星轨道与物理参数：NASA JPL Planetary Fact Sheet
- 月相与日月食：Jean Meeus《Astronomical Algorithms》简化算法
- 3D 引擎：[three.js](https://threejs.org/) r160，本地内联

## 打不开？

页面提示「无法启动 3D 渲染」时，多是浏览器的 WebGL 被关闭（或用了微信内置浏览器）。
详见 [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)。

## 许可

代码以 **MIT** 协议开源，见 [LICENSE](LICENSE)。

第三方素材与数据（行星贴图 CC BY 4.0、three.js MIT、VSOP87、依巴谷星表等）
的来源与许可见 [CREDITS.md](CREDITS.md)，二次分发时请保留署名。
