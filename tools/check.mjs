import puppeteer from "puppeteer-core";
import fs from "node:fs";

const URL = process.env.URL || "http://127.0.0.1:8137/index.html";
const OUT = process.env.OUT || "shots";
fs.mkdirSync(OUT, { recursive: true });
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: "new",
  args: ["--no-sandbox", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11",
    "--window-size=1600,900", "--hide-scrollbars"],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const logs = [];
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(URL, { waitUntil: "load", timeout: 120000 });
await page.waitForFunction(() => document.querySelector("#loader").classList.contains("done"), { timeout: 120000 });
await new Promise((r) => setTimeout(r, 4500));

const shot = async (name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
};

await shot("01-overview");

await page.evaluate(() => window.__COSMOS.selectBody("earth", true));
await new Promise((r) => setTimeout(r, 2600));
await shot("02-earth");

await page.evaluate(() => window.__COSMOS.selectBody("saturn", true));
await new Promise((r) => setTimeout(r, 2400));
await shot("03-saturn");

await page.evaluate(() => window.__COSMOS.selectBody("jupiter", true));
await new Promise((r) => setTimeout(r, 2400));
await shot("04-jupiter");

await page.evaluate(() => window.__COSMOS.switchView("galaxy"));
await new Promise((r) => setTimeout(r, 5000));
await shot("05-galaxy");

await page.evaluate(() => window.__COSMOS.switchView("solar"));
await new Promise((r) => setTimeout(r, 3000));
await page.evaluate(() => {
  const { camera, controls } = window.__COSMOS;
  camera.position.set(0, 46, 108);
  controls.target.set(0, 0, 0);
});
await new Promise((r) => setTimeout(r, 900));
await shot("06-wide");

console.log("\n=== logs ===");
console.log(logs.slice(0, 40).join("\n") || "(none)");
await browser.close();
