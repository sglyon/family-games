// End-to-end Rank It against a running worker: N phones play a guess-mode game (everyone ranks
// once) and two crowd rounds. Checks scoring, the ranker rotation, and that no order reaches the
// TV or another phone before the reveal.
// Usage: node test/sim-rankit.mjs [baseUrl] [players]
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
const pid = (p) => p.welcome.pid;
const byPid = Object.fromEntries(phones.map((p) => [pid(p), p]));
const ITEMS = 4;
const reversed = [3, 2, 1, 0];
const straight = [0, 1, 2, 3];
const enter = async (p, order) => {
  for (const i of order) p.act("rkTap", { item: i });
  await p.until((s) => s.game.me.draft.length === order.length);
  p.act("rkLock");
};

// ---------- guess mode, everyone ranks once ----------
host.act("startGame", { game: "rankit", opts: { mode: "guess", items: ITEMS, rounds: 0, seconds: 0 } }, "room");
await host.until((s) => s.game?.kind === "rankit" && s.game.phase === "rank");
assert(host.state.game.rounds === N, `${N} players, ${N} rounds`);
const expected = Object.fromEntries(phones.map((p) => [pid(p), 0]));
const rankers = [];
for (let round = 1; round <= N; round++) {
  await Promise.all([host, ...phones].map((c) => c.until((s) => s.game?.phase === "rank" && s.game.round === round)));
  const ranker = host.state.game.ranker;
  rankers.push(ranker);
  // the ranker goes reversed; the first guesser matches, the rest go straight (0 spots)
  const guessers = phones.filter((p) => pid(p) !== ranker);
  for (const [k, p] of guessers.entries()) await enter(p, k === 0 ? reversed : straight);
  await host.until((s) => s.game.done.length === N - 1);
  assert(host.state.game.phase === "rank", `round ${round}: waits for the ranker`);
  await enter(byPid[ranker], reversed);
  await host.until((s) => s.game.phase === "reveal" && s.game.round === round);
  const r = host.state.game.result;
  assert(JSON.stringify(r.answer) === JSON.stringify(reversed), `round ${round}: answer is the ranker's order`);
  expected[pid(guessers[0])] += ITEMS + 2;
  expected[ranker] += ITEMS + 2;
  assert(r.best.length === 1 && r.best[0] === pid(guessers[0]), `round ${round}: best guesser`);
  for (const c of [host, ...phones]) {
    const early = c.log.filter((s) => s.game?.kind === "rankit" && s.game.round === round && s.game.phase === "rank");
    assert(early.every((s) => s.game.result === null), `round ${round}: ${c === host ? "TV" : "a phone"} got no result early`);
  }
  for (const p of guessers) {
    const mine = p.log.filter((s) => s.game?.phase === "rank" && s.game.round === round);
    assert(mine.every((s) => !s.game.me.draft.length || s.game.me.draft.length <= ITEMS) && !mine.some((s) => JSON.stringify(s.game).includes('"draft":[3,2,1,0]') && p !== guessers[0]), `round ${round}: ${pid(p)} never saw the ranker's draft`);
  }
  assert(host.log.every((s) => s.game?.kind !== "rankit" || s.game.me.draft.length === 0), `round ${round}: the TV never gets a draft`);
  host.act("rkNext");
}
await host.until((s) => s.game.phase === "gameOver");
assert(new Set(rankers).size === N, "everyone ranked once: " + rankers.join(","));
const st = host.state.game.standings;
assert(st.every((x) => x.score === expected[x.pid]), "final scores match: " + JSON.stringify(st.map((x) => x.score)));

// ---------- crowd mode ----------
host.act("endGame", {}, "room");
await host.until((s) => !s.game);
host.act("startGame", { game: "rankit", opts: { mode: "crowd", items: ITEMS, rounds: 5, seconds: 0 } }, "room");
await host.until((s) => s.game?.kind === "rankit" && s.game.phase === "rank" && s.game.mode === "crowd");
await Promise.all(phones.map((p) => p.until((s) => s.game?.mode === "crowd")));
for (const [k, p] of phones.entries()) await enter(p, k === 0 ? reversed : straight);
await host.until((s) => s.game.phase === "reveal");
const r = host.state.game.result;
assert(JSON.stringify(r.answer) === JSON.stringify(straight), "crowd order is the majority's");
assert(r.deltas[pid(phones[1])] === ITEMS + 2 && !r.deltas[pid(phones[0])], "crowd scoring: matchers get it all, the odd one none");
assert(phones.every((p) => p.errors.length === 0) && host.errors.length === 0, "no errors: " + JSON.stringify([...host.errors, ...phones.flatMap((p) => p.errors)]));
process.exit(0);
