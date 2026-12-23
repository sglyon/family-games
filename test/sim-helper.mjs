// The ⭐ helper runs the whole night from their phone: picks the game and its options (the TV shows
// the same pick), drives the TV's lessons and sound, sorts players, starts and quits games. Other
// phones can't. Usage: node test/sim-helper.mjs [baseUrl]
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

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const tv = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await tv.open;
const join = async (name) => { const c = client(`${WS}/ws/${code}?role=player&name=${name}&avatar=${encodeURIComponent("🦊")}`); await c.open; await c.until(() => !!c.welcome); return c; };
const mom = await join("Mom"); // first to join: the helper
const kid = await join("Kid");
const kid2 = await join("Kid2");
let s = await tv.until((s) => s.room.players.length === 3);
assert(s.room.vip === mom.welcome.pid && mom.state.controller && !kid.state.controller, "the first phone is the helper");
assert(s.room.pick.game === s.room.games[0].id && s.room.tv.seq === 0, "a new room has the first game picked and nothing sent to the TV");

// pick and options, from the helper's phone; the TV sees the same pick
mom.act("pickGame", { game: "wouldyou" });
s = await tv.until((s) => s.room.pick.game === "wouldyou");
assert(true, "the helper picks the game and the TV shows it");
mom.act("setOpt", { key: "rounds", value: 3 });
s = await tv.until((s) => s.room.pick.opts.rounds === 3);
assert(kid.state.room.pick.opts.rounds === 3, "the helper changes an option; every screen sees it");
mom.act("setOpt", { key: "nope", value: 1 });
mom.act("setOpt", { key: "rounds", value: "three" });
await sleep(150);
assert(mom.errors.length === 2 && tv.state.room.pick.opts.rounds === 3, "unknown options and wrong kinds are refused");
kid.act("pickGame", { game: "bingo" });
kid.act("setOpt", { key: "rounds", value: 5 });
kid.act("tv", { cmd: "teach", game: "wouldyou" });
await sleep(150);
assert(kid.errors.length === 3 && tv.state.room.pick.game === "wouldyou" && tv.state.room.tv.seq === 0, "other phones can't pick, set options, or drive the TV");

// the TV's lesson and sound, from the helper
mom.act("tv", { cmd: "teach", game: "wouldyou" });
s = await tv.until((s) => s.room.tv.seq === 1);
assert(s.room.tv.cmd === "teach" && s.room.tv.show === "teach" && s.room.tv.showGame === "wouldyou", "the helper starts Teach me on the TV");
mom.act("tv", { cmd: "next" });
s = await tv.until((s) => s.room.tv.seq === 2);
assert(s.room.tv.cmd === "next" && s.room.tv.show === "teach", "and steps it on");
mom.act("tv", { cmd: "close" });
mom.act("tv", { cmd: "mute" });
s = await tv.until((s) => s.room.tv.seq === 4);
assert(s.room.tv.show === null && s.room.tv.muted, "stops it, and turns the TV's sound off");
mom.act("tv", { cmd: "back" });
await sleep(150);
assert(mom.errors.length === 3, "back/next with no lesson playing is refused");

// only the TV says whether its browser lets sound out (the helper's phone shows a note until it does)
assert(tv.state.room.tv.audio === false, "a new TV counts as silent until it says otherwise");
mom.act("tv", { cmd: "audioOn" });
await sleep(150);
assert(mom.errors.at(-1) === "Only the TV can say that" && tv.state.room.tv.audio === false, "a phone can't claim the TV has sound");
tv.act("tv", { cmd: "audioOn" });
s = await mom.until((s) => s.room.tv.audio === true);
assert(s.room.tv.from === "tv", "the TV reports it can play sound, and the helper sees it");

// teams and players
mom.act("setTeams", { n: 3 });
s = await tv.until((s) => s.room.teamCount === 3);
mom.act("movePlayer", { pid: kid.welcome.pid, team: 2 });
s = await tv.until((s) => s.room.players.find((p) => p.id === kid.welcome.pid).team === 2);
assert(true, "the helper sets the teams and moves players");

// start with the picked options; quit from the phone
mom.act("startGame", { game: "wouldyou", opts: {} });
s = await tv.until((s) => s.room.gameId === "wouldyou");
assert(s.room.games.find((g) => g.id === "wouldyou").defaultOpts.rounds === 3, "the game starts with the options the helper picked");
mom.act("pickGame", { game: "bingo" });
await sleep(150);
assert(mom.errors.at(-1) === "Quit this game first" && tv.state.room.pick.game === "wouldyou", "no re-picking mid-game");
mom.act("tv", { cmd: "rules", game: "wouldyou" });
s = await tv.until((s) => s.room.tv.show === "rules");
assert(true, "the helper shows the rules on the TV mid-game");
mom.act("endGame");
s = await tv.until((s) => s.room.gameId === null);
assert(true, "the helper quits the game");

// passing the star
kid.act("setVip", { pid: kid.welcome.pid });
await sleep(150);
assert(tv.state.room.vip === mom.welcome.pid, "a phone can't make itself the helper");
mom.act("setVip", { pid: kid2.welcome.pid });
s = await tv.until((s) => s.room.vip === kid2.welcome.pid);
assert(!mom.state.controller || (await mom.until((s) => !s.controller)), "the helper hands the star to someone else");
tv.act("setVip", { pid: mom.welcome.pid });
await tv.until((s) => s.room.vip === mom.welcome.pid);
assert(true, "the TV can still pick the helper");

for (const c of [tv, mom, kid, kid2]) c.ws.close();
console.log("helper sim passed");
process.exit(0);
