// The ⭐ helper runs the whole night from their phone, in real browsers: picks the game and its
// options (the TV follows), plays Teach me and the rules on the TV and steps through them, turns
// the TV's sound off, sees what the TV's own buttons did, and starts and quits the game.
// Usage: node test/e2e-helper.mjs [base] [shotDir]
import { openRoom, text } from "./browser-room.mjs";
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };

const { browser, tv, phones, errors } = await openRoom(BASE, ["Mia", "Leo", "Ava"]);
const [mia, leo] = phones; // the first phone in is the helper
// the TV's lesson waits on each line (tests otherwise speak instantly, which would race the steps)
await tv.evaluate(() => { speechSynthesis.speak = () => {}; });

const helper = mia.locator(".helper");
const remote = mia.getByRole("region", { name: "TV walkthrough" }); // Back / Next / Stop while the TV teaches
await helper.locator(".helper-pick > summary").click(); // the game list folds away under the pick
await helper.getByRole("radiogroup", { name: "Pick a game" }).waitFor();
assert((await leo.locator(".helper").count()) === 0, "only the helper's phone gets the controls");

// pick a game and an option on the phone: the TV shows the same
await helper.getByRole("radio", { name: "Would You Rather" }).click();
await tv.getByRole("button", { name: "Start Would You Rather" }).waitFor();
assert(true, "the helper picks the game; the TV follows");
const rounds = helper.getByRole("radiogroup", { name: "Questions" });
const other = (await rounds.getByRole("radio", { checked: false }).first().innerText()).trim();
await rounds.getByRole("radio", { name: other, exact: true }).click();
await tv.getByRole("radiogroup", { name: "Questions" }).getByRole("radio", { name: other, exact: true, checked: true }).waitFor();
assert(true, `the helper sets Questions to ${other}; the TV shows it`);
// and the TV's own pick shows up on the phone
await tv.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio", { name: "Categories" }).click();
await helper.getByRole("radio", { name: "Categories", checked: true }).waitFor();
await helper.getByRole("radio", { name: "Would You Rather" }).click();
await tv.getByRole("button", { name: "Start Would You Rather" }).waitFor();
assert(true, "a pick on the TV shows on the helper's phone");

// Teach me on the TV, stepped from the phone
await helper.getByRole("button", { name: "Teach me" }).click();
await tv.locator(".teach-intro").waitFor();
await remote.waitFor();
assert(true, "Teach me from the phone plays on the TV");
if (SHOTS) { await mia.screenshot({ path: `${SHOTS}/phone-teaching.png` }); await tv.screenshot({ path: `${SHOTS}/tv-teaching.png` }); }
await remote.getByRole("button", { name: "Next" }).click();
await tv.locator(".teach-step").waitFor();
await remote.getByRole("button", { name: "Back" }).click();
await tv.locator(".teach-intro").waitFor();
assert(true, "Next and Back step the lesson on the TV");
await remote.getByRole("button", { name: "Stop" }).click();
await tv.locator(".teach-card").waitFor({ state: "detached" });
await helper.getByRole("button", { name: "Show rules" }).waitFor();
assert(true, "Stop ends it on the TV");

// the rules sheet
await helper.getByRole("button", { name: "Show rules" }).click();
await tv.getByRole("dialog", { name: "How to play" }).waitFor();
await helper.getByRole("button", { name: "Hide rules" }).click();
await tv.getByRole("dialog", { name: "How to play" }).waitFor({ state: "detached" });
assert(true, "the rules open and close on the TV from the phone");

// what the TV's own buttons do shows on the phone
await tv.locator(".tv-foot").getByRole("button", { name: "Teach me" }).click();
await remote.waitFor();
await remote.getByRole("button", { name: "Stop" }).click();
await tv.locator(".teach-card").waitFor({ state: "detached" });
assert(true, "Teach me started on the TV shows on the phone, and the phone can stop it");

// the instructions sheet on the helper's phone plays its walkthrough on the TV
await mia.locator(".phone-foot").getByRole("button", { name: "How to play" }).click();
await mia.getByRole("dialog", { name: "How to play" }).getByRole("button", { name: /Two Truths/ }).click();
await mia.getByRole("button", { name: "Play the walkthrough on the TV" }).click();
await tv.getByRole("dialog", { name: "Learning Two Truths and a Lie" }).waitFor();
await mia.getByRole("dialog", { name: "How to play" }).waitFor({ state: "detached" });
await remote.getByText("Teaching Two Truths and a Lie on the TV").waitFor();
assert(true, "a game's instructions on the helper's phone play their walkthrough on the TV, and the phone gets the remote");
if (SHOTS) { await mia.waitForTimeout(800); await mia.screenshot({ path: `${SHOTS}/phone-remote.png` }); }
await remote.getByRole("button", { name: "Stop" }).click();
await tv.locator(".teach-card").waitFor({ state: "detached" });
await mia.locator(".phone-foot").getByRole("button", { name: "How to play" }).click();
await mia.getByRole("dialog", { name: "How to play" }).getByRole("button", { name: /Two Truths/ }).click();
if (SHOTS) { await mia.waitForTimeout(800); await mia.getByRole("button", { name: "Play the walkthrough on the TV" }).scrollIntoViewIfNeeded(); await mia.screenshot({ path: `${SHOTS}/phone-sheet.png` }); }
await mia.getByRole("button", { name: "Show this sheet on the TV" }).click();
await tv.getByRole("dialog", { name: "How to play" }).getByRole("heading", { name: "Two Truths and a Lie" }).waitFor();
await helper.getByRole("button", { name: "Hide rules" }).click();
await tv.getByRole("dialog", { name: "How to play" }).waitFor({ state: "detached" });
assert(true, "the sheet itself shows on the TV from the phone");
// other phones' sheets only teach on their own phone
await leo.locator(".phone-foot").getByRole("button", { name: "How to play" }).click();
await leo.getByRole("dialog", { name: "How to play" }).getByRole("button", { name: /Two Truths/ }).click();
assert((await leo.getByRole("button", { name: "Play the walkthrough on the TV" }).count()) === 0 && (await leo.getByRole("button", { name: "Teach me to play" }).count()) === 1, "only the helper's sheet sends to the TV");
await leo.getByRole("dialog", { name: "How to play" }).getByRole("button", { name: "Close", exact: true }).click();

