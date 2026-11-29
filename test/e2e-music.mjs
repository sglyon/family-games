// Renders every House Band loop and sting in a real browser and checks each one plays,
// doesn't clip, and sits at background level. No server needed.
//   npm run e2e:music
import { build } from "esbuild";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const out = await build({
  stdin: {
    contents: `import { TRACKS, STINGS } from "./client/src/music/tracks";
import { renderLoop, renderSting } from "./client/src/music/player";
import { DANCE } from "./client/src/music/dance";
window.M = { TRACKS, STINGS, DANCE, renderLoop, renderSting };`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "iife", write: false, logLevel: "warning",
});

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errors.push(m.text()));
await page.setContent("<html><body></body></html>");
await page.addScriptTag({ content: out.outputFiles[0].text });
const rows = await page.evaluate(async () => {
  const stat = (b) => {
    let peak = 0, ss = 0, n = 0;
    for (let c = 0; c < b.numberOfChannels; c++) for (const v of b.getChannelData(c)) { peak = Math.max(peak, Math.abs(v)); ss += v * v; n++; }
    return { peakDb: 20 * Math.log10(peak), rmsDb: 10 * Math.log10(ss / n), secs: b.duration };
  };
  const rows = [];
  for (const t of M.TRACKS) for (const i of t.slot === "tense" ? [0, 1] : [0]) rows.push({ id: `${t.id}${i ? " (frantic)" : ""}`, ...stat(await M.renderLoop(t, i)) });
  for (const s of M.STINGS) rows.push({ id: `${s.id} (sting)`, ...stat(await M.renderSting(s)) });
  for (const t of M.DANCE) rows.push({ id: t.id, dance: true, ...stat(await M.renderLoop(t, 0)) });
  return rows;
});
await browser.close();

let bad = errors.length;
for (const r of rows) {
  const problems = [];
  if (!(r.peakDb < -0.5)) problems.push("clips");
  if (!(r.rmsDb > -32)) problems.push("near silent");
  if (!r.dance && !(r.rmsDb < -10)) problems.push("too loud for background");
  if (r.dance && !(r.rmsDb > -24)) problems.push("too quiet to dance to");
  if (problems.length) bad++;
  console.log(`${problems.length ? "✗" : "✓"} ${r.id.padEnd(20)} ${r.secs.toFixed(1).padStart(5)}s  peak ${r.peakDb.toFixed(1)} dB  rms ${r.rmsDb.toFixed(1)} dB ${problems.join(", ")}`);
}
for (const e of errors) console.log("✗", e);
if (bad) process.exit(1);
console.log(`\n${rows.length} renders OK`);
