// Changing a name or animal after joining: yourself, a guest on your phone, and the rules
// (no clashing names, no renaming someone else, rejoin by the new name).
// Usage: node test/sim-rename.mjs [baseUrl]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };

function client(url) {
  const ws = new WebSocket(url);
  const c = { ws, state: null, welcome: null, errors: [], waiters: [] };
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === "state") c.state = m;
    if (m.t === "welcome") c.welcome = m;
    if (m.t === "error") c.errors.push(m.msg);
    c.waiters = c.waiters.filter((w) => !w());
  });
  c.open = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  c.act = (a, extra = {}) => ws.send(JSON.stringify({ t: "act", scope: "room", a, ...extra }));
  c.until = (pred, ms = 4000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout")), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}
const who = (s, id) => s.room.players.find((p) => p.id === id);

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const mom = client(`${WS}/ws/${code}?role=player&name=Mom&avatar=${encodeURIComponent("🦊")}`);
await mom.open;
const dad = client(`${WS}/ws/${code}?role=player&name=Dad&avatar=${encodeURIComponent("🐼")}`);
await dad.open;
await host.until((s) => s.room.players.length === 2);
await mom.until(() => !!mom.welcome); await dad.until(() => !!dad.welcome);
const momId = mom.welcome.pid, dadId = dad.welcome.pid;

// yourself: name and animal, seen live on the TV
mom.act("rename", { name: "  Mama  ", avatar: "🐼" });
let s = await host.until((s) => who(s, momId).name === "Mama");
assert(who(s, momId).avatar === "🐼", "a player changes their name and animal; the TV shows it");
mom.act("rename", { name: "Mama", avatar: "not-an-animal" });
await sleep(150);
assert(who(host.state, momId).avatar === "🐼", "an unknown animal is ignored");

// clashing or empty names are refused
mom.act("rename", { name: "dad", avatar: "🐼" });
await sleep(150);
assert(mom.errors.some((e) => /already called/.test(e)) && who(host.state, momId).name === "Mama", "can't take someone else's name (any case)");
mom.act("rename", { name: "   ", avatar: "🐼" });
await sleep(150);
assert(mom.errors.some((e) => /name first/.test(e)), "an empty name is refused");
mom.act("rename", { name: "MAMA", avatar: "🐼" });
await host.until((s) => who(s, momId).name === "MAMA");
assert(true, "changing only the case of your own name is fine");

// guests on your phone
mom.act("addGuest", { name: "Ava", avatar: "" });
s = await mom.until((s) => s.room.players.length === 3);
const ava = s.room.players.find((p) => p.name === "Ava");
mom.act("rename", { pid: ava.id, name: "Ava Rose", avatar: "🦄" });
s = await host.until((s) => who(s, ava.id)?.name === "Ava Rose");
assert(who(s, ava.id).avatar === "🦄" && who(s, momId).name === "MAMA", "a phone renames its guest, not itself");
mom.act("seat", { pid: ava.id });
await mom.until((s) => s.device.seat === ava.id);
mom.act("rename", { name: "Avie", avatar: "🦄" });
await host.until((s) => who(s, ava.id)?.name === "Avie");
assert(who(host.state, momId).name === "MAMA", "playing as a guest, a rename (no pid) changes the guest");

// not someone else's
dad.act("rename", { pid: momId, name: "Bob", avatar: "🐼" });
dad.act("rename", { pid: ava.id, name: "Bob", avatar: "🐼" });
await sleep(150);
assert(dad.errors.filter((e) => /not one of yours/.test(e)).length === 2 && who(host.state, momId).name === "MAMA", "another phone can't rename you or your guests");
host.act("rename", { name: "TV", avatar: "🐼" });
await sleep(150);
assert(!host.state.room.players.some((p) => p.name === "TV"), "the TV can't rename anyone");

// mid-game too: names are read live, so a game in progress shows the new one
host.act("startGame", { game: "wouldyou", opts: {} });
await host.until((s) => s.room.gameId === "wouldyou");
dad.act("rename", { name: "Papa", avatar: "🦁" });
s = await host.until((s) => who(s, dadId).name === "Papa");
assert(who(s, dadId).avatar === "🦁", "renaming works during a game");

// a phone that lost its token rejoins by its NEW name
dad.ws.close();
await host.until((s) => !who(s, dadId).connected);
const dad2 = client(`${WS}/ws/${code}?role=player&name=papa&avatar=${encodeURIComponent("🐼")}`);
await dad2.open;
await dad2.until(() => !!dad2.welcome);
assert(dad2.welcome.pid === dadId && host.state.room.players.length === 3, "rejoining with the new name takes back the same seat");

console.log("ALL OK");
process.exit(0);
