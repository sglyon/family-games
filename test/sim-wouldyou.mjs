// End-to-end Would You Rather against a running worker: N phones play every question to game over.
// Checks the split and scoring, and that no answer reaches the TV or another phone before the reveal.
// Usage: node test/sim-wouldyou.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 7);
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
  c.until = (pred, ms = 5000) => new Promise((res, rej) => {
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
const ROUNDS = 5;
host.act("startGame", { game: "wouldyou", opts: { rounds: ROUNDS, seconds: 0 } }, "room");
await host.until((s) => s.game?.kind === "wouldyou" && s.game.phase === "pick");
assert(true, `${N} players, game started`);
const pid = (p) => p.welcome.pid;
const expected = Object.fromEntries(phones.map((p) => [pid(p), 0]));

for (let round = 1; round <= ROUNDS; round++) {
  await Promise.all([host, ...phones].map((c) => c.until((s) => s.game?.phase === "pick" && s.game.round === round)));
  // odd rounds: A wins by one; even rounds: B wins by one. Half the table calls each side.
  const picks = phones.map((_, i) => (round % 2 ? (i < Math.ceil(N / 2) ? "a" : "b") : (i < Math.floor(N / 2) ? "a" : "b")));
  const calls = phones.map((_, i) => (i % 2 ? "b" : "a"));
  phones.forEach((p, i) => p.act("wyrPick", { side: picks[i] }));
  // nobody but the picker sees a pick before the reveal
  await Promise.all(phones.map((p, i) => p.until((s) => s.game.me.pick === picks[i])));
  phones.slice(0, -1).forEach((p, i) => p.act("wyrCall", { side: calls[i] }));
  await host.until((s) => s.game.done.length === N - 1);
  assert(host.state.game.phase === "pick", `round ${round}: still open with one call missing`);
  phones.at(-1).act("wyrCall", { side: calls.at(-1) });
  await host.until((s) => s.game.phase === "reveal" && s.game.round === round);
  const r = host.state.game.result;
  const aN = picks.filter((x) => x === "a").length;
  const most = aN * 2 === N ? null : aN * 2 > N ? "a" : "b";
  assert(r.a.length === aN && r.b.length === N - aN && r.most === most, `round ${round}: split ${r.a.length}-${r.b.length}, most ${r.most}`);
  phones.forEach((p, i) => { if (most === null || calls[i] === most) expected[pid(p)] += 1; });
  for (const c of [host, ...phones]) {
    const early = c.log.filter((s) => s.game?.kind === "wouldyou" && s.game.round === round && s.game.phase === "pick");
    assert(early.every((s) => s.game.result === null), `round ${round}: ${c === host ? "TV" : "a phone"} got no result early`);
  }
  phones.forEach((p, i) => {
    const mine = p.log.filter((s) => s.game?.phase === "pick" && s.game.round === round);
    assert(mine.every((s) => s.game.me.pick === null || s.game.me.pick === picks[i]), `round ${round}: P${i} only ever saw their own pick`);
  });
  host.act("wyrNext");
}
await host.until((s) => s.game.phase === "gameOver");
const st = host.state.game.standings;
assert(st.length === N && st.every((x) => x.score === expected[x.pid]), "final scores match: " + JSON.stringify(st.map((x) => x.score)));
assert(phones.every((p) => p.errors.length === 0) && host.errors.length === 0, "no errors: " + JSON.stringify(phones.flatMap((p) => p.errors)));
process.exit(0);
