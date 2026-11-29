// End-to-end Simon Says against a running worker: N phones play a whole game. Phone 0 always does
// the right thing; the rest slip up now and then. We check that phones never see an open call, that
// the knocked-out stay out, and that phone 0 is the last one standing.
// Usage: node test/sim-simon.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 6);
const WS = BASE.replace(/^http/, "ws");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };

function client(url) {
  const ws = new WebSocket(url);
  const c = { ws, state: null, welcome: null, errors: [], waiters: [], log: [] };
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === "state") { c.state = m; c.log.push(m); }
    if (m.t === "welcome") c.welcome = m;
    if (m.t === "error") c.errors.push(m.msg);
    c.waiters = c.waiters.filter((w) => !w());
  });
  c.open = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  c.act = (a, extra = {}, scope = "game") => ws.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  c.until = (pred, ms = 8000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout; phase=" + c.state?.game?.phase)), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const phones = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦊")}`);
  await p.open; phones.push(p);
}
await host.until((s) => s.room.players.length === N);
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
const pid = (p) => p.welcome.pid;

host.act("startGame", { game: "simon", opts: { lives: 2, pace: "fast" } }, "room");
await host.until((s) => s.game?.kind === "simon" && s.game.phase === "ready");
assert(host.state.game.seated.length === N, `${N} players, countdown running`);
phones[1].act("simonTap", { color: "red" });
await phones[1].until(() => phones[1].errors.length > 0);
assert(/Wait for Simon/.test(phones[1].errors.at(-1)), "no tapping during the countdown");

const COLORS = ["red", "blue", "yellow", "green"];
let calls = 0, tricks = 0, knocked = new Set();
while (true) {
  const s = await host.until((s) => s.game.phase === "gameOver" || (s.game.phase === "call" && s.game.n > calls), 15000);
  if (s.game.phase === "gameOver") break;
  const g = s.game;
  calls = g.n;
  assert(g.call && g.call.n === calls, `call ${calls}: TV hears "${g.call.simon ? "Simon says " : ""}tap ${g.call.color}"`);
  if (!g.call.simon) tricks++;
  await Promise.all(phones.map((p) => p.until((ps) => ps.game.phase !== "call" || ps.game.n === calls)));
  for (const p of phones) if (p.state.game.phase === "call" && p.state.game.call !== null) assert(false, "a phone saw the open call");
  // Phone 0 is perfect. The others: right most of the time, sometimes wrong color, sometimes fooled.
  phones.forEach((p, i) => {
    if (knocked.has(pid(p))) return;
    const r = Math.random();
    if (g.call.simon) {
      if (i === 0 || r < 0.75) p.act("simonTap", { color: g.call.color });
      else if (r < 0.88) p.act("simonTap", { color: COLORS.find((c) => c !== g.call.color) });
      // else: too slow
    } else if (i !== 0 && r < 0.3) p.act("simonTap", { color: g.call.color });
  });
  const after = await host.until((s) => s.game.phase !== "call" || s.game.n !== calls, 15000);
  const ag = after.game;
  for (const [id, miss] of Object.entries(ag.misses)) {
    if (id === pid(phones[0])) assert(false, "the perfect player lost a life");
    if (!["slow", "wrong", "tricked"].includes(miss)) assert(false, "a miss has a reason");
  }
  for (const id of ag.seated) if (ag.lives[id] === 0) knocked.add(id);
  // anyone knocked out gets refused if they try again
  const out = phones.find((p) => knocked.has(pid(p)));
  if (out && ag.phase === "result") {
    const before = out.errors.length;
    out.act("simonTap", { color: "red" });
    await out.until(() => out.errors.length > before);
  }
}
const g = host.state.game;
assert(g.winners.length >= 1 && g.winners.includes(pid(phones[0])), `game over after ${calls} calls (${tricks} tricks); P0 is among the winners`);
assert(g.standings[0].place === 1 && g.standings.length === N, "standings rank everyone");
assert(phones.slice(1).every((p) => p.errors.every((e) => /Wait for Simon|You're out|Too late/.test(e))), "the only refusals were the expected ones");

host.act("playAgain");
await host.until((s) => s.game.phase === "ready");
assert(Object.values(host.state.game.lives).every((l) => l === 2), "play again: everyone back in with full lives");
host.act("endGame", {}, "room");
await host.until((s) => s.game === null);
assert(true, "back to the lobby");
for (const c of [host, ...phones]) c.ws.close();
process.exit(0);
