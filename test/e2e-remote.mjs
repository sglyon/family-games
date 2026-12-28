// The Apple TV app's page, driven only by its remote (window.fgRemote): start a room, pick a game,
// play, remove someone mid-game, quit, leave and come back. Phones join in real browsers.
// Usage: node test/e2e-remote.mjs [base] [shotDir]
import { openRoom } from "./browser-room.mjs";
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };

const names = ["Mia", "Leo", "Ava", "Sam"];
const { browser, tv, phones, code, errors } = await openRoom(BASE, names, { tvApp: true });
for (const p of [tv, ...phones]) p.setDefaultTimeout(8000);
assert(true, "started a room with the remote alone");
const press = async (k) => { const r = await tv.evaluate((k) => window.fgRemote(k), k); await tv.waitForTimeout(120); return r; };
const shot = async (n) => SHOTS && (await tv.waitForTimeout(500), await tv.screenshot({ path: `${SHOTS}/${n}.png` }));
/** The text of whatever the ring is around. */
const ringed = () => tv.evaluate(() => {
  const r = document.querySelector(".remote-ring");
  if (!r || r.hidden) return null;
  const b = r.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const e = document.elementsFromPoint(x, y).find((e) => e.matches("button, a, input"));
  return e ? (e.innerText || e.getAttribute("aria-label") || e.id).trim() : null;
});
/** Walks the ring to a button by pressing arrows the way a person looking at the screen would. */
const walkTo = async (re) => {
  for (let i = 0; i < 60; i++) {
    if (re.test((await ringed()) ?? "")) return true;
    const dir = await tv.evaluate((src) => {
      const re = new RegExp(src);
      const top = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1) ?? document.body;
      const to = [...top.querySelectorAll("button, a, input")].find((e) => re.test((e.innerText || e.getAttribute("aria-label") || "").trim()));
      if (!to) return null;
      const a = document.querySelector(".remote-ring").getBoundingClientRect(), b = to.getBoundingClientRect();
      const dx = (b.left + b.right - a.left - a.right) / 2, dy = (b.top + b.bottom - a.top - a.bottom) / 2;
      return Math.abs(dy) > a.height / 2 ? (dy > 0 ? "down" : "up") : dx > 0 ? "right" : "left";
    }, re.source);
    if (!dir) await tv.waitForTimeout(150);
    else await press(dir);
  }
  return false;
};

await tv.waitForTimeout(400);
assert(/^Start /.test(await ringed()), `the lobby's ring waits on Start (${await ringed()})`);
await shot("1-lobby");

// every button in the lobby can be reached with arrows
const reach = await tv.evaluate(async () => {
  const seen = new Set(), wait = () => new Promise((r) => setTimeout(r, 0));
  const all = () => [...document.querySelectorAll("button:not(:disabled), a[href]")].filter((e) => e.getClientRects().length);
  const under = () => {
    const b = document.querySelector(".remote-ring").getBoundingClientRect();
    return all().find((e) => { const c = e.getBoundingClientRect(); return Math.abs(c.left - b.left - 9) < 2 && Math.abs(c.top - b.top - 9) < 2; });
  };
  const ring = document.querySelector(".remote-ring");
  ring.style.transition = "none";
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 4000 && seen.size < all().length; i++) {
    window.fgRemote(["up", "down", "left", "right"][Math.floor(rnd() * 4)]);
    if (i % 50 === 0) await wait();
    const e = under();
    if (e) seen.add(e);
  }
  ring.style.transition = "";
  return { seen: seen.size, all: all().length, missed: all().filter((e) => !seen.has(e)).map((e) => e.innerText) };
});
assert(reach.missed.length === 0, `arrows reach all ${reach.all} lobby buttons (missed: ${reach.missed.join(", ") || "none"})`);

assert(await walkTo(/Change game$/), "arrows reach Change game");
await press("select");
await tv.getByRole("dialog", { name: "Games" }).waitFor();
await tv.waitForTimeout(200);
assert(/The Name Game/.test(await ringed()), `the list opens on the picked game (${await ringed()})`);
await press("back");
await tv.getByRole("dialog").waitFor({ state: "detached" });
assert(true, "back closes it");
await press("select");
await tv.getByRole("dialog", { name: "Games" }).waitFor();
await shot("1b-games");
assert(await walkTo(/Would You\s+Rather/), "arrows reach a game in the list");
await press("select");
await tv.getByRole("dialog").waitFor({ state: "detached" });
assert(await walkTo(/^Start Would You Rather/), "and the Start button");
await press("select");
await tv.getByRole("button", { name: "Quit game" }).waitFor();
assert(true, "started the game");

