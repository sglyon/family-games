// End-to-end Categories against a running worker: N phones write sheets, veto, and play every round.
// and we check that no secret ever reaches the TV or the wrong phone.
// Usage: node test/sim-categories.mjs [baseUrl] [players]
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
host.act("startGame", { game: "categories", opts: { rounds: 2, count: 4, seconds: 60 } }, "room");
await host.until((s) => s.game?.kind === "categories" && s.game.phase === "roll");
assert(true, `${N} players, game started`);
const pid = (p) => p.welcome.pid;

for (let round = 1; round <= 2; round++) {
  await host.until((s) => s.game.phase === "write" && s.game.round === round, 8000);
  const L = host.state.game.letter;
  // everyone shares answer 0 (no points), answer 1 is unique, answer 2 starts with the wrong letter
  const secret = `${L}zzsecret${round}`;
  phones.forEach((p, i) => p.act("fill", { cat: 1, text: i === 0 ? secret : `${L}unique${i}x${round}` }));
  await Promise.all(phones.map((p, i) => p.until((s) => s.game.me.sheet[1] !== "")));
  assert(!JSON.stringify(host.log.filter((s) => s.game?.phase === "write")).includes(secret), `round ${round}: TV never sees a sheet while writing`);
  assert(phones.slice(1).every((p) => !JSON.stringify(p.log).includes(secret)), `round ${round}: other phones never see it`);
  phones.forEach((p, i) => p.act("finish", { answers: [`${L}same`, i === 0 ? secret : `${L}unique${i}x${round}`, `Q${i}wrong`, ""] }));
  await host.until((s) => s.game.phase === "review");
  const g0 = host.state.game.groups;
  assert(g0.length === 1 && g0[0].authors.length === N && g0[0].points === 0, `round ${round}: matching answers merge and score nothing`);
  host.act("nextCat");
  await host.until((s) => s.game.review === 1);
  // everyone else vetoes P0's answer: it's struck
  const key = host.state.game.groups.find((g) => g.authors.includes(pid(phones[0]))).key;
  phones.slice(1).forEach((p) => p.act("veto", { key }));
  await host.until((s) => s.game.groups.find((g) => g.key === key)?.valid === false);
  assert(true, `round ${round}: vetoes strike an answer`);
  host.act("nextCat");
  await host.until((s) => s.game.review === 2);
  assert(host.state.game.groups.every((g) => !g.valid), `round ${round}: wrong-letter answers are out`);
  host.act("nextCat");
  await host.until((s) => s.game.review === 3);
  host.act("nextCat");
  await host.until((s) => s.game.phase === "result");
  const d = host.state.game.deltas;
  assert(d[pid(phones[0])] === 0 && phones.slice(1).every((p) => d[pid(p)] === 1), `round ${round}: unique answers score 1, struck ones 0`);
  host.act("nextRound");
}
await host.until((s) => s.game.phase === "gameOver");
assert(Object.keys(host.state.game.scores).length === N, "game over with a score for everyone");
assert(phones.every((p) => p.errors.length === 0) && host.errors.length === 0, "no errors: " + JSON.stringify(phones.flatMap((p) => p.errors)));
process.exit(0);
