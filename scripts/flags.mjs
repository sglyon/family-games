// Name That Flag's pictures and facts: writes public/flags/*.webp and src/games/nameflag/flags.json
// for every id in src/games/nameflag/lists.ts. Run it after changing that list; the results are
// committed. The sources are big, so they aren't dependencies of the app. Install them in a folder of
// their own and point this at it (Node 22.18 or newer, which reads the TypeScript list as is):
//   mkdir /tmp/flags && cd /tmp/flags && npm init -y && npm i --ignore-scripts sharp svg-country-flags region-flags flag-icons us-state-flags world-countries
//   node scripts/flags.mjs /tmp/flags
// Pictures: svg-country-flags and region-flags (Wikimedia Commons, public domain), which keep each
// flag's real shape. Flags that changed since are in `NEWER` below. Country facts: world-countries (ODbL).
// A picture is named after its contents, so its address doesn't give the answer away.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { FLAG_IDS, STATES } from "../src/games/nameflag/lists.ts";

const src = resolve(process.argv[2] ?? ".");
const from = createRequire(resolve(src, "x.js"));
const sharp = from("sharp");
const countries = Object.fromEntries(from("world-countries").map((c) => [c.cca2.toLowerCase(), c]));
const read = (p) => readFile(resolve(src, "node_modules", p), "utf8");
const json = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
const places = await json("../src/games/pindrop/places.json");
const states = JSON.parse(await read("us-state-flags/src/data/states.json"));

// ---------- flags that changed after the sources were made ----------

const star = (cx, cy, r, n = 5, inner = 0.382) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n - Math.PI / 2, d = i % 2 ? r * inner : r;
    return `${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;

/** Syria, 2025. */
const syria = () =>
  svg(900, 600, `<path fill="#fff" d="M0 0h900v600H0z"/><path fill="#007a3d" d="M0 0h900v200H0z"/><path d="M0 400h900v200H0z"/><g fill="#ce1126">${[225, 450, 675].map((x) => `<polygon points="${star(x, 305, 82)}"/>`).join("")}</g>`);

/** South Sudan hasn't changed, but the source's star is too big a number for the renderer. */
const southSudan = async () => (await read("svg-country-flags/svg/ss.svg")).replace(/<polygon fill="#FCDD09"[^>]*>/i, `<polygon fill="#fcdd09" transform="rotate(-90 2.887 5)" points="${star(2.887, 5, 1.6)}"/>`);

/** Minnesota, 2024. */
const minnesota = () =>
  svg(1000, 600, `<path fill="#52c9e8" d="M0 0h1000v600H0z"/><path fill="#002d5d" d="M0 0h560L398 300l162 300H0z"/><polygon fill="#fff" points="${star(208, 300, 107, 8, 0.58)}"/>`);

/** Utah, 2024. */
const utah = () => {
  const hex = (r) => Array.from({ length: 6 }, (_, i) => `${(500 + r * Math.sin((i * Math.PI) / 3)).toFixed(1)},${(300 - r * Math.cos((i * Math.PI) / 3)).toFixed(1)}`).join(" ");
  const band = (y, top, bottom, h = 33) => `<path d="M${500 - top} ${y}h${2 * top}q8 0 10 10l${bottom - top} ${h - 10}H${490 - bottom}l${bottom - top} ${10 - h}q2-10 10-10z"/>`;
  return svg(1000, 600, `<path fill="#fff" d="M0 0h1000v600H0z"/>
    <path fill="#071d49" d="M0 0h1000v240l-98-52-36 22q-18 8-36-2l-130-76-44 26L500 62l-156 94-44-26-130 76q-18 10-36 2l-36-22L0 240z"/>
    <path fill="#a6192e" d="M0 416q190-10 270 2 60 12 130 58l100 56 100-56q70-46 130-58 80-12 270-2v184H0z"/>
    <polygon fill="#fff" points="${hex(222)}"/><polygon fill="#071d49" points="${hex(198)}"/><polygon fill="none" stroke="#ffb81c" stroke-width="13" points="${hex(176)}"/>
    <g fill="#ffb81c"><path d="M446 208q14-27 54-27t54 27z"/>${band(219, 66, 72, 27)}${band(260, 82, 88, 27)}${band(297, 96, 100, 30)}<path d="M402 336h196q10 0 12 29h-98v-15h-24v15H390q2-29 12-29z"/></g>
    <polygon fill="#fff" points="${star(500, 418, 27)}"/>`);
};

/** Mississippi, 2021: the magnolia from us-state-flags (ISC), the rest drawn here. */
const mississippi = async () => {
  const art = (await read("us-state-flags/src/components/flags/FlagMS.js")).match(/__html:\s*`([\s\S]*?)`/)[1];
  const flower = [...art.matchAll(/<path[^>]*transform="translate\(([\d.]+),([\d.]+)\)"[^>]*\/>/g)].filter(([, x, y]) => +x > 90 && +x < 160 && +y > 50 && +y < 98).map(([p]) => p).join("");
  const ring = Array.from({ length: 21 }, (_, i) => {
    const a = ((i - 10) * 13.2 * Math.PI) / 180;
    return `<polygon fill="${i === 10 ? "#d59f0f" : "#fff"}" points="${star(500 + 196 * Math.sin(a), 300 - 196 * Math.cos(a), i === 10 ? 27 : 14)}"/>`;
  }).join("");
  const words = [..."IN GOD WE TRUST"].map((c, i) => {
    const a = (7 - i) * 5.9;
    return `<text x="500" y="508" transform="rotate(${a} 500 300)" text-anchor="middle" font-family="Liberation Sans, Arial, sans-serif" font-weight="700" font-size="25" fill="#fff">${c}</text>`;
  }).join("");
  return svg(1000, 600, `<path fill="#ba0c2f" d="M0 0h1000v600H0z"/><path fill="#d59f0f" d="M208 0h584v600H208z"/><path fill="#0a2240" d="M248 0h504v600H248z"/>${ring}<g transform="scale(4)">${flower}</g>${words}`);
};

