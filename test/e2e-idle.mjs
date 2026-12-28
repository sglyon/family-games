// An idle room must be able to hibernate: once the TV and phones have settled in the lobby, the
// only thing any screen sends is the keep-alive ping, which the runtime answers without waking the
// room (setWebSocketAutoResponse in src/room.ts). Anything else (a clock sync on a timer, a
// heartbeat) would wake the room every few seconds, once per screen, and bill it all night.
//
//   npm run e2e:idle -- [base]     (start `npm run dev` first; takes about a minute)
import { openRoom } from "./browser-room.mjs";

const base = process.argv[2] ?? "http://localhost:8787";
const SETTLE_MS = 5_000;
const WATCH_MS = 45_000; // longer than the 20s ping, so pings must show up

const { browser, tv, phones, errors } = await openRoom(base, ["Mia", "Leo"]);
await new Promise((r) => setTimeout(r, SETTLE_MS));
const sent = [];
for (const [who, page] of [["TV", tv], ...phones.map((p) => [p.who, p])]) {
  page.on("websocket", (ws) => ws.on("framesent", (f) => sent.push([who, String(f.payload)])));
}
// sockets opened before we started listening: watch their frames through CDP
for (const [who, page] of [["TV", tv], ...phones.map((p) => [p.who, p])]) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  cdp.on("Network.webSocketFrameSent", (e) => sent.push([who, e.response.payloadData]));
}
await new Promise((r) => setTimeout(r, WATCH_MS));
await browser.close();

const pings = sent.filter(([, p]) => p === '{"t":"ping"}');
const other = sent.filter(([, p]) => p !== '{"t":"ping"}');
console.log(`idle ${WATCH_MS / 1000}s: ${pings.length} pings, ${other.length} other frames`);
const bad = [...errors, ...other.map(([who, p]) => `${who} sent ${p.slice(0, 80)}`)];
if (!pings.length) bad.push("no keep-alive pings seen (is the watcher working?)");
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
console.log("ok: an idle room only gets auto-answered pings");
