// The playthrough harness: one TV and several phones in real browser contexts, one of the phones
// carrying guests (players without a phone). Drivers (test/play/games/<id>.mjs) act ONLY through
// the UI (clicks, typing); they read the wire (the state each screen was sent) to know what to do,
// the way a real player reads their own screen. The harness also watches the wire for secrets that
// reach a screen they shouldn't, for refused actions and for page errors, and tests reconnects.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { devices } = require("playwright");

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class PlayError extends Error {}

/** Screen profiles. The TV is an iPad (or a Mac) on AirPlay; phones are a mix of iPhones and an Android. */
export const PROFILES = {
  tv: { ipad: devices["iPad Pro 11 landscape"], desktop: { viewport: { width: 1600, height: 900 } } },
  phones: [devices["iPhone 13"], devices["iPhone SE"], devices["Pixel 7"], devices["iPhone 15 Pro Max"], devices["iPhone 12 Mini"]],
};

/** Strip what WebKit/Firefox can't take from a Chromium-flavoured descriptor. */
const ctxOpts = (browserName, d) => {
  const o = { ...d };
  if (browserName === "firefox") delete o.isMobile;
  delete o.defaultBrowserType;
  return o;
};

/** Every string value in a frame (not the keys), so "Ant" doesn't match "elephant" or a field name. */
const stringsIn = (v, out = []) => {
  if (typeof v === "string") out.push(v);
  else if (v && typeof v === "object") for (const x of Object.values(v)) stringsIn(x, out);
  return out;
};

// Track every socket a page opens, so a "phone sleep" can drop them the way iOS does. And keep
// test browsers quiet: no read-aloud voice, no beeps (they ran on someone's Mac once).
const SOCKET_SPY = () => {
  // WebKit on macOS speaks through the system voice even headless, so stub speak everywhere it lives
  const hush = () => {};
  try { if (window.SpeechSynthesis) Object.defineProperty(SpeechSynthesis.prototype, "speak", { value: hush, configurable: true }); } catch {}
  try { if (window.speechSynthesis) Object.defineProperty(window.speechSynthesis, "speak", { value: hush, configurable: true }); } catch {}
  try { HTMLMediaElement.prototype.play = function () { return Promise.resolve(); }; } catch {}
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const Quiet = class extends AC { get destination() { const g = super.createGain(); g.gain.value = 0; return g; } };
    window.AudioContext = Quiet; window.webkitAudioContext = Quiet;
  }
  const Real = window.WebSocket;
  window.__sockets = [];
  window.WebSocket = class extends Real {
    constructor(...a) { super(...a); window.__sockets.push(this); }
  };
};

class Screen {
  constructor(h, page, label) {
    this.h = h; this.page = page; this.label = label;
    this.state = null; this.pid = null; this.frames = 0; this.errors = [];
    page.on("pageerror", (e) => h.fail(`${label}: page error ${e.message}`));
    page.on("websocket", (ws) => ws.on("framereceived", ({ payload }) => this.onFrame(String(payload))));
  }
  onFrame(raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === "welcome") this.pid = m.pid;
    if (m.t === "error") this.errors.push(m.msg), this.h.refused(this, m.msg);
    if (m.t !== "state") return;
    this.state = m; this.frames++;
    this.h.checkFrame(this, raw, m);
    for (const w of this.h.waiters.splice(0)) if (!w()) this.h.waiters.push(w);
  }
  /** The player this screen is showing right now (null for the TV). */
  get seat() { return this.state?.device?.seat ?? this.state?.me?.id ?? null; }
  get game() { return this.state?.game ?? null; }
}

export class Harness {
  constructor({ browser, base, tv = "ipad", log = () => {} }) {
    this.browser = browser; this.base = base; this.tvKind = tv; this.log = log;
    this.contexts = []; this.screens = []; this.players = []; this.waiters = [];
    this.guards = []; this.allowRefusals = []; this.failure = null; this.checks = 0;
  }

  // ---------- assertions ----------
  fail(msg) { if (!this.failure) this.failure = new PlayError(msg); throw this.failure; }
  /** Throw any failure noticed in the background (wire leak, page error, refusal). */
  checkpoint() { if (this.failure) throw this.failure; }
  ok(cond, msg) { this.checkpoint(); if (!cond) this.fail(msg); this.checks++; this.log(`  ok - ${msg}`); }

  refused(screen, msg) {
    if (this.allowRefusals.some((re) => re.test(msg))) return;
    // the page's own error handler would only toast; a refusal means the UI offered a move the game won't take
    this.failure ??= new PlayError(`${screen.label}: the game refused a UI action: "${msg}"`);
  }
  /** Let refusals matching `re` pass (a driver testing that a bad move is refused). */
  allowRefusal(re) { this.allowRefusals.push(re); }