await press("menu");
await tv.getByRole("dialog", { name: "Players" }).waitFor();
await shot("2-players");
assert(await walkTo(/Sam/), "the Players panel opens over the game and reaches Sam");
await press("select");
await tv.getByRole("dialog", { name: "Sam" }).waitFor();
assert(await walkTo(/^Remove$/), "Sam's menu has Remove");
await press("select");
await tv.getByRole("button", { name: "Tap again to remove" }).waitFor();
assert((await tv.locator(".people .tag").count()) === 4, "one press doesn't remove anyone mid-game");
await shot("3-remove");
await press("select");
await tv.locator(".people .tag", { hasText: "Sam" }).waitFor({ state: "detached" });
assert((await tv.locator(".people .tag").count()) === 3, "a second press does");
await phones[3].getByText("Start over").waitFor();
assert(true, "Sam's phone is out of the room");
await press("back");
await tv.getByRole("dialog").waitFor({ state: "detached" });
assert((await tv.getByRole("button", { name: "Quit game" }).count()) === 1, "back returns to the same game");

// the helper's phone does the same
const helper = phones[0];
await helper.getByRole("button", { name: "Helper controls" }).click();
await helper.locator(".helper").getByRole("button", { name: "Players" }).click();
await helper.getByRole("dialog", { name: "Players" }).getByRole("button", { name: "Ava" }).click();
await helper.getByRole("button", { name: "Remove", exact: true }).click();
await helper.getByRole("button", { name: "Tap again to remove" }).click();
await phones[2].getByText("Start over").waitFor();
assert(true, "the helper's phone removes someone mid-game too");
await helper.getByRole("dialog", { name: "Players" }).getByRole("button", { name: "Back to the game" }).click();

assert(await walkTo(/^Rules$/), "Rules is reachable");
await press("select");
await tv.getByRole("dialog", { name: "How to play" }).waitFor();
await tv.waitForTimeout(300);
for (let i = 0; i < 12; i++) await press("down");
assert((await tv.evaluate(() => Math.max(...[...document.querySelectorAll(".rules-scrim, .rules-scroll")].map((e) => e.scrollTop)))) > 100, "down scrolls the rules");
await press("back");
await tv.getByRole("dialog").waitFor({ state: "detached" });
assert(true, "back closes them");

assert(await walkTo(/^Quit game$/), "Quit is reachable");
await press("select");
await press("select");
await tv.getByRole("button", { name: /^(Start |Need )/ }).waitFor();
assert(true, "two presses quit to the lobby");

await press("back");
await tv.getByRole("dialog", { name: "Players" }).waitFor();
assert(await walkTo(/^Leave this room$/), "back in the lobby offers the way out");
await press("select");
await tv.waitForURL(`${BASE}/`, { waitUntil: "commit" });
await tv.getByRole("button", { name: `Back to room ${code}` }).waitFor();
await tv.waitForTimeout(300);
await shot("4-home");
assert(new RegExp(code).test(await ringed()), "home offers the room we left");
assert(await walkTo(/^Room code$/), "the code field is reachable");
assert((await press("select")) === "text:Room code:4", "and asks for the TV's keyboard");
await tv.evaluate(() => window.fgRemoteText("abcd"));
assert((await tv.inputValue("#code")).toUpperCase() === "ABCD", "typed text lands in the field");
assert(await walkTo(new RegExp(`^Back to room ${code}$`)), "back up to our room");
await press("select");
await tv.waitForURL(new RegExp(`/host/${code}$`), { waitUntil: "commit" });
await tv.getByRole("button", { name: /^(Start |Need )/ }).waitFor();
assert(true, "and hosts it again");
await tv.goto(BASE);
await tv.getByRole("button", { name: "Start a new room" }).waitFor();
assert((await press("back")) === "exit", "back on the first screen lets the app close");
await tv.goto(`${BASE}/rules`);
await tv.locator(".rules-pick").first().waitFor();
await press("back");
await tv.waitForURL(`${BASE}/`, { waitUntil: "commit" });
assert(true, "back leaves the rules page");

assert(errors.length === 0, `no page errors${errors.length ? ": " + errors.join("; ") : ""}`);
await browser.close();
console.log("remote e2e passed");
