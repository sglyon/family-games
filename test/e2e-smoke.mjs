// Browser smoke test of every game: a TV and 4 phones join, then the TV starts each game in the
// lobby, every screen renders it without a page error, and the TV quits back to the lobby.
// Usage: node test/e2e-smoke.mjs [base] [shotDir]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };
const errors = [];

const browser = await chromium.launch();
const tv = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
tv.on("pageerror", (e) => errors.push(`TV: ${e.message}`));
await tv.goto(BASE);
await tv.getByText("Host on this screen").click();
await tv.waitForURL(/\/host\/[A-Z]{4}$/);
const code = tv.url().split("/").pop();

const phones = [];
for (const n of ["Mia", "Leo", "Ava", "Sam"]) {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
  await p.goto(`${BASE}/${code}`);
  await p.fill("#name", n);
  await p.getByRole("button", { name: "Join!" }).click();
  await p.getByText("You're in!").waitFor();
  phones.push(p);
}
assert(true, `room ${code}, 4 phones in`);

const titles = await tv.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio").allInnerTexts();
assert(titles.length === 8, `lobby offers ${titles.length} games`);
const text = (page) => page.evaluate(() => document.body.innerText);
for (let i = 0; i < titles.length; i++) {
  const pick = tv.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio").nth(i);
  await pick.click();
  await tv.waitForFunction((k) => document.querySelectorAll('[aria-label="Pick a game"] [role=radio]')[k]?.getAttribute("aria-checked") === "true", i);
  await tv.waitForTimeout(100);
  const start = tv.getByRole("button", { name: /^Start / });
  const title = (await start.innerText()).trim().replace(/^Start /, "");
  const before = errors.length;
  await start.click();
  await tv.getByRole("button", { name: "Quit game" }).waitFor();
  await tv.waitForTimeout(600);
  const moved = await Promise.all(phones.map(async (p) => !(await text(p)).includes("You're in!")));
  assert(moved.every(Boolean), `${title}: every phone left the lobby`);
  if (SHOTS) {
    await tv.screenshot({ path: `${SHOTS}/${i}-tv.png` });
    await phones[0].screenshot({ path: `${SHOTS}/${i}-phone.png` });
  }
  await tv.getByRole("button", { name: "Quit game" }).click();
  await tv.getByRole("button", { name: "Tap again to quit" }).click();
  await tv.getByRole("button", { name: /^Start / }).waitFor();
  assert(errors.length === before, `${title}: started on every screen and quit, no page errors ${errors.slice(before)}`);
}
await browser.close();
assert(errors.length === 0, "no page errors");
console.log("ALL PASSED");
