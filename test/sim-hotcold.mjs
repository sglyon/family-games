// End-to-end Hot or Cold against a running worker: N phones play a whole game, and we check that
// guesses stay private until the answer is out and the scores add up.
// Usage: node test/sim-hotcold.mjs [baseUrl] [players]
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
host.act("startGame", { game: "hotcold", opts: { rounds: ROUNDS, seconds: 20 } }, "room");
await host.until((s) => s.game?.kind === "hotcold" && s.game.phase === "guess");
assert(true, `${N} players, game started`);
const pid = (p) => p.welcome.pid;
const total = {};

for (let round = 1; round <= ROUNDS; round++) {
  await host.until((s) => s.game.phase === "guess" && s.game.round === round);
  const top = host.state.game.top;
  const guesses = phones.map((_, i) => Math.round((top * (i + 1)) / (N + 1)) + 1000 * round);
  // everyone but the last guesses; nobody else's number shows up anywhere yet
  phones.slice(0, -1).forEach((p, i) => p.act("hcGuess", { n: guesses[i] }));
  await host.until((s) => s.game.guessed.length === N - 1);
  await Promise.all(phones.map((p) => p.until((s) => s.game.guessed.length === N - 1)));
  assert(host.state.game.result === null && host.state.game.me.guess === null, `round ${round}: TV knows who guessed, not what`);
  phones.forEach((p, i) => {
    const mine = p.state.game.me.guess;
    if (i < N - 1 && mine !== guesses[i]) assert(false, `P${i} sees their own guess`);
    if (p.state.game.result !== null) assert(false, "no answer before the reveal");
  });
  // the last guess closes the round
  phones[N - 1].act("hcGuess", { n: guesses[N - 1] });
  await host.until((s) => s.game.phase === "reveal" && s.game.round === round);
  const r = host.state.game.result;
  assert(r.rows.length === N, `round ${round}: answer ${r.answer}, ${N} guesses ranked`);
  const offs = r.rows.map((x) => (x.heat === "bust" ? Infinity : Math.abs(x.guess - r.answer)));
  assert(offs.every((o, i) => i === 0 || o >= offs[i - 1]), "ranked closest first");
  assert(r.rows.some((x) => x.closest), "someone gets the closest bonus");
  for (const x of r.rows) total[x.pid] = (total[x.pid] ?? 0) + x.points;
  host.act("next");
}
await host.until((s) => s.game.phase === "gameOver");
const sc = host.state.game.scores;
assert(Object.keys(total).every((id) => (sc[id] ?? 0) === total[id]), "scores add up across rounds");
assert(host.state.game.winners.length >= 1, `winner: ${host.state.game.winners.join(", ")}`);
// a phone can't run the game, the helper can
phones[1].act("playAgain");
await new Promise((r) => setTimeout(r, 200));
assert(phones[1].errors.length > 0, "a regular phone can't restart");
phones[0].act("playAgain");
await host.until((s) => s.game?.phase === "guess" && s.game.round === 1);
assert(Object.keys(host.state.game.scores).length === 0, "play again starts fresh");
// clock runs out with nobody guessing
host.act("endGame", {}, "room");
host.act("startGame", { game: "hotcold", opts: { rounds: 5, seconds: 20 } }, "room");
await host.until((s) => s.game?.kind === "hotcold" && s.game?.phase === "guess" && Object.keys(s.game.scores).length === 0);
host.act("reveal");
await host.until((s) => s.game?.phase === "reveal");
assert(host.state.game.result.rows.length === 0, "host can call time with no guesses");
console.log("ALL PASSED");
process.exit(0);
