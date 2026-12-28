// The lobby fits: on every TV size, with a full house, every player shows whole beside the picked
// game and its options, and the shelf of games opens over it. Players join over plain WebSockets.
// Usage: node test/e2e-lobby.mjs [base] [shotDir]
import WebSocket from "ws";
import { gamePicker, openRoom, openShelf, pickGame } from "./browser-room.mjs";
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };
const NAMES = "Leo Ava Sam Zoe Max Ella Finn Ruby Jack Lily Noah Grandma Grandpa Isla Owen Ivy Theo Nora Eli Hazel Luke Cora Miles June Beau Wren Hugo Alexandria Bartholomew".split(" ");
const PETS = [..."🦊🐼🦁🐸🐙🦉🐝🐯"];
const SIZES = [[1920, 1080], [1366, 1024], [1440, 800], [1280, 720]];

const { browser, tv, phones: [mia], code, errors } = await openRoom(BASE, ["Mia"]);
const join = (names) => Promise.all(names.map((n, i) => new Promise((ok, no) => {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${code}?role=player&name=${n}&avatar=${encodeURIComponent(PETS[i % PETS.length])}`);
  ws.on("message", ok).on("error", no);
})));
const shot = async (page, n) => SHOTS && (await page.waitForTimeout(400), await page.screenshot({ path: `${SHOTS}/${n}.png` }));

/** What doesn't fit: anything cut by a box around it, off the screen, or under something else. */
const misfits = () => tv.evaluate(() => {
  const bad = [], opts = document.querySelector(".game-pick .opts"), players = document.querySelectorAll(".lobby .tag").length;
  for (const e of document.querySelectorAll(".lobby .tag, .lobby button, .tv-foot button")) {
    // a long list of options may scroll when the house is full
    if (opts.scrollHeight > opts.clientHeight + 1 && opts.contains(e) && players > 8) continue;
    const b = e.getBoundingClientRect(), name = e.innerText.trim();
    if (b.top < 0 || b.left < 0 || b.bottom > innerHeight || b.right > innerWidth) { bad.push(`${name} off screen`); continue; }
    for (const y of [b.top + 3, b.bottom - 3]) if (!e.contains(document.elementFromPoint((b.left + b.right) / 2, y))) { bad.push(`${name} covered`); break; }
    if (e.matches(".tag") && b.height < 17) bad.push(`${name} is ${Math.round(b.height)}px tall`);
  }
  const card = document.querySelector(".join-card"), { top, bottom } = card.getBoundingClientRect(), main = document.querySelector(".tv-main").getBoundingClientRect();
  if (card.scrollHeight > card.clientHeight + 1 || top < main.top - 1 || bottom > main.bottom + 1) bad.push(`join card too tall by ${card.scrollHeight - card.clientHeight}px`);
  return bad;
});
const check = async (what) => {
  for (const [width, height] of SIZES) {
    await tv.setViewportSize({ width, height });
    await tv.waitForTimeout(60);
    const bad = await misfits();
    if (bad.length) await tv.screenshot({ path: "/tmp/lobby-fail.png" });
    const cut = await tv.locator('.game-pick .opts').evaluate((e) => e.scrollHeight - e.clientHeight);
    if (cut > 1) console.log(`note - ${what} at ${width}x${height}: options scroll ${cut}px`);
    assert(!bad.length, `${what} at ${width}x${height}${bad.length ? `: ${bad.join(", ")}` : ""}`);
  }
};

await join(NAMES.slice(0, 7));
await tv.getByText("8 players here").waitFor();
await tv.waitForTimeout(700); // panels slide in
await check("8 players");
await tv.setViewportSize({ width: 1920, height: 1080 });
await shot(tv, "tv-8");

await join(NAMES.slice(7));
await tv.getByText("30 players here").waitFor();
for (const n of [2, 3, 4]) {
  await tv.getByRole("radiogroup", { name: "Teams" }).first().getByRole("radio", { name: String(n) }).click();
  await tv.waitForFunction((n) => document.querySelectorAll(".team-sheet").length === n, n);
  await check(`30 players in ${n} teams`);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await shot(tv, `tv-30-${n}-teams`);
}

await openShelf(tv);
const titles = (await gamePicker(tv).locator("b").allInnerTexts()).map((t) => t.trim());
for (const [width, height] of SIZES) {
  await tv.setViewportSize({ width, height });
  const over = await tv.locator(".shelf .game-cards").evaluate((e) => e.scrollHeight - e.clientHeight);
  assert(over <= 0, `all ${titles.length} games show at once at ${width}x${height} (${over}px over)`);
}
await tv.setViewportSize({ width: 1920, height: 1080 });
await shot(tv, "tv-shelf");
await tv.getByRole("button", { name: "Close the game list" }).click();
await tv.getByRole("dialog", { name: "Games" }).waitFor({ state: "detached" });
assert(true, "the list closes without picking");
for (const t of titles) { await pickGame(tv, t); await check(`30 players, ${t}`); }

await openShelf(mia);
await shot(mia, "phone-shelf");
await pickGame(tv, titles[1]);
assert((await mia.getByRole("dialog", { name: "Games" }).count()) === 1, "a pick on the TV leaves the helper's list open");
await gamePicker(mia).filter({ hasText: titles[0] }).click();
await tv.locator(".pick-btn", { hasText: titles[0] }).waitFor();
assert(true, "the helper picks from the same list");
await shot(mia, "phone-lobby");
await openShelf(mia);
await tv.getByRole("button", { name: `Start ${titles[0]}` }).click();
await mia.getByRole("dialog", { name: "Games" }).waitFor({ state: "detached" });
assert(true, "starting a game shuts it");
assert(errors.length === 0, `no page errors ${errors.join("; ")}`);
await browser.close();
process.exit(0);
