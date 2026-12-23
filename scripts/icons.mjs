// Draws the app icons (the hat of names on the game-box lid) and writes them to public/icons/.
// Usage: node scripts/icons.mjs [outDir]. Rerun after changing the art; the PNGs are committed.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2] || "public/icons";

// the hat from client/src/ui.ts (viewBox 0 0 220 190)
const HAT = `
  <path d="M54 26Q110 12 166 26L156 146Q110 158 64 146Z" fill="#3b2314"/>
  <path d="M62 104Q110 114 158 104L157 118Q110 128 63 118Z" fill="#e2572b"/>
  <path d="M63 118Q110 128 157 118L156 132Q110 142 64 132Z" fill="#f29a24"/>
  <path d="M64 132Q110 142 156 132L156 146Q110 156 64 146Z" fill="#f6c63c"/>
  <path d="M8 158Q110 128 212 158Q214 182 110 184Q6 182 8 158Z" fill="#3b2314"/>
  <path d="M70 34Q110 26 150 34" stroke="rgba(255,246,223,.22)" stroke-width="5" fill="none" stroke-linecap="round"/>`;
const SILHOUETTE = `
  <path d="M54 26Q110 12 166 26L156 146Q110 158 64 146Z" fill="#fff"/>
  <path d="M8 158Q110 128 212 158Q214 182 110 184Q6 182 8 158Z" fill="#fff"/>`;

/** The lid: cream, four racing stripes across, the hat on top. `hatW` is the hat's width
 *  as a share of the icon; the maskable one keeps it inside the 80% safe circle. */
const icon = (hatW, { round = false } = {}) => {
  const S = 512, w = S * hatW, k = w / 220, h = 190 * k;
  const x = (S - w) / 2, y = (S - h) / 2 + 8;
  // the landing page's lid: four flat stripes behind the hat, from its crown to below the brim
  const sh = h * 0.17, sy = y + h * 0.28;
  const stripe = (i, c) => `<rect x="0" y="${sy + i * sh}" width="${S}" height="${sh + 0.5}" fill="${c}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
  ${round ? `<clipPath id="r"><rect width="${S}" height="${S}" rx="${S * 0.22}"/></clipPath>` : ""}
  <g ${round ? 'clip-path="url(#r)"' : ""}>
    <rect width="${S}" height="${S}" fill="#f4e7c8"/>
    <g>${stripe(0, "#e2572b")}${stripe(1, "#f29a24")}${stripe(2, "#f6c63c")}${stripe(3, "#2f8f83")}</g>
    <g transform="translate(${x + 8 * k / 1.4} ${y + 9 * k / 1.4}) scale(${k})" opacity=".22">${HAT.replace(/fill="#[0-9a-f]+"/g, 'fill="#3b2314"')}</g>
    <g transform="translate(${x} ${y}) scale(${k})">${HAT}</g>
  </g>
</svg>`;
};
const badge = () => {
  const S = 96, w = S * 0.9, k = w / 220, h = 190 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}"><g transform="translate(${(S - w) / 2} ${(S - h) / 2}) scale(${k})">${SILHOUETTE}</g></svg>`;
};

const files = [
  ["icon-192.png", icon(0.66), 192],
  ["icon-512.png", icon(0.66), 512],
  ["maskable-512.png", icon(0.52), 512],
  ["maskable-192.png", icon(0.52), 192],
  ["apple-touch-icon.png", icon(0.6), 180], // iOS rounds the corners itself and wants no transparency
  ["favicon-32.png", icon(0.8, { round: true }), 32],
  ["badge-96.png", badge(), 96], // Android status bar: white on transparent
  ["AppIcon-512@2x.png", icon(0.6), 1024], // the iOS app (ios/): square, opaque, iOS rounds it
];
const dest = (name) => (name.startsWith("AppIcon") ? `ios/App/App/Assets.xcassets/AppIcon.appiconset/${name}` : `${OUT}/${name}`);

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/icon.svg`, icon(0.8, { round: true }));
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, svg, px] of files) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${px}px;height:${px}px;display:block}</style>${svg}`);
  await writeFile(dest(name), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } }));
  console.log("wrote", dest(name));
}

// ---------- the Apple TV app (tvos/): a wide icon in two layers, so the hat floats over the lid ----------
const TV = "tvos/GameNightTV/Assets.xcassets";
const wide = (W, H, part) => {
  const h = H * 0.62, k = h / 190, w = 220 * k, x = (W - w) / 2, y = (H - h) / 2, sh = h * 0.17, sy = y + h * 0.28;
  const lid = `<rect width="${W}" height="${H}" fill="#f4e7c8"/>${["#e2572b", "#f29a24", "#f6c63c", "#2f8f83"].map((c, i) => `<rect y="${sy + i * sh}" width="${W}" height="${sh + 0.5}" fill="${c}"/>`).join("")}`;
  const top = `<g transform="translate(${x} ${y}) scale(${k})">${HAT}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${part === "front" ? "" : lid}${part === "back" ? "" : top}</svg>`;
};
const json = async (dir, body) => {
  await mkdir(`${TV}/${dir}`, { recursive: true });
  await writeFile(`${TV}/${dir}/Contents.json`, JSON.stringify({ ...body, info: { author: "xcode", version: 1 } }, null, 2) + "\n");
};
/** An image set: the drawing at each scale. */
const imageset = async (dir, W, H, part, scales) => {
  await json(dir, { images: scales.map((x) => ({ idiom: "tv", scale: `${x}x`, filename: `${x}x.png` })) });
  for (const x of scales) {
    const [w, h] = [W * x, H * x];
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${w}px;height:${h}px;display:block}</style>${wide(W, H, part)}`);
    await writeFile(`${TV}/${dir}/${x}x.png`, await page.screenshot({ omitBackground: true }));
  }
};
const BRAND = "App Icon & Top Shelf Image.brandassets";
await json("", {});
await json(BRAND, {
  assets: [
    { filename: "App Icon.imagestack", idiom: "tv", role: "primary-app-icon", size: "400x240" },
    { filename: "App Icon - App Store.imagestack", idiom: "tv", role: "primary-app-icon", size: "1280x768" },
    { filename: "Top Shelf Image Wide.imageset", idiom: "tv", role: "top-shelf-image-wide", size: "2320x720" },
    { filename: "Top Shelf Image.imageset", idiom: "tv", role: "top-shelf-image", size: "1920x720" },
  ],
});
for (const [name, W, H, scales] of [["App Icon", 400, 240, [1, 2]], ["App Icon - App Store", 1280, 768, [1]]]) {
  const stack = `${BRAND}/${name}.imagestack`;
  await json(stack, { layers: [{ filename: "Front.imagestacklayer" }, { filename: "Back.imagestacklayer" }] });
  for (const layer of ["Front", "Back"]) {
    await json(`${stack}/${layer}.imagestacklayer`, {});
    await imageset(`${stack}/${layer}.imagestacklayer/Content.imageset`, W, H, layer.toLowerCase(), scales);
  }
}
await imageset(`${BRAND}/Top Shelf Image Wide.imageset`, 2320, 720, "all", [1]);
await imageset(`${BRAND}/Top Shelf Image.imageset`, 1920, 720, "all", [1]);
console.log("wrote", TV);
await browser.close();
