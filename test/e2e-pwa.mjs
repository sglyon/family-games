// The installed-app bits in a real browser: manifest and icons, the service worker taking over
// without getting between the room and its sockets, the shell opening offline, the "new version"
// pill, the turn-alert button, the iPhone Home Screen tip, and rejoining by name.
// Then, over raw WebSockets, that a sleeping subscribed phone is pushed when its turn comes.
// Usage: node test/e2e-pwa.mjs [base]   (wrangler dev with VAPID keys in .dev.vars: npm run push:keys -- --dev)
import WebSocket from "ws";
import { PHONE, openRoom, quitGame } from "./browser-room.mjs";
const BASE = process.argv[2] || "http://localhost:8787";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok -", m); };

// ---------- manifest ----------
const man = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
assert(man.display === "standalone" && man.start_url === "/", "manifest: standalone, starts at /");
for (const i of man.icons) {
  const r = await fetch(`${BASE}${i.src}`);
  assert(r.ok, `icon ${i.src} (${i.purpose}) is served`);
}
assert(man.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512"), "manifest has a 512 maskable icon");
assert((await fetch(`${BASE}/icons/apple-touch-icon.png`)).ok, "apple-touch-icon is served");
const html = await (await fetch(`${BASE}/`)).text();
for (const tag of ['rel="manifest"', 'rel="apple-touch-icon"', 'name="apple-mobile-web-app-capable"', 'name="theme-color"'])
  assert(html.includes(tag), `page head has ${tag}`);

// ---------- a room with the worker in charge ----------
const { browser, tv, phones, code, errors } = await openRoom(BASE, ["Mia", "Leo", "Ava"]);
const [mia] = phones;
await mia.evaluate(() => navigator.serviceWorker.ready);
// headless Chromium always answers "denied"; pretend nobody has asked yet, like a real phone
await mia.context().addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
await mia.reload();
await mia.getByText("You're in!").waitFor();
assert(await mia.evaluate(() => !!navigator.serviceWorker.controller), "service worker controls the phone after a reload");
assert(await mia.getByRole("button", { name: "Buzz me on my turn" }).isVisible(), "lobby offers turn alerts (push keys set, Push API present)");

// the room still works through the worker: start a game, every phone follows
await tv.getByRole("radiogroup", { name: "Pick a game" }).getByRole("radio", { name: /Would You Rather/ }).click();
await tv.getByRole("button", { name: /^Start / }).click();
await tv.getByRole("button", { name: "Quit game" }).waitFor();
await mia.waitForFunction(() => !document.body.innerText.includes("You're in!"));
assert(true, "a game starts on a worker-controlled phone");
await quitGame(tv);
await mia.getByText("You're in!").waitFor();

// the "new version" pill reloads the page
await mia.evaluate(() => window.dispatchEvent(new Event("fg:sw-update")));
const pill = mia.getByRole("button", { name: "New version! Tap to refresh" });
await pill.waitFor();
await Promise.all([mia.waitForEvent("load"), pill.click()]);
await mia.getByText("You're in!").waitFor();
assert(true, "the new-version pill refreshes back into the room");

// offline: the shell still opens from the worker's cache
await mia.context().setOffline(true);
await mia.goto(`${BASE}/`);
await mia.getByText("Host on this screen").waitFor();
assert(true, "the app opens offline from the cache");
await mia.context().setOffline(false);

// ---------- iPhone Safari: the Home Screen tip, and rejoining by name ----------
const IOS_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ictx = await browser.newContext({ ...PHONE, userAgent: IOS_UA });
const ios = await ictx.newPage();
ios.on("pageerror", (e) => errors.push(`iPhone: ${e.message}`));
await ios.goto(`${BASE}/${code}`);
await ios.fill("#name", "leo"); // Leo's seat is taken (his phone is connected): a new player
await ios.getByRole("button", { name: "Join!" }).click();
await ios.getByText("You're in!").waitFor();
assert(await ios.getByText("Get a buzz on your turn").isVisible(), "iPhone Safari gets the Home Screen tip");
assert(!(await ios.getByRole("button", { name: "Buzz me on my turn" }).count()), "and no push button (Safari tabs can't get pushes)");
await ios.getByRole("button", { name: "Hide this tip" }).click();
await ios.reload();
await ios.getByText("You're in!").waitFor();
assert(!(await ios.getByText("Get a buzz on your turn").count()), "a hidden tip stays hidden");
assert((await tv.locator("body").innerText()).includes("leo"), "a second Leo while the first is here is a new player");

// Mia's phone goes away; "Mia" from a fresh phone (the Home Screen app) takes her seat back
const before = await tv.locator(".lobby").innerText();
await mia.context().close();
const home = await (await browser.newContext({ ...PHONE })).newPage();
await home.goto(`${BASE}/${code}`);
await home.fill("#name", "MIA");
await home.getByRole("button", { name: "Join!" }).click();
await home.getByText("You're in!").waitFor();
await tv.waitForTimeout(300);
const after = await tv.locator(".lobby").innerText();
assert((after.match(/\bMia\b/g) ?? []).length === (before.match(/\bMia\b/g) ?? []).length && !after.includes("MIA"), "rejoining as Mia takes back Mia's seat");
await browser.close();
assert(errors.length === 0, `no page errors ${errors}`);

// ---------- pushes ----------
// A subscribed phone, page hidden, is pinged when the game starts waiting on it. The push
// service is fake, so the room's attempt shows up as a failed send in the wrangler log; here we
// check the room accepts the subscription and refuses one for a made-up push service.
const P256DH = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
const { code: c2, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const wsBase = BASE.replace(/^http/, "ws");
const open = (q) =>
  new Promise((res) => {
    const ws = new WebSocket(`${wsBase}/ws/${c2}?${new URLSearchParams(q)}`);
    ws.msgs = [];
    ws.on("message", (d) => ws.msgs.push(JSON.parse(String(d))));
    ws.on("open", () => res(ws));
  });
const host = await open({ role: "host", token: hostToken });
const a = await open({ role: "player", name: "Ada", avatar: "🦊" });
const b = await open({ role: "player", name: "Bo", avatar: "🐻" });
const c = await open({ role: "player", name: "Cy", avatar: "🐸" });
const say = (ws, x) => ws.send(JSON.stringify({ t: "act", scope: "room", ...x }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
say(a, { a: "pushSub", sub: { endpoint: "https://evil.example.com/x", keys: { p256dh: P256DH, auth: AUTH } } });
await sleep(200);
assert(a.msgs.some((m) => m.t === "error" && /turn alerts/.test(m.msg)), "a subscription for an unknown push service is refused");
say(a, { a: "pushSub", sub: { endpoint: "https://fcm.googleapis.com/fcm/send/e2e-test", keys: { p256dh: P256DH, auth: AUTH } } });
say(a, { a: "presence", hidden: true });
await sleep(200);
assert(!a.msgs.some((m, i) => i > 0 && m.t === "error" && !/turn alerts/.test(m.msg)), "a real-looking subscription and presence are accepted");
host.send(JSON.stringify({ t: "act", scope: "room", a: "startGame", game: "wouldyou", opts: {} }));
await sleep(800);
const last = a.msgs.filter((m) => m.t === "state").at(-1);
assert(last.device.waiting.includes(last.me.id), "Would You Rather waits on Ada, so her hidden phone is pushed (see wrangler log: push to fcm)");
for (const ws of [host, a, b, c]) ws.close();
console.log("ALL PASSED");
