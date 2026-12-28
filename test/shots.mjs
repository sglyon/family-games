// Screenshots for the how-to-play sheets: plays a few moments of every game in real browsers
// (a TV and phones, as in the smoke test) and saves what a player's phone shows to
// public/rules/<id>/<shot>.jpg. Each game's driver lives in test/shots/<id>.mjs.
// Usage: npm run shots -- [base] [id ...]   (dev server must be running; default all games)
import { mkdir, readdir } from "node:fs/promises";
import { openRoom, pickGame, quitGame, setOpt, startGame, text } from "./browser-room.mjs";

const BASE = process.argv[2] || "http://localhost:8787";
const only = process.argv.slice(3);
const dir = new URL("./shots/", import.meta.url);
const ids = (await readdir(dir)).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).filter((id) => !only.length || only.includes(id));
let failed = 0;

for (const id of ids) {
  const driver = (await import(new URL(`${id}.mjs`, dir))).default;
  const room = await openRoom(BASE, driver.players ?? ["Mia", "Leo", "Ava", "Sam"], { phoneScale: 2 });
  const out = `public/rules/${id}`;
  await mkdir(out, { recursive: true });
  const { tv, phones } = room;
  const made = [];
  const ctx = {
    tv, phones,
    /** The first phone whose screen shows `s` (string or RegExp), waiting up to `ms`. */
    async phoneWith(s, ms = 8000, among = phones) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        for (const p of among) {
          const t = await text(p);
          if (typeof s === "string" ? t.includes(s) : s.test(t)) return p;
        }
        await tv.waitForTimeout(150);
      }
      throw new Error(`no phone shows ${s}`);
    },
    /** Every phone whose screen shows `s` right now. */
    async phonesWith(s) {
      const out = [];
      for (const p of phones) if ((await text(p)).includes(s)) out.push(p);
      return out;
    },
    tap: (page, name, opts = {}) => page.getByRole("button", { name, ...opts }).first().click(),
    tvTap: (name, { timeout = 3000, ...opts } = {}) => tv.getByRole("button", { name, ...opts }).first().click({ timeout }),
    wait: (ms) => tv.waitForTimeout(ms),
    /** Saves the phone as public/rules/<id>/<name>.jpg (the ⭐ helper's box hidden). */
    async snap(page, name) {
      await page.addStyleTag({ content: ".helper,.helper-bar{display:none!important} .toast{display:none!important} *{caret-color:transparent!important}" });
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.waitForTimeout(700); // let entrance animations settle
      await page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 72 });
      made.push(name);
    },
  };
  try {
    await pickGame(tv, driver.title);
    for (const [label, value] of Object.entries(driver.opts ?? {})) await setOpt(tv, label, value);
    await startGame(tv);
    await tv.waitForTimeout(600);
    await driver.shoot(ctx);
    await quitGame(tv).catch(() => {});
    console.log(`ok - ${id}: ${made.join(", ")}`);
  } catch (e) {
    failed++;
    console.error(`FAIL - ${id} (made ${made.join(", ") || "none"}): ${e.message}`);
    await tv.screenshot({ path: `/tmp/shots-fail-${id}-tv.png` }).catch(() => {});
    for (const [i, p] of phones.entries()) await p.screenshot({ path: `/tmp/shots-fail-${id}-${i}.png` }).catch(() => {});
  }
  if (room.errors.length) { failed++; console.error(`FAIL - ${id}: page errors ${room.errors}`); }
  await room.browser.close();
}
if (failed) process.exit(1);
console.log("ALL SHOTS MADE");