const NEWER = {
  sy: syria,
  ss: southSudan,
  kg: () => read("flag-icons/flags/4x3/kg.svg"), // straight sun rays since 2023
  "us-mn": minnesota,
  "us-ut": utah,
  "us-ms": mississippi,
};

// ---------- the facts ----------

const REGION = {
  "Southeast Europe": "Southeastern Europe", "South-Eastern Asia": "Southeast Asia", "Southern Asia": "South Asia", "Eastern Asia": "East Asia", "Western Asia": "Western Asia",
  "Northern Africa": "North Africa", "Western Africa": "West Africa", "Eastern Africa": "East Africa", "Middle Africa": "Central Africa", "Southern Africa": "Southern Africa",
  Caribbean: "the Caribbean", "Australia and New Zealand": "Oceania", Melanesia: "the Pacific", Micronesia: "the Pacific", Polynesia: "the Pacific",
};
const NAME = { us: "USA", st: "São Tomé and Príncipe" };
/** Left out (null) where the capital is disputed or moving. */
const CAPITAL = { us: "Washington, D.C.", il: null, ps: null, gq: null, lk: "Sri Jayawardenepura Kotte", sz: "Mbabane", bo: "Sucre", za: "Pretoria, Cape Town and Bloemfontein", mn: "Ulaanbaatar", sm: "San Marino" };
const HOME = { "gb-eng": ["England", "London"], "gb-sct": ["Scotland", "Edinburgh"], "gb-wls": ["Wales", "Cardiff"] };

const round = (n) => Math.round(n * 100) / 100;
const facts = (id) => {
  if (HOME[id]) return { name: HOME[id][0], region: "the United Kingdom", capital: HOME[id][1], at: { "gb-eng": [-1.5, 52.6], "gb-sct": [-4.2, 56.8], "gb-wls": [-3.7, 52.3] }[id] };
  if (STATES.includes(id)) {
    const st = states.find((s) => s.abbreviation.toLowerCase() === id.slice(3));
    return { name: st.name, region: "the USA", capital: st.capital, shapes: places.find((p) => p.level === "states" && p.name === st.name).shapes };
  }
  const c = countries[id];
  const name = NAME[id] ?? c.name.common;
  const capital = id in CAPITAL ? CAPITAL[id] : c.capital[0];
  // Pin Drop's countries are the ones big enough to see on the map; the rest get a star
  const shape = places.find((p) => p.id === `country:${id.toUpperCase()}`)?.shapes ?? { xk: ["kosovo"], gl: ["304"], tw: ["158"], pr: ["630"] }[id] ?? null;
  return { name, region: REGION[c.subregion] ?? c.subregion, ...(capital && capital !== name ? { capital } : {}), ...(shape ? { shapes: shape } : { at: [round(c.latlng[1]), round(c.latlng[0])] }) };
};

// ---------- the pictures ----------

const picture = async (id) => {
  const code = id.startsWith("us-") ? `region-flags/svg/US-${id.slice(3).toUpperCase()}.svg` : `svg-country-flags/svg/${id}.svg`;
  const body = Buffer.from(await (NEWER[id]?.() ?? read(code)));
  const open = { limitInputPixels: false, unlimited: true };
  const { width, height } = await sharp(body, open).metadata();
  const density = Math.min(2400, Math.max(1, (72 * 1000) / Math.max(width, height * 1.5)));
  return sharp(body, { ...open, density }).resize(1000, 667, { fit: "inside" }).webp({ quality: 84, smartSubsample: true }).toBuffer();
};

const dir = new URL("../public/flags/", import.meta.url);
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const out = [];
let bytes = 0;
for (const id of FLAG_IDS) {
  const pic = await picture(id);
  const art = createHash("sha256").update(pic).digest("hex").slice(0, 10);
  await writeFile(new URL(`${art}.webp`, dir), pic);
  bytes += pic.length;
  out.push({ id, art, ...facts(id) });
}
await writeFile(new URL("../src/games/nameflag/flags.json", import.meta.url), `[\n${out.map((f) => JSON.stringify(f)).join(",\n")}\n]\n`);
console.log(`${out.length} flags, ${(bytes / 1e6).toFixed(1)} MB`);
