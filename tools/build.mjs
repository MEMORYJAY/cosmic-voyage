import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(".");
const out = path.join(root, "dist");

fs.mkdirSync(out, { recursive: true });

// 1) 打包 JS（three.js + 应用代码 → 单个 IIFE）
await esbuild.build({
  entryPoints: [path.join(root, "js/main.js")],
  bundle: true,
  format: "iife",
  outfile: path.join(out, "bundle.js"),
  alias: {
    three: path.join(root, "vendor/three.module.js"),
    "three/addons/controls/OrbitControls.js": path.join(root, "vendor/controls/OrbitControls.js"),
  },
  minify: true,
  target: ["chrome100", "safari15", "firefox100"],
  legalComments: "none",
  logLevel: "warning",
});
console.log("bundle ok");

const bundle = fs.readFileSync(path.join(out, "bundle.js"), "utf8");
const assets = fs.readFileSync(path.join(root, "js/assets.js"), "utf8");
const starCatalog = fs.readFileSync(path.join(root, "js/star-catalog.js"), "utf8");
const css = fs.readFileSync(path.join(root, "css/style.css"), "utf8");
let html = fs.readFileSync(path.join(root, "index.html"), "utf8");

/* 注意：替换内容里含有 $ 字符（压缩后的变量名），必须用函数形式替换，
   否则 String.replace 会把 $& / $' 当成特殊模式，把标签插进代码里。 */
const literal = (text) => () => text;

// 2) 替换 CSS 外链
html = html.replace(
  '<link rel="stylesheet" href="css/style.css" />',
  literal(`<style>\n${css}\n</style>`)
);
// 3) 去掉 importmap
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, "");
// 4) 用内联脚本替换 assets.js（含星表）+ module 入口
html = html.replace(
  '<script src="js/assets.js"></script>',
  literal(`<script>\n${assets}\n${starCatalog}\n</script>`)
);
// 星表已并入上面的内联脚本，去掉外链
html = html.replace('<script src="js/star-catalog.js"></script>\n', "");
html = html.replace('<script src="js/star-catalog.js"></script>', "");
html = html.replace(
  '<script type="module" src="js/main.js"></script>',
  literal(`<script>\n${bundle}\n</script>`)
);

// 5) 自检：不应残留外链脚本，也不应出现多余的 </script>
const leftover = (html.match(/<script[^>]*src=/g) || []).length;
const opens = (html.match(/<script/g) || []).length;
const closes = (html.match(/<\/script>/g) || []).length;
if (leftover !== 0 || opens !== closes) {
  throw new Error(`打包自检失败：外链 ${leftover} 个，<script> ${opens} 个，</script> ${closes} 个`);
}

const target = path.join(out, "宇宙漫游-单文件版.html");
fs.writeFileSync(target, html, "utf8");
fs.rmSync(path.join(out, "bundle.js"), { force: true });
console.log("wrote", target, (fs.statSync(target).size / 1048576).toFixed(2), "MB");
