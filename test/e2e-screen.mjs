// A second TV in another house, in real browsers: joined from the landing page with the room code,
// it shows the TV's lobby (with the QR code, so that house's phones can join), follows the helper's
// picks, the rules and Teach me (the TV's own too), shows the game, and has nothing to press but its
// own sound. Usage: node test/e2e-screen.mjs [base] [shotDir]
import { openRoom } from "./browser-room.mjs";
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };

const { browser, tv, phones, code, errors } = await openRoom(BASE, ["Mia", "Leo", "Ava"]);
const [mia] = phones;
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {}; } catch {} try { HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error("muted")); }; } catch {} });
const far = await ctx.newPage();
far.on("pageerror", (e) => errors.push(`second TV: ${e.message}`));
await tv.evaluate(() => { speechSynthesis.speak = () => {}; });

await tv.locator(".tv-screens").getByText(`/tv/${code}`).waitFor();
assert(true, "the TV's lobby says how another house adds a screen");
await far.goto(BASE);
await far.fill("#code", code);
await far.getByRole("button", { name: "Join as a second TV" }).click();
await far.waitForURL(new RegExp(`/tv/${code}$`));
await far.locator(".tv-second .join-card .qr").waitFor();
assert(true, "a second TV joins from the landing page and shows the lobby's QR code");
await tv.locator(".tv-screens").getByText("+1").waitFor();
assert(true, "the TV shows one more screen watching");
assert((await far.locator(".tv-main[inert]").count()) === 1, "the second TV's picture can't be tapped");
assert((await far.locator(".tv-foot").getByRole("button").count()) === 0, "nothing to press in the lobby footer");

const helper = mia.locator(".helper");
await helper.locator(".helper-pick > summary").click();
await helper.getByRole("radio", { name: "Would You Rather" }).click();
await far.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio", { name: "Would You Rather", checked: true }).waitFor();
assert(true, "the helper's pick shows on the second TV");

await helper.getByRole("button", { name: "Show rules" }).click();
await far.getByRole("dialog", { name: "How to play" }).waitFor();
await helper.getByRole("button", { name: "Hide rules" }).click();
await far.getByRole("dialog", { name: "How to play" }).waitFor({ state: "detached" });
assert(true, "the rules open and close on the second TV too");
await tv.locator(".tv-foot").getByRole("button", { name: "Teach me" }).click();
await far.locator(".teach-card").waitFor();
assert(true, "Teach me started on the TV plays on the second TV");
await mia.getByRole("region", { name: "TV walkthrough" }).getByRole("button", { name: "Stop" }).click();
await far.locator(".teach-card").waitFor({ state: "detached" });
await tv.locator(".teach-card").waitFor({ state: "detached" });
if (SHOTS) { await far.screenshot({ path: `${SHOTS}/second-tv-lobby.png` }); await tv.screenshot({ path: `${SHOTS}/tv-lobby.png` }); }

// a late second TV opens what the TV has open
await helper.getByRole("button", { name: "Show rules" }).click();
await tv.getByRole("dialog", { name: "How to play" }).waitFor();
const late = await ctx.newPage();
await late.goto(`${BASE}/tv/${code}`);
await late.getByRole("dialog", { name: "How to play" }).waitFor();
assert(true, "a screen that joins late opens the rules the TV has open");
await late.close();
await helper.getByRole("button", { name: "Hide rules" }).click();

await helper.getByRole("button", { name: "Start Would You Rather" }).click();
await tv.getByRole("button", { name: "Quit game" }).waitFor();
await far.locator(".tv-second .tv-join").waitFor();
const tvText = (await tv.locator(".tv-main").innerText()).trim();
const farText = (await far.locator(".tv-main").innerText()).trim();
assert(tvText === farText, "mid-game the second TV shows what the TV shows");
const buttons = await far.locator(".tv-foot").getByRole("button").allInnerTexts();
assert(buttons.length === 1 && /Sound/.test(buttons[0]), `its only button is its own sound (${buttons.join(", ")})`);
await far.locator(".tv-foot").getByRole("button", { name: "Turn sound off" }).click();
await far.locator(".tv-foot").getByRole("button", { name: "Turn sound on" }).waitFor();
await tv.locator(".tv-foot").getByRole("button", { name: "Turn sound off" }).waitFor();
assert(true, "its sound is its own: the TV keeps playing");
if (SHOTS) await far.screenshot({ path: `${SHOTS}/second-tv-game.png` });

await mia.getByRole("button", { name: "Helper controls" }).click();
await mia.locator(".helper").getByRole("button", { name: "Quit game" }).click();
await mia.locator(".helper").getByRole("button", { name: "Tap again to quit" }).click();
await far.locator(".tv-second .join-card").waitFor();
assert(true, "back to the lobby on both TVs");

assert(errors.length === 0, `no page errors${errors.length ? ": " + errors.join("; ") : ""}`);
await browser.close();
console.log("second-TV e2e passed");
