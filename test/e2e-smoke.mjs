// Browser smoke test of every game: a TV and 5 phones join (The Royal Kitchen needs 5), then the TV starts each game in the
// lobby, every screen renders it without a page error, and the TV quits back to the lobby.
// Each game's how-to-play sheet opens from the lobby and from a phone in game.
// Usage: node test/e2e-smoke.mjs [base] [shotDir]
import { diag, gamePicker, openRoom, openShelf, quitGame, text } from "./browser-room.mjs";
const BASE = process.argv[2] || "http://localhost:8787";
const SHOTS = process.argv[3] || null;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };

const { browser, tv, phones, code, errors } = await openRoom(BASE, ["Mia", "Leo", "Ava", "Sam", "Zoe"]);
assert(true, `room ${code}, ${phones.length} phones in`);

await openShelf(tv);
const titles = await gamePicker(tv).locator("b").allInnerTexts();
assert(titles.length >= 13, `lobby offers ${titles.length} games`);
for (let i = 0; i < titles.length; i++) {
  if (i) await openShelf(tv);
  await gamePicker(tv).nth(i).click();
  // the shelf shuts and the lobby shows the pick
  await tv.locator(".pick-btn b").getByText(titles[i].trim(), { exact: true }).waitFor();
  await tv.getByRole("dialog", { name: "Games" }).waitFor({ state: "detached" });
  await tv.waitForTimeout(100);
  const start = tv.getByRole("button", { name: /^Start / });
  const title = (await start.innerText()).trim().replace(/^Start /, "");
  const before = errors.length;
  await tv.locator(".tv-foot").getByRole("button", { name: "How to play" }).click();
  await tv.getByRole("dialog", { name: "How to play" }).getByRole("heading", { name: title }).waitFor();
  await tv.getByRole("dialog", { name: "How to play" }).getByRole("button", { name: "Close" }).click();
  await start.click();
  await tv.getByRole("button", { name: "Quit game" }).waitFor();
  await tv.waitForTimeout(600);
  const moved = await Promise.all(phones.map(async (p) => !(await text(p)).includes("You're in!")));
  assert(moved.every(Boolean), `${title}: every phone left the lobby`);
  await phones[1].getByRole("button", { name: "How to play" }).click();
  await phones[1].getByRole("dialog", { name: "How to play" }).getByRole("heading", { name: title }).waitFor();
  try {
    await phones[1].getByRole("dialog", { name: "How to play" }).getByRole("button", { name: "Close", exact: true }).click({ timeout: 10_000 });
  } catch (e) {
    console.error("phone How to play close failed:", JSON.stringify(await diag(phones[1]), null, 1));
    throw e;
  }
  if (SHOTS) {
    await tv.screenshot({ path: `${SHOTS}/${i}-tv.png` });
    await phones[0].screenshot({ path: `${SHOTS}/${i}-phone.png` });
  }
  await quitGame(tv);
  assert(errors.length === before, `${title}: rules open, started on every screen and quit, no page errors ${errors.slice(before)}`);
}
await browser.close();
assert(errors.length === 0, "no page errors");
console.log("ALL PASSED");
