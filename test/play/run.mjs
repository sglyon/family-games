// Optional end-to-end playthroughs: every game played to game over in real browsers, a TV plus
// phones (one carrying guests), with reconnects and secret-leak checks. Not part of `npm test`.
//
//   npm run e2e:play -- [base] [--browser=chromium|webkit|all] [--tv=ipad|desktop] [--jobs=3] [--latency=ms] [game ids...]
//
// base defaults to http://localhost:8787 (start `npm run dev` first). WebKit is what iPhones and
// iPads run; install it once with `npx playwright install webkit` (macOS runs it natively).
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { Harness } from "./harness.mjs";
import { latencyProxy } from "./latency.mjs";

const pw = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d;
const pos = args.filter((a) => !a.startsWith("--"));
let base = pos.find((a) => /^https?:/.test(a)) ?? "http://localhost:8787";
// --latency=120: put a slow network (120ms each way, plus jitter) between the browsers and the server
const latency = Number(flag("latency", 0));
let proxy = null;
if (latency) {
  proxy = await latencyProxy(base, 0, latency);
  base = `http://localhost:${proxy.address().port}`;
}
const only = pos.filter((a) => !/^https?:/.test(a));
const browsers = flag("browser", "chromium") === "all" ? ["chromium", "webkit"] : flag("browser", "chromium").split(",");
const tvKind = flag("tv", "ipad");
const jobs = Number(flag("jobs", 3));
const verbose = args.includes("--verbose");
const LIMIT = Number(flag("limit", 300)) * 1000; // per game, seconds

const files = readdirSync(join(here, "games")).filter((f) => f.endsWith(".mjs")).sort();
const drivers = [];
for (const f of files) {
  const d = (await import(pathToFileURL(join(here, "games", f)).href)).default;
  if (!only.length || only.includes(d.id)) drivers.push(d);
}
if (!drivers.length) { console.error(`no drivers match ${only.join(" ")}`); process.exit(2); }

const results = [];
for (const bName of browsers) {
  const browser = await pw[bName].launch(bName === "chromium" ? { args: ["--mute-audio"] } : {});
  console.log(`\n=== ${bName} · TV ${tvKind} · ${drivers.length} games · ${base}`);
  const queue = [...drivers];
  const worker = async () => {
    for (let d; (d = queue.shift()); ) {
      const lines = [];
      const h = new Harness({ browser, base, tv: tvKind, log: (l) => (verbose ? console.log(`[${d.id}] ${l}`) : lines.push(l)) });
      const t0 = Date.now();
      try {
        await h.setup(d.setup ?? { names: ["Mia", "Leo", "Ava", "Sam"], guests: ["Kit"] });
        // a stuck game fails instead of hanging the run
        await Promise.race([d.play(h), new Promise((_, j) => setTimeout(() => j(new Error(`still playing after ${LIMIT / 1000}s`)), LIMIT))]);
        h.checkpoint();
        results.push({ b: bName, id: d.id, ok: true, ms: Date.now() - t0, checks: h.checks });
        console.log(`PASS ${d.id} (${((Date.now() - t0) / 1000).toFixed(1)}s, ${h.checks} checks)`);
      } catch (e) {
        const err = h.failure ?? e;
        results.push({ b: bName, id: d.id, ok: false, err: err.message });
        console.log(`FAIL ${d.id}: ${verbose ? err.message : err.message.split("\n")[0]}`);
        if (!verbose) console.log(lines.slice(-6).map((l) => `     ${l}`).join("\n"));
        if (process.env.PLAY_SHOTS) {
          await h.tv?.page.screenshot({ path: `${process.env.PLAY_SHOTS}/${bName}-${d.id}-tv.png` }).catch(() => {});
          for (const s of h.phones) await s.page.screenshot({ path: `${process.env.PLAY_SHOTS}/${bName}-${d.id}-${s.label}.png` }).catch(() => {});
        }
      } finally {
        await h.close();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, drivers.length) }, worker));
  await browser.close();
}

proxy?.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} playthroughs passed`);
for (const r of failed) console.log(`  ✗ ${r.b} ${r.id}: ${r.err.split("\n")[0]}`);
process.exit(failed.length ? 1 : 0);