  // ---------- setup ----------
  async newScreen(label, descriptor) {
    const ctx = await this.browser.newContext(ctxOpts(this.browser.browserType().name(), descriptor));
    await ctx.addInitScript(SOCKET_SPY);
    this.contexts.push(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10_000);
    const s = new Screen(this, page, label);
    this.screens.push(s);
    return s;
  }

  /** Open the room on the TV; join `names` on phones; the LAST phone also carries `guests`. */
  async setup({ names, guests = [] }) {
    this.tv = await this.newScreen("TV", PROFILES.tv[this.tvKind]);
    const tv = this.tv.page;
    await tv.goto(this.base);
    await tv.getByText("Host on this screen").click();
    await tv.waitForURL(/\/host\/[A-Z]{4}$/);
    this.code = tv.url().split("/").pop();
    for (const [i, name] of names.entries()) {
      const s = await this.newScreen(name, PROFILES.phones[i % PROFILES.phones.length]);
      await s.page.goto(`${this.base}/${this.code}`);
      await s.page.fill("#name", name);
      await s.page.getByRole("button", { name: "Join!" }).click();
      await s.page.getByText("You're in!").waitFor();
      await this.until(() => s.pid && s.state?.me);
      this.players.push({ name, pid: s.pid, screen: s, guest: false });
    }
    const carrier = this.players.at(-1);
    for (const name of guests) {
      const pg = carrier.screen.page;
      await pg.getByLabel("Name of a player without a phone").fill(name);
      await pg.getByRole("button", { name: "Add", exact: true }).click();
      await this.until(() => carrier.screen.state?.room.players.some((p) => p.name === name));
      const pid = carrier.screen.state.room.players.find((p) => p.name === name).id;
      this.players.push({ name, pid, screen: carrier.screen, guest: true, carrier });
    }
    await this.until(() => this.tv.state?.room.players.length === this.players.length);
    this.ok(true, `room ${this.code}: ${names.length} phones, ${guests.length} guests on ${carrier.name}'s phone`);
  }

  /** Pick the game on the TV, set lobby options by their labels ({ Questions: 5 }), set teams, start. */
  async start(title, opts = {}, { teams } = {}) {
    const tv = this.tv.page;
    await tv.getByRole("button", { name: /Change game$/ }).click();
    await tv.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio", { name: new RegExp(`${esc(title)}$`) }).click();
    if (teams) await tv.getByRole("radiogroup", { name: "Teams" }).getByRole("radio", { name: String(teams), exact: true }).click();
    for (const [label, v] of Object.entries(opts)) {
      // .last(): a game's own option can share a label with the lobby's (Trivia's "Teams")
      const r = tv.getByRole("radiogroup", { name: label, exact: true }).last().getByRole("radio", v instanceof RegExp ? { name: v } : { name: String(v), exact: true });
      await r.click();
      await r.and(tv.locator("[aria-checked=true]")).waitFor();
    }
    await tv.getByRole("button", { name: `Start ${title}` }).click();
    await this.until(() => this.tv.game && this.players.every((p) => p.screen.game));
    this.ok(true, `${title} started on every screen`);
  }

  // ---------- reading the wire ----------
  p(name) { return this.players.find((x) => x.name === name) ?? this.fail(`no player ${name}`); }
  /** The TV's game view. */
  get tvg() { return this.tv.game; }
  nameOf(pid) { return this.players.find((x) => x.pid === pid)?.name ?? pid; }
  byPid(pid) { return this.players.find((x) => x.pid === pid) ?? this.fail(`no player ${pid}`); }
  /** Each phone screen once (guests share their carrier's). */
  get phones() { return this.screens.filter((s) => s !== this.tv); }

