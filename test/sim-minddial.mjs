// End-to-end Mind Dial against a running worker: 3 teams play a full game over WebSockets,
// a dial drag streams to every screen, and the secret spot never reaches the TV or another phone before the reveal.
// Usage: node test/sim-minddial.mjs [baseUrl]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");
const N = 7;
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
host.act("setTeams", { n: 3 }, "room");
await host.until((s) => s.room.teamCount === 3 && new Set(s.room.players.map((p) => p.team)).size === 3);
host.act("startGame", { game: "minddial", opts: { turns: 1, seconds: 60, bets: true } }, "room");
await host.until((s) => s.game?.kind === "minddial" && s.game.phase === "clue");
assert(true, `${N} players on 3 teams, game started`);
const pid = (p) => p.welcome.pid;
const teamOf = (id) => host.state.room.players.find((p) => p.id === id).team;

const noLeaks = async () => {
  const g = host.state.game;
  await Promise.all(phones.map((p) => p.until((s) => s.game?.phase === g.phase && s.game.turnNo === g.turnNo)));
  if (g.phase === "reveal" || g.phase === "gameOver") return;
  assert(g.target === null, `${g.phase}: the TV never sees the secret spot`);
  for (const p of phones) if (pid(p) !== g.giver) assert(p.state.game.target === null, `${g.phase}: ${pid(p)}'s phone has no secret spot`);
};

const gave = new Set();
for (let turn = 1; turn <= 3; turn++) {
  await host.until((s) => s.game.phase === "clue");
  const g0 = host.state.game;
  gave.add(g0.team);
  const giver = phones.find((p) => pid(p) === g0.giver);
  await giver.until((s) => s.game?.phase === "clue" && s.game.turnNo === g0.turnNo);
  const target = giver.state.game.target;
  assert(typeof target === "number", `turn ${turn}: the clue-giver sees the secret spot (${target})`);
  await noLeaks();
  giver.act("mdSaid", { text: turn === 1 ? "a warm bath" : "" });
  await host.until((s) => s.game.phase === "dial");
  assert(turn !== 1 || host.state.game.clue === "a warm bath", `turn ${turn}: the typed clue reaches the TV`);
  await noLeaks();
  const mates = phones.filter((p) => teamOf(pid(p)) === g0.team && pid(p) !== g0.giver);
  const rival = phones.find((p) => teamOf(pid(p)) !== g0.team);
  rival.act("mdTurn", { pos: 3 });
  await rival.until(() => rival.errors.length > 0);
  assert(rival.errors.pop() === "It's not your team's turn", `turn ${turn}: another team can't turn the dial`);
  // a drag: a burst of moves from two teammates, ending on the target (turn 1), near it (turn 2), far (turn 3)
  const goal = turn === 1 ? target : turn === 2 ? Math.min(100, target + 8) : target > 50 ? 0 : 100;
  for (let k = 0; k <= 20; k++) mates[k % mates.length].act("mdTurn", { pos: 50 + ((goal - 50) * k) / 20 });
  await host.until((s) => s.game.dial === Math.round(goal));
  await Promise.all(phones.map((p) => p.until((s) => s.game.dial === Math.round(goal))));
  assert(true, `turn ${turn}: every screen followed the needle to ${Math.round(goal)}`);
  mates[0].act("mdLock");
  await host.until((s) => s.game.phase === "bet");
  await noLeaks();
  const bettors = phones.filter((p) => teamOf(pid(p)) !== g0.team);
  const side = target < Math.round(goal) ? "left" : "right";
  for (const b of bettors) b.act("mdBet", { side: turn === 3 ? side : side === "left" ? "right" : "left" });
  await host.until((s) => s.game.phase === "reveal");
  const o = host.state.game.outcome;
  const want = turn === 1 ? 4 : turn === 2 ? 3 : 0;
  assert(o.points === want && host.state.game.target === target, `turn ${turn}: reveal shows the spot, ${o.ring} for ${o.points}`);
  assert(o.bets.length === 2 && o.bets.every((b) => b.won === (turn === 3)), `turn ${turn}: bets scored (${o.bets.map((b) => b.won).join(",")})`);
  host.act("next");
}
await host.until((s) => s.game.phase === "gameOver");
assert(gave.size === 3, "every team gave a clue once");
const t = host.state.game.totals;
assert(t.reduce((a, b) => a + b, 0) === 4 + 3 + 0 + 2, `scores add up: ${t.join(", ")}`);
for (const c of [host, ...phones]) c.ws.close();
console.log("ALL PASSED");
