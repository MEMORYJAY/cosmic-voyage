# 素材与数据来源 / Credits

本项目代码以 MIT 协议开源（见 [LICENSE](LICENSE)）。
下面的第三方素材与数据遵循各自的原始许可，二次分发时请保留署名。

## 贴图

- **行星、太阳、银河系贴图**：[Solar System Scope](https://www.solarsystemscope.com/textures/)
  - 许可：**CC BY 4.0**
  - 已重新编码为 WebP 并内联进 `js/assets.js`

## 天文数据

| 内容 | 来源 | 说明 |
| --- | --- | --- |
| 恒星位置与星等 | 依巴谷星表（Hipparcos） | J2000 坐标，未做岁差改正 |
| 88 星座连线与名称 | 国际天文学联合会（IAU） | 公开星座边界与连线 |
| 行星轨道与物理参数 | NASA JPL Planetary Fact Sheet | 公开数据 |
| 行星位置 | [VSOP87D](https://ftp.imcce.fr/pub/ephem/planets/vsop87/)（IMCCE） | 截断至 10,720 项，误差 < 0.1″ |
| 月球位置 | Meeus《Astronomical Algorithms》第 47 章 | ELP2000 截断级数 |
| 彗星轨道根数 | JPL Small-Body Database / MPC | 哈雷、67P、海尔-波普 |
| 探测器星历 | [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/)（经公开镜像导出） | 旅行者 1/2，1977–2019 采样 |

## 引擎与工具

- [three.js](https://threejs.org/) r160 — MIT，本地内联于 `vendor/`
- [esbuild](https://esbuild.github.io/) — MIT，仅构建时使用

## 致谢

- Jean Meeus《Astronomical Algorithms》—— 月球与日月食算法
- IMCCE（巴黎天文台）—— VSOP87 官方数据
- Solar System Scope —— 高质量行星贴图