  /** Wait until `pred()` is true, re-checking on every frame any screen receives. */
  until(pred, ms = 12_000, what = "") {
    this.checkpoint();
    const stack = new Error().stack.split("\n").slice(2, 4).join(" <- ").trim();
    return new Promise((res, rej) => {
      const t = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== w0);
        rej(this.failure ?? new PlayError(`timed out waiting ${what || "for a state"} (${stack}); TV phase=${this.tvg?.phase}`));
      }, ms);
      const w0 = () => {
        if (this.failure) { clearTimeout(t); rej(this.failure); return true; }
        let v; try { v = pred(); } catch { v = false; }
        if (v) { clearTimeout(t); res(v); return true; }
        return false;
      };
      if (!w0()) this.waiters.push(w0);
    });
  }
  /** Wait for the TV's game view to satisfy pred(g). */
  untilTv(pred, ms, what) { return this.until(() => this.tvg && pred(this.tvg) && this.tvg, ms, what); }

  /** The game view player `pl` sees, switching their phone to them if it carries several players. */
  async view(pl, pred) {
    await this.as(pl);
    if (pred) await this.until(() => pl.screen.seat === pl.pid && pl.screen.game && pred(pl.screen.game), 12_000, `for ${pl.name}'s phone to catch up`);
    return pl.screen.game;
  }

  /** Make `pl`'s phone play as `pl` (guests share a phone) and return the page. */
  async as(pl) {
    this.checkpoint();
    const s = pl.screen;
    if (s.seat !== pl.pid) {
      await s.page.getByRole("radio", { name: new RegExp(`^Play as ${esc(pl.name)}( |$)`) }).click();
      await this.until(() => s.seat === pl.pid, 5000, `for ${s.label}'s phone to play as ${pl.name}`);
      await s.page.waitForTimeout(50);
    }
    return s.page;
  }

  // ---------- acting through the UI ----------
  /** Tap a button on `pl`'s phone by its accessible name. */
  async tap(pl, name, opts = {}) {
    const page = await this.as(pl);
    await page.getByRole("button", { name, exact: opts.exact ?? typeof name === "string" }).nth(opts.nth ?? 0).click();
  }
  /** Type into the field labelled/placeholdered `field` on pl's phone and press Enter (or tap `submit`). */
  async type(pl, field, text, submit) {
    const page = await this.as(pl);
    const f = page.getByPlaceholder(field).or(page.getByLabel(field)).first();
    await f.fill(text);
    if (submit) await page.getByRole("button", { name: submit, exact: typeof submit === "string" }).first().click();
    else await f.press("Enter");
  }
  /** Tap a TV footer button by name. */
  async tvTap(name, opts = {}) {
    await this.tv.page.getByRole("button", { name, exact: opts.exact ?? typeof name === "string" }).nth(opts.nth ?? 0).click();
  }
  /** Many games move on by themselves once everyone is in. Wait a moment for the TV to reach
   *  `pred`; if it doesn't, tap the TV's `button` (the host's manual override) and wait again. */
  async advance(pred, button, ms = 2500) {
    const reached = await this.untilTv(pred, ms).catch((e) => { if (this.failure) throw e; return null; });
    if (reached) return reached;
    // on a slow network the game may move on by itself just as we tap: the button is gone then
    await this.tv.page.getByRole("button", { name: button, exact: typeof button === "string" }).first().click({ timeout: 5000 })
      .catch((e) => { if (!(this.tvg && pred(this.tvg))) throw e; });
    return this.untilTv(pred, 12_000, `after tapping ${button}`);
  }
  /** Is a button with this name on the page right now? */
  async has(page, name, exact = typeof name === "string") {
    return (await page.getByRole("button", { name, exact }).count()) > 0;
  }

  // ---------- secrets ----------
  /** `text` is secret to `owners` (player names, or "tv") until reveal(text). Every frame and the
   *  page text of every other screen is checked from now on. */
  guard(text, owners, why = "", { when, fine } = {}) {
    // `when(gameView)`: the moment it goes public. The first frame where it holds lifts the guard,
    // so a reveal that lands on one screen a beat before another isn't a leak.
    // `fine(gameView)`: a frame where the text is there by design (a multiple-choice list)
    const g = { text, when, fine, owners: new Set(owners.map((o) => (o === "tv" ? "tv" : this.p(o).pid))), why: why || text,
      wire: JSON.stringify(text).slice(1, -1), re: new RegExp(`(^|[^\\p{L}\\p{N}])${esc(text)}([^\\p{L}\\p{N}]|$)`, "iu") };
    // A one-word secret ("Phone") turns up in ordinary copy ("on your phone"), so it only counts
    // when a whole string or label is that word. Longer secrets count anywhere, as whole words.
    const oneWord = !/\s/.test(text.trim()), norm = (v) => v.replace(/\s+/g, " ").trim().toLowerCase();
    g.hit = oneWord ? (v) => norm(v) === norm(text) : (v) => g.re.test(v);
    this.guards.push(g);
    for (const s of this.screens) if (s.state) this.checkFrame(s, JSON.stringify(s.state), s.state, [g]);
    return g;
  }
  reveal(text) { this.guards = this.guards.filter((g) => g.text !== text); }
  revealAll() { this.guards = []; }
  allowed(screen, g) { return screen === this.tv ? g.owners.has("tv") : g.owners.has(screen.seat); }
  checkFrame(screen, raw, m, guards = this.guards) {
    for (const g of guards) if (g.when && m.game && g.when(m.game)) this.reveal(g.text);
    for (const g of guards)
      if (this.guards.includes(g))
        if (!this.allowed(screen, g) && raw.toLowerCase().includes(g.wire.toLowerCase()) && !(g.fine && m.game && g.fine(m.game))) {
          // the raw check is a cheap filter; a leak is the secret as a whole word in some string value
          const hit = stringsIn(m).find(g.hit);
          if (!hit) continue;
          const at = Math.max(0, hit.search(g.re)), snip = hit.slice(Math.max(0, at - 40), at + g.text.length + 40);
          this.failure ??= new PlayError(`LEAK: "${g.why}" (${JSON.stringify(g.text)}) reached ${screen === this.tv ? "the TV" : `${screen.label}'s phone (as ${this.nameOf(screen.seat)})`} before the reveal, in phase ${m.game?.phase}: …${snip}…`);
        }
  }
  /** Check the rendered text of every screen against the live guards (the wire check is continuous). */
  async checkScreens() {
    for (const s of this.screens) {
      // the page text, plus each element's own text, so a one-word secret is checked against whole labels
      const [text, leaves] = await s.page.evaluate(() => [document.body.innerText,
        [...document.body.querySelectorAll("*")].filter((e) => !e.children.length).map((e) => e.innerText ?? e.textContent ?? "")]);
      for (const g of this.guards)
        if (!this.allowed(s, g) && (g.hit(text) || leaves.some(g.hit)) && !(g.fine && s.game && g.fine(s.game))) this.fail(`LEAK on screen: "${g.why}" is shown on ${s === this.tv ? "the TV" : `${s.label}'s phone`}`);
    }
    this.checkpoint();
  }

  // ---------- reconnects ----------
  /** Reload one phone tab mid-game, and put another phone "to sleep" (drop its socket, offline 3s,
   *  wake). Both must come back as the same player(s), in the same game, and the TV must see them. */
  async midgame({ reload, nap } = {}) {
    const phones = this.players.filter((p) => !p.guest);
    reload ??= phones[0];
    nap ??= phones.at(-1);
    const kind = this.tvg?.kind;
    await this.reload(reload);
    this.ok(true, `${reload.name}'s phone reloaded mid-game and is back in ${kind} as ${reload.name}`);
    if (nap !== reload) {
      await this.nap(nap);
      this.ok(true, `${nap.name}'s phone slept and woke, back in ${kind}${this.players.some((p) => p.carrier === nap) ? " with its guests" : ""}`);
    }
  }
  async reload(pl) {
    const s = pl.screen, seat = s.seat, frames = s.frames;
    await s.page.reload();
    await this.until(() => s.frames > frames && s.state?.me && s.game, 15_000, `for ${pl.name} to rejoin after a reload`);
    if (s.state.device?.owner !== pl.pid && s.state.me.id !== pl.pid) this.fail(`${pl.name} came back as someone else (${this.nameOf(s.state.me.id)})`);
    await this.until(() => this.tv.state.room.players.find((p) => p.id === pl.pid)?.connected, 8000, `for the TV to see ${pl.name} back`);
    if (seat && s.seat !== seat) await this.as(this.byPid(seat));
    await this.settle();
  }
  async nap(pl, ms = 3000) {
    const s = pl.screen, ctx = s.page.context(), frames = s.frames;
    await ctx.setOffline(true);
    await s.page.evaluate(() => window.__sockets.forEach((w) => w.close()));
    await this.until(() => this.tv.state.room.players.find((p) => p.id === pl.pid)?.connected === false, 8000, `for the TV to see ${pl.name} asleep`);
    await sleep(ms);
    await ctx.setOffline(false);
    await s.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await this.until(() => s.frames > frames && this.tv.state.room.players.find((p) => p.id === pl.pid)?.connected, 20_000, `for ${pl.name} to wake`);
    this.ok(s.game?.kind === this.tvg?.kind, `${pl.name}'s phone is back in the game after sleeping`);
  }

  /** Let in-flight frames land. */
  async settle(ms = 150) { await sleep(ms); this.checkpoint(); }

  // ---------- the end ----------
  /** Wait for game over on the TV and check standings are sensible: one row per player in the game,
   *  places start at 1 and follow the scores. Returns the TV's final game view. */
  async gameOver(pred = (g) => g.phase === "gameOver", ms = 15_000) {
    const g = await this.untilTv(pred, ms, "for game over");
    if (g.standings) {
      const rows = g.standings;
      this.ok(rows.length > 0 && rows.every((r) => Number.isFinite(r.score) && r.score >= 0), `final standings: ${rows.map((r) => `${this.nameOf(r.pid ?? r.team)} ${r.score}`).join(", ")}`);
      this.ok(rows[0].place === 1 && rows.every((r, i) => i === 0 || (r.score <= rows[i - 1].score && r.place >= rows[i - 1].place)), "standings are in order, first place first");
    }
    await this.checkScreens();
    return g;
  }

  async close() { await Promise.all(this.contexts.map((c) => c.close().catch(() => {}))); }
}
