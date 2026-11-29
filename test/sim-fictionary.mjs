// End-to-end Fictionary against a running worker: N phones write fakes, vote and play every word to
// game over, and we check that no fake or meaning reaches a screen before it should.
// Usage: node test/sim-fictionary.mjs [baseUrl] [players]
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
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦉")}`);
  await p.open; phones.push(p);
}
await host.until((s) => s.room.players.length === N);
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
const ROUNDS = 3;
host.act("startGame", { game: "fictionary", opts: { rounds: ROUNDS, writeSeconds: 60, maxFakes: 6 } }, "room");
await host.until((s) => s.game?.kind === "fictionary" && s.game.phase === "write");
assert(true, `${N} players, game started`);
const pid = (p) => p.welcome.pid;

for (let round = 1; round <= ROUNDS; round++) {
  await host.until((s) => s.game?.phase === "write" && s.game.round === round);
  await Promise.all(phones.map((p) => p.until((s) => s.game?.phase === "write" && s.game.round === round)));
  const word = host.state.game.word.word;
  const writers = phones.filter((p) => p.state.game.me.writer);
  assert(writers.length === Math.min(N, 6), `round ${round} "${word}": ${writers.length} writers`);
  // the first writer taps a box fake (a kid who can't type); the rest write their own
  const fakes = {};
  writers.forEach((p, i) => {
    const text = i === 0 ? p.state.game.me.boxFakes[0] : `FAKE-${round}-${pid(p)}`;
    fakes[pid(p)] = text;
    p.act("writeFake", { text });
  });
  await host.until((s) => s.game.phase === "vote");
  await Promise.all(phones.map((p) => p.until((s) => s.game.phase === "vote")));
  const ballot = host.state.game.ballot;
  assert(ballot.length === writers.length + 1, `ballot has ${writers.length} fakes and the real one`);
  // round 1: everyone votes for writer 1's fake (or, for writer 1, writer 2's); then a spread
  const target = (p, k) => {
    const mine = p.state.game.me.mine;
    const options = ballot.filter((e) => !mine.includes(e.id));
    return options[(k + round) % options.length].id;
  };
  phones.forEach((p, k) => p.act("pickMeaning", { id: target(p, k) }));
  await host.until((s) => s.game.phase === "reveal");
  const rv = host.state.game.reveal;
  assert(rv && rv.lines.length === ballot.length && rv.meaning.length > 0, `round ${round}: reveal shows "${word}" means "${rv.meaning}"`);
  const total = Object.values(rv.deltas).reduce((a, b) => a + b, 0);
  const expect = rv.lines.reduce((a, l) => a + (l.source === "real" ? 2 * l.voters.length : l.voters.length * l.authors.length), 0);
  assert(total === expect, `round ${round}: points add up (${total})`);
  // nothing leaked before the reveal
  const before = (log) => log.filter((s) => s.game?.round === round && (s.game.phase === "write" || s.game.phase === "vote"));
  const leaked = (log, needle) => before(log).some((s) => JSON.stringify(s.game).includes(needle));
  assert(before(host.log).every((s) => s.game.reveal === null), `round ${round}: no reveal data before the reveal`);
  for (const p of writers.slice(1)) {
    const mine = fakes[pid(p)];
    const others = phones.filter((q) => q !== p);
    const early = others.some((q) => before(q.log).filter((s) => s.game.phase === "write").some((s) => JSON.stringify(s.game).includes(mine)));
    if (early) assert(false, `round ${round}: ${pid(p)}'s fake reached another phone while writing`);
    if (before(host.log).filter((s) => s.game.phase === "write").some((s) => JSON.stringify(s.game).includes(mine))) assert(false, "fake reached the TV while writing");
  }
  assert(true, `round ${round}: no fake left its phone while writing`);
  host.act("next");
}
await host.until((s) => s.game.phase === "gameOver");
assert(host.state.game.standings.length === N && host.state.game.winners.length >= 1, "game over: standings for everyone and a winner");
assert(phones.every((p) => p.errors.length === 0) && host.errors.length === 0, "no errors: " + JSON.stringify([...host.errors, ...phones.flatMap((p) => p.errors)]));
process.exit(0);
