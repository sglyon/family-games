// Browser run of Thinking Cap against a dev server: TV + 4 phones, tilts via fake
// device-orientation events on the guesser's phone. Usage: node test/e2e-thinkingcap.mjs [base] [shotDir]
import { createRequire } from "node:module";
import { pickGame } from "./browser-room.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const tvCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const tv = await tvCtx.newPage();
tv.on("pageerror", (e) => console.error("TV error", e));
await tv.goto(BASE);
await tv.getByText("Host on this screen").click();
await tv.waitForURL(/\/host\/[A-Z]{4}$/);
const code = tv.url().split("/").pop();
assert(/^[A-Z]{4}$/.test(code), `room ${code}`);

const names = ["Mia", "Leo", "Ava", "Sam"];
const phones = [];
for (const n of names) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, permissions: ["accelerometer", "gyroscope", "magnetometer"] });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.error(n, "error", e));
  await p.goto(`${BASE}/${code}`);
  await p.fill("#name", n);
  await p.getByRole("button", { name: "Join!" }).click();
  await p.getByText("You're in!").waitFor();
  phones.push({ n, p });
}
assert(true, "4 phones joined");
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

await pickGame(tv, "Thinking Cap");
await tv.getByText("Turns each team").waitFor();
await tv.getByRole("radio", { name: "30", exact: true }).click();
await tv.getByRole("radio", { name: "1", exact: true }).click();
await shot(tv, "tv-lobby");
await tv.getByRole("button", { name: /Start Thinking Cap/ }).click();
await tv.getByText("Tip down").first().waitFor();
await shot(tv, "tv-ready");

const state = async (page) => page.evaluate(() => document.body.innerText);
let guesser = null;
for (const ph of phones) if ((await state(ph.p)).includes("You're guessing!")) guesser = ph;
assert(guesser, `guesser is ${guesser?.n}`);
await shot(guesser.p, "phone-guesser-ready");
const watcher = phones.find((x) => x !== guesser);
await shot(watcher.p, "phone-other-ready");

await guesser.p.getByRole("button", { name: "Start" }).click();
await guesser.p.getByText("On your forehead!").waitFor();
await shot(guesser.p, "phone-guesser-countdown");
await shot(tv, "tv-countdown");
await sleep(3300);

const tilt = (page, beta, gamma = 0) => page.evaluate(([b, g]) => window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: b, gamma: g })), [beta, gamma]);
const gesture = async (page, beta) => {
  for (let i = 0; i < 3; i++) await tilt(page, 90); // standing, arms the recognizer
  for (let i = 0; i < 4; i++) await tilt(page, beta);
  for (let i = 0; i < 3; i++) await tilt(page, 90);
};
const word = async () => guesser.p.locator(".face-word").innerText();
const w1 = await word();
await shot(guesser.p, "phone-guesser-card");
await guesser.p.setViewportSize({ width: 844, height: 390 });
await shot(guesser.p, "phone-guesser-card-landscape");
await guesser.p.setViewportSize({ width: 390, height: 844 });
assert(Number(await tv.locator(".spinner .hub").innerText()) <= 30, "30-second turn option applied");
// find a teammate and an opponent
const pick = async (re) => { for (const ph of phones) if (ph !== guesser && re.test(await state(ph.p))) return ph; return null; };
const mate = await pick(/Give clues!/);
const rival = await pick(/just watch/);
assert(mate && rival, `teammate ${mate?.n}, other team ${rival?.n}`);
await shot(mate.p, "phone-teammate-turn");
await shot(rival.p, "phone-rival-turn");
assert((await state(mate.p)).includes(w1), "teammate sees the card");
assert(!(await state(tv)).includes(w1), "TV does not show the card");

await gesture(guesser.p, 175); // face down = got it
await guesser.p.locator(".cap-face.flash.got").waitFor({ timeout: 2000 });
await shot(guesser.p, "phone-guesser-flash");
await tv.locator(".cap-score b", { hasText: "1" }).waitFor();
await shot(tv, "tv-turn");
assert(true, "tilt down scored a point");
await sleep(1000);
const w2 = await word();
assert(w2 !== w1, "next card is up");
await gesture(guesser.p, 5); // face up = pass
await guesser.p.locator(".cap-face.flash.pass").waitFor({ timeout: 2000 });
await sleep(1000);
assert((await tv.locator(".cap-score b").innerText()) === "1", "tilt up passed without a point");
await mate.p.getByRole("button", { name: "Got it" }).click();
await tv.locator(".cap-score b", { hasText: "2" }).waitFor();
assert(true, "teammate tap scored");
await sleep(200);
assert((await rival.p.getByRole("button", { name: "Got it" }).count()) === 0, "other team has no buttons");
await shot(tv, "tv-turn-3");

await tv.getByRole("button", { name: "End turn" }).click();
await tv.getByText("Turn over").waitFor();
await shot(tv, "tv-turnend");
await tv.getByRole("button", { name: "Next player" }).click();
await tv.getByText("Tip down").first().waitFor();
await tv.getByRole("button", { name: "Start turn" }).click();
await sleep(3300);
await tv.getByRole("button", { name: "End turn" }).click();
await tv.getByRole("button", { name: "See who won" }).click();
await tv.getByText(/win!|tie/).waitFor();
await shot(tv, "tv-gameover");
for (const ph of phones) await shot(ph.p, `phone-over-${ph.n}`);
assert(true, "game over after one turn each");
await browser.close();
