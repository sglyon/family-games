// End-to-end Twenty Questions against a running worker: 3 teams play a full game over WebSockets,
// and we check that the secret never reaches the TV or another phone before the reveal.
// Usage: node test/sim-twentyq.mjs [baseUrl]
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
host.act("startGame", { game: "twentyq", opts: { questions: 10, rounds: 1 } }, "room");
await host.until((s) => s.game?.kind === "twentyq" && s.game.phase === "pick");
assert(true, `${N} players on 3 teams, game started`);
const pid = (p) => p.welcome.pid;
const teamOf = (id) => host.state.room.players.find((p) => p.id === id).team;

const leaks = async () => {
  const g = host.state.game;
  await Promise.all(phones.map((p) => p.until((s) => s.game?.phase === g.phase && s.game.answerer === g.answerer)));
  if (g.phase !== "ask" && g.phase !== "pick") return;
  assert(host.state.game.secret === null, "TV never sees the secret mid-round");
  for (const p of phones) if (pid(p) !== g.answerer) assert(p.state.game.secret === null && p.state.game.choices.length === 0, `${pid(p)}'s phone has no secret`);
};

const answeredBy = new Set();
for (let round = 1; round <= 3; round++) {
  await host.until((s) => s.game.phase === "pick");
  const g0 = host.state.game;
  const ans = phones.find((p) => pid(p) === g0.answerer);
  answeredBy.add(g0.answerTeam);
  await ans.until((s) => s.game?.phase === "pick" && s.game.choices.length === 3);
  await leaks();
  // a phone that isn't the answerer is refused
  const other = phones.find((p) => pid(p) !== g0.answerer);
  other.act("tqChoose", { thing: ans.state.game.choices[0].id });
  await other.until(() => other.errors.length > 0);
  assert(other.errors.pop() === "Only the answerer picks", `round ${round}: only the answerer picks`);
  ans.act("tqChoose", { thing: ans.state.game.choices[1].id });
  await host.until((s) => s.game.phase === "ask");
  await leaks();
  assert(host.state.game.cat !== null, `round ${round}: TV shows the category hint`);
  const askers = [];
  if (round < 3) {
    for (let q = 0; q < (round === 1 ? 4 : 2); q++) {
      askers.push(host.state.game.askingTeam);
      const n = host.state.game.asked.length;
      ans.act("tqAnswer", { answer: q % 2 ? "no" : "yes" });
      await host.until((s) => s.game.asked.length === n + 1);
    }
    assert(!askers.includes(g0.answerTeam) && askers[0] !== askers[1], `round ${round}: the two other teams alternate asking`);
    const guesser = host.state.game.askingTeam;
    ans.act("tqAnswer", { answer: "right" });
    await host.until((s) => s.game.phase === "reveal");
    assert(host.state.game.outcome.kind === "guessed" && host.state.game.outcome.team === guesser, `round ${round}: team ${guesser} guessed it`);
  } else {
    for (let q = 0; q < 10; q++) {
      const n = host.state.game.asked.length;
      ans.act("tqAnswer", { answer: "no" });
      await host.until((s) => s.game.asked.length === n + 1 || s.game.phase === "reveal");
    }
    await host.until((s) => s.game.phase === "reveal");
    assert(host.state.game.outcome.kind === "stumped", `round ${round}: out of questions, answerer's team scores`);
  }
  assert(host.state.game.secret !== null, `round ${round}: the TV reveals the secret`);
  host.act("next");
}
await host.until((s) => s.game.phase === "gameOver");
assert(answeredBy.size === 3, "every team answered once");
const t = host.state.game.totals;
assert(t.reduce((a, b) => a + b, 0) === 2 + 2 + 1, `scores add up: ${t.join(", ")}`);
for (const c of [host, ...phones]) c.ws.close();
console.log("ALL PASSED");
