// A real room in real browsers: one TV and N phones joined by name. Shared by the e2e smoke test
// and the how-to-play screenshot script (test/shots.mjs).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** Opens a TV and joins `names` from phones. `errors` collects page errors from every screen. */
export async function openRoom(base, names = ["Mia", "Leo", "Ava", "Sam"], { phoneScale = 1, tvApp = false } = {}) {
  const errors = [];
  // silent: no speech or sound out of the machine running the tests
  const browser = await chromium.launch({ args: ["--mute-audio"] });
  // tvApp: the TV is the Apple TV app's web view, which marks itself and presses window.fgRemote
  const tvCtx = await quiet(await browser.newContext({ viewport: tvApp ? { width: 1920, height: 1080 } : { width: 1600, height: 900 } }));
  // Its sound starts without a tap, so no band there: Chromium holds a page change until the loop
  // being rendered (OfflineAudioContext) is done, many seconds on a small test machine.
  if (tvApp) await tvCtx.addInitScript(() => {
    window.FG_TVAPP = true;
    delete window.DeviceOrientationEvent; // tvOS WebKit has none
    OfflineAudioContext.prototype.startRendering = () => new Promise(() => {});
  });
  const tv = await tvCtx.newPage();
  tv.on("pageerror", (e) => errors.push(`TV: ${e.message}`));
  await tv.goto(base);
  if (tvApp) {
    await tv.locator(".remote-ring:not([hidden])").waitFor();
    await tv.evaluate(() => window.fgRemote("select")); // the ring starts on "Start a new room"
  } else await tv.getByText("Host on this screen").click();
  await tv.waitForURL(/\/host\/[A-Z]{4}$/);
  const code = tv.url().split("/").pop();
  const phones = [];
  for (const n of names) {
    const p = await (await quiet(await browser.newContext({ ...PHONE, deviceScaleFactor: phoneScale }))).newPage();
    p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
    await p.goto(`${base}/${code}`);
    await p.fill("#name", n);
    await p.getByRole("button", { name: "Join!" }).click();
    await p.getByText("You're in!").waitFor();
    p.who = n;
    phones.push(p);
  }
  return { browser, tv, phones, code, errors };
}

const hush = () => {
  try { speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(new Event("end")), 50); } catch {}
  try { HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error("muted in tests")); }; } catch {}
};
// diagnostics: count page loads and log when the How to play overlay leaves the page
const watch = () => {
  try { sessionStorage.fgLoads = String(Number(sessionStorage.fgLoads || 0) + 1); } catch {}
  window.__fg = [];
  addEventListener("DOMContentLoaded", () => {
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.removedNodes)
        if (n.nodeType === 1 && (n.matches?.(".rules-scrim") || n.querySelector?.(".rules-scrim")))
          window.__fg.push(`${Math.round(performance.now())}ms rules overlay removed; pill=${!!document.querySelector(".update-pill")} conn=${!!document.querySelector(".conn")}`);
    }).observe(document.body, { childList: true, subtree: true });
  });
};
const quiet = async (ctx) => { await ctx.addInitScript(hush); await ctx.addInitScript(watch); return ctx; };
/** What a page can tell us after a failure. */
export const diag = (page) => page.evaluate(() => ({ loads: sessionStorage.fgLoads, log: window.__fg, url: location.href, text: document.body.innerText.slice(0, 400) }));

/** Opens the shelf of games over the lobby (the TV's or the helper phone's). */
export const openShelf = async (page) => {
  await page.getByRole("button", { name: /Change game$/ }).click();
  await page.getByRole("dialog", { name: "Games" }).waitFor();
};

export const gamePicker = (tv) => tv.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio");

/** Picks a game in the TV lobby by its title. */
export async function pickGame(tv, title) {
  await openShelf(tv);
  await gamePicker(tv).filter({ hasText: title }).first().click();
  await tv.getByRole("button", { name: new RegExp(`^(Start ${escape(title)}|Need \\d+ players)$`) }).waitFor();
}

/** Sets a lobby option: the segmented control labelled `label` to the button reading `value`. */
export async function setOpt(tv, label, value) {
  await tv.getByRole("radiogroup", { name: label }).getByRole("radio", { name: String(value), exact: true }).click();
}

export async function startGame(tv) {
  await tv.getByRole("button", { name: /^Start / }).click();
  await tv.getByRole("button", { name: "Quit game" }).waitFor();
}

export async function quitGame(tv) {
  await tv.getByRole("button", { name: "Quit game" }).click();
  await tv.getByRole("button", { name: "Tap again to quit" }).click();
  await tv.getByRole("button", { name: /^Start / }).waitFor();
}

export const text = (page) => page.evaluate(() => document.body.innerText);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