// TV sound
await helper.getByRole("button", { name: "TV sound off" }).click();
await tv.getByRole("button", { name: "Turn sound on" }).waitFor();
await helper.getByRole("button", { name: "TV sound on" }).click();
await tv.getByRole("button", { name: "Turn sound off" }).waitFor();
assert(true, "the helper turns the TV's sound off and on");

// teams and players (a team game)
await helper.getByRole("radio", { name: "Charades" }).click();
await tv.getByRole("button", { name: "Start Charades" }).waitFor();
await helper.getByRole("radiogroup", { name: "Teams" }).getByRole("radio", { name: "3" }).click();
await tv.locator(".team-sheet").nth(2).waitFor();
await helper.locator(".helper-players").getByRole("button", { name: /Leo/ }).click();
await mia.getByRole("dialog", { name: "Leo" }).getByRole("button", { name: /Move to/ }).first().click();
assert(true, "the helper sets 3 teams and moves a player from the phone");
if (SHOTS) await mia.screenshot({ path: `${SHOTS}/phone-lobby.png`, fullPage: true });

// start, the TV's controls mid-game, and quit
await helper.getByRole("radio", { name: "Would You Rather" }).click();
await tv.getByRole("button", { name: "Start Would You Rather" }).waitFor();
await helper.getByRole("button", { name: "Start Would You Rather" }).click();
await tv.getByRole("button", { name: "Quit game" }).waitFor();
assert(true, "the helper starts the picked game");
// the controls stay folded into one slim row until asked for, so the game keeps the screen
const bar = mia.locator(".helper-bar");
const openBtn = bar.getByRole("button", { name: "Helper controls" });
await openBtn.waitFor();
assert((await mia.locator(".helper").count()) === 0, "mid-game the helper's controls start folded away");
const tall = (await bar.boundingBox()).height;
assert(tall <= 64, `the folded row is one button tall (${tall}px)`);
assert((await bar.getByRole("button").allInnerTexts()).map((t) => t.trim()).join() === "Helper,Show answers", "it keeps only the game's own go button");
if (SHOTS) await mia.screenshot({ path: `${SHOTS}/phone-folded.png` });
await openBtn.click();
await mia.getByRole("button", { name: "Close helper controls" }).click();
await mia.locator(".helper").waitFor({ state: "detached" });
await openBtn.click();
await mia.locator(".helper-scrim .scrim-bg").click({ position: { x: 20, y: 20 } });
await mia.locator(".helper").waitFor({ state: "detached" });
assert(true, "they open on a tap, and close with the X or a tap outside");
await openBtn.click();
await mia.locator(".helper").getByRole("button", { name: "Show rules" }).click();
await tv.getByRole("dialog", { name: "How to play" }).waitFor();
await mia.locator(".helper").getByRole("button", { name: "Hide rules" }).click();
assert(true, "mid-game, the rules show on the TV from the phone");
if (SHOTS) await mia.screenshot({ path: `${SHOTS}/phone-ingame.png` });
await mia.locator(".helper").getByRole("button", { name: "Teach me" }).click();
await remote.waitFor();
await mia.locator(".helper").waitFor({ state: "detached" });
assert(true, "Teach me folds the controls away and leaves the remote");
await openBtn.click();
const [sheetBox, remoteBox] = [await mia.locator(".helper").boundingBox(), await remote.boundingBox()];
assert(sheetBox.y + sheetBox.height <= remoteBox.y, "opened while it teaches, the controls sit above the remote");
await remote.getByRole("button", { name: "Stop" }).click();
await tv.locator(".teach-card").waitFor({ state: "detached" });
await mia.locator(".helper").getByRole("button", { name: "Quit game" }).click();
await mia.locator(".helper").getByRole("button", { name: "Tap again to quit" }).click();
await tv.getByRole("button", { name: /^Start / }).waitFor();
assert(true, "the helper quits back to the lobby");

assert(errors.length === 0, `no page errors${errors.length ? ": " + errors.join("; ") : ""}`);
await browser.close();
console.log("helper e2e passed");
