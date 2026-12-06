// A second TV (another house on a video call) joins with just the room code, sees exactly what the
// TV sees, and can't change anything: what it sends is dropped. Usage: node test/sim-screen.mjs [baseUrl]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };

function client(url) {
  const ws = new WebSocket(url);
  const c = { ws, state: null, welcome: null, errors: [], closed: null, waiters: [] };
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === "state") c.state = m;
    if (m.t === "welcome") c.welcome = m;
    if (m.t === "error") c.errors.push(m.msg);
    c.waiters = c.waiters.filter((w) => !w());
  });
  ws.on("close", (code) => { c.closed = code; });
  c.open = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  c.act = (a, extra = {}, scope = "room") => ws.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  c.until = (pred, ms = 4000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout")), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const tv = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await tv.open;
const join = async (name) => { const c = client(`${WS}/ws/${code}?role=player&name=${name}&avatar=${encodeURIComponent("🦊")}`); await c.open; await c.until(() => !!c.welcome); return c; };
const mom = await join("Mom");
const kid = await join("Kid");
const kid2 = await join("Kid2");

const far = client(`${WS}/ws/${code}?role=screen`);
await far.open;
let s = await far.until((s) => s.room.players.length === 3);
assert(s.role === "screen" && !s.controller && s.me === null && s.device === null, "a second TV joins with only the room code, as a watcher");
assert(!far.welcome, "it gets no player seat");
s = await tv.until((s) => s.room.screens === 1);
assert(s.room.players.length === 3 && s.room.hostConnected, "the TV sees one more screen, and it isn't a player");

// it can't change anything
far.act("pickGame", { game: "wouldyou" });
far.act("setTeams", { n: 3 });
far.act("kick", { pid: kid.welcome.pid });
far.act("tv", { cmd: "rules", game: "wouldyou" });
far.act("startGame", { game: "wouldyou", opts: {} });
await sleep(300);
s = tv.state;
assert(s.room.pick.game !== "wouldyou" && s.room.teamCount === 2 && s.room.players.length === 3 && s.room.tv.seq === 0 && s.room.gameId === null, "what a second TV sends is dropped");
assert(far.errors.length === 0, "quietly: no refusals sent back");

// it follows the helper and the TV
mom.act("pickGame", { game: "wouldyou" });
await far.until((s) => s.room.pick.game === "wouldyou");
mom.act("tv", { cmd: "rules", game: "wouldyou" });
s = await far.until((s) => s.room.tv.show === "rules");
assert(s.room.tv.showGame === "wouldyou", "the helper's picks and TV commands reach the second TV");
mom.act("startGame", { game: "wouldyou", opts: {} });
s = await far.until((s) => s.game?.kind === "wouldyou");
const tvGame = (await tv.until((s) => s.game?.kind === "wouldyou")).game;
assert(JSON.stringify(Object.keys(s.game).sort()) === JSON.stringify(Object.keys(tvGame).sort()) && s.game.phase === tvGame.phase, "mid-game it gets the TV's own view");
far.act("endGame", {});
await sleep(200);
assert(tv.state.room.gameId === "wouldyou", "it can't quit the game either");

// leaving
far.ws.close();
s = await tv.until((s) => s.room.screens === 0);
assert(true, "the TV sees it go");
const many = [];
for (let i = 0; i < 6; i++) { const c = client(`${WS}/ws/${code}?role=screen`); await c.open; many.push(c); }
const extra = client(`${WS}/ws/${code}?role=screen`);
await extra.open.catch(() => {});
await sleep(300);
assert(extra.closed === 4009 || extra.ws.readyState !== 1, "a room takes at most 6 second TVs");
for (const c of [...many, tv, mom, kid, kid2]) c.ws.close();
console.log("second-TV sim passed");
