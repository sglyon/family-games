// End-to-end Two Truths and a Lie against a running worker: N phones write their sets, vote on
// every set to game over, and we check the lie never reaches a screen before its reveal.
// Usage: node test/sim-twotruths.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 5);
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
host.act("startGame", { game: "twotruths", opts: { voteSeconds: 0 } }, "room");
await host.until((s) => s.game?.kind === "twotruths" && s.game.phase === "write");
assert(true, `${N} players, game started`);
const pid = (p) => p.welcome.pid;
const lieOf = {};
const lieText = (i) => `P${i} rode a dragon`;

// take a set back and hand it in again
phones[0].act("submitSet", { statements: ["a", "b", "c"], lie: 0 });
await phones[0].until((s) => s.game.me.entry !== null);
phones[0].act("takeBackSet");
await phones[0].until((s) => s.game.me.entry === null);
assert(true, "a phone can take its set back");
phones.forEach((p, i) => {
  const lie = i % 3;
  const st = [`P${i} has a cat`, `P${i} likes soup`, `P${i} can whistle`];
  st[lie] = lieText(i);
  lieOf[pid(p)] = lieText(i);
  p.act("submitSet", { statements: st, lie });
});
await host.until((s) => s.game.phase === "vote");
assert(true, "writing closed when everyone was in");

const scores = Object.fromEntries(phones.map((p) => [pid(p), 0]));
const seen = new Set();
while (host.state.game.phase !== "gameOver") {
  const g = host.state.game;
  const teller = g.teller;
  assert(!seen.has(teller), `set ${g.told}/${g.total}: ${teller} tells once`);
  seen.add(teller);
  const lieAt = g.statements.indexOf(lieOf[teller]);
  await Promise.all(phones.map((p) => p.until((s) => s.game.phase === "vote" && s.game.teller === teller)));
  // the lie must not be marked anywhere before the reveal
  assert(g.lie === null && phones.every((p) => p.state.game.lie === null && (pid(p) === teller || p.state.game.me.myLie === null)), "no screen knows the lie yet");
  const tp = phones.find((p) => pid(p) === teller);
  await tp.until((s) => s.game.teller === teller);
  assert(tp.state.game.me.myLie === lieAt, "the teller's phone marks their lie");
  const voters = phones.filter((p) => pid(p) !== teller);
  voters.forEach((p, k) => {
    const choice = k % 2 === 0 ? lieAt : (lieAt + 1) % 3;
    if (choice === lieAt) scores[pid(p)] += 1; else scores[teller] += 1;
    p.act("voteLie", { choice });
  });
  await host.until((s) => s.game.phase === "reveal" && s.game.teller === teller);
  assert(host.state.game.lie === lieAt, "the reveal shows the lie");
  assert(Object.entries(scores).every(([p, n]) => host.state.game.scores[p] === n), "scores match");
  host.act("next");
  await host.until((s) => s.game.phase === "gameOver" || (s.game.phase === "vote" && s.game.teller !== teller));
}
assert(seen.size === N, "every set was told");
const errs = [host, ...phones].flatMap((c) => c.errors);
assert(errs.length === 0, `no refusals ${errs}`);
console.log("ALL PASSED");
process.exit(0);
