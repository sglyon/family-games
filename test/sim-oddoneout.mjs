// End-to-end Odd One Out against a running worker: N phones play every round to game over,
// and we check that no secret ever reaches the TV or the wrong phone.
// Usage: node test/sim-oddoneout.mjs [baseUrl] [players]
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
host.act("startGame", { game: "oddoneout", opts: { rounds: 3, clueSeconds: 10 } }, "room");
await host.until((s) => s.game?.kind === "oddoneout" && s.game.phase === "reveal");
assert(true, `${N} players, game started`);
const pid = (p) => p.welcome.pid;

for (let round = 1; round <= 3; round++) {
  await host.until((s) => s.game.phase === "reveal" && s.game.round === round);
  await Promise.all(phones.map((p) => p.until((s) => s.game?.phase === "reveal" && s.game.round === round)));
  const cards = Object.fromEntries(phones.map((p) => [pid(p), p.state.game.me.card]));
  const words = phones.map((p) => p.state.game.me.card).filter((c) => c.kind === "word").map((c) => c.word.word);
  const odd = phones.filter((p) => p.state.game.me.card.kind === "odd").map(pid);
  assert(odd.length === host.state.game.oddCount, `round ${round}: ${odd.length} odd one(s) got the blank card`);
  assert(new Set(words).size === 1, `round ${round}: everyone else shares "${words[0]}"`);
  const secret = words[0];
  for (const p of phones) p.act("seen");
  await host.until((s) => s.game.phase === "clues");
  assert(!odd.includes(host.state.game.speaker), "odd one doesn't speak first");
  // everyone takes their clue turn
  while (host.state.game.phase === "clues") {
    const spk = phones.find((p) => pid(p) === host.state.game.speaker);
    const t = host.state.game.turn;
    spk.act("doneClue");
    await host.until((s) => s.game.phase !== "clues" || s.game.turn !== t);
  }
  assert(host.state.game.phase === "vote", "clues done, voting open");
  // round 1: everyone catches the odd one; round 2: everyone picks a regular; round 3: split
  const regs = phones.map(pid).filter((x) => !odd.includes(x));
  for (const p of phones) {
    const me = pid(p);
    const target = round === 2 ? (me === regs[0] ? regs[1] : regs[0]) : odd.includes(me) ? regs[0] : odd[0];
    p.act("vote", { pid: target });
  }
  await host.until((s) => s.game.phase === "guess" || s.game.phase === "result");
  if (host.state.game.phase === "guess") {
    const o = phones.find((p) => pid(p) === odd[0]);
    await o.until((s) => s.game.me.choices.length > 0);
    const ch = o.state.game.me.choices;
    const pick = round === 1 ? ch.findIndex((w) => w.word === secret) : ch.findIndex((w) => w.word !== secret);
    o.act("guess", { choice: pick });
  }
  await host.until((s) => s.game.phase === "result");
  const rv = host.state.game.reveal;
  assert(rv.secret.word === secret && JSON.stringify([...rv.odd].sort()) === JSON.stringify([...odd].sort()), `round ${round}: reveal shows "${secret}" and the odd one`);
  if (round === 1) assert(rv.deltas[odd[0]] === 2, "caught odd one who named the word stole 2 points");
  if (round === 2) assert(rv.deltas[odd[0]] === 3, "odd one who got away scores 3");
  // no secret before the result, on the TV or any wrong phone
  // (a caught odd one's picture list holds the word among decoys, so their check stops before guessing)
  const leak = (log, phases) => log.filter((s) => s.game && phases.includes(s.game.phase) && s.game.round === round)
    .some((s) => JSON.stringify(s.game).includes(`"${secret}"`));
  assert(!leak(host.log, ["reveal", "clues", "vote", "guess"]), `round ${round}: TV never saw the word early`);
  for (const p of phones) if (odd.includes(pid(p))) assert(!leak(p.log, ["reveal", "clues", "vote"]), `round ${round}: odd one never saw the word early`);
  host.act("nextRound");
}
await host.until((s) => s.game.phase === "gameOver");
assert(Object.keys(host.state.game.scores).length === N, "game over with a score for everyone");
assert(phones.every((p) => p.errors.length === 0) && host.errors.length === 0, "no errors: " + JSON.stringify(phones.flatMap((p) => p.errors)));
process.exit(0);
