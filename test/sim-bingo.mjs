// End-to-end Family Bingo against a running worker: N phones (phone 0 also carries two kids
// without phones) play two rounds called by tap. Phones daub what's called; the first card with
// the pattern shouts. We check that uncalled squares and early BINGOs are refused, that one phone
// can daub and shout for its guests, that the server's checks hold, and the scores at the end.
// Usage: node test/sim-bingo.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 6);
const WS = BASE.replace(/^http/, "ws");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };

function client(url) {
  const ws = new WebSocket(url);
  const c = { ws, state: null, welcome: null, errors: [], waiters: [] };
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === "state") c.state = m;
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
  c.refused = async (re) => { const n = c.errors.length; await c.until(() => c.errors.length > n); return re.test(c.errors.at(-1)); };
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
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
const mom = phones[0];
mom.act("addGuest", { name: "Kid1", avatar: "" }, "room");
mom.act("addGuest", { name: "Kid2", avatar: "" }, "room");
await host.until((s) => s.room.players.length === N + 2);
const pid = (p) => p.welcome.pid;

host.act("startGame", { game: "bingo", opts: { deck: "numbers", size: 5, pattern: "line", rounds: 2, pace: "manual" } }, "room");
await host.until((s) => s.game?.kind === "bingo" && s.game.phase === "ready");
assert(host.state.game.playing === N + 2, `${N + 2} cards dealt (two of them for guests)`);
await mom.until((s) => s.game?.cards?.length === 3);
await Promise.all(phones.map((p) => p.until((s) => s.game?.kind === "bingo")));
const [mine, kid1, kid2] = mom.state.game.cards;
assert(mine.pid === pid(mom) && kid1.pid !== kid2.pid, "mom's phone holds her card and both kids'");
assert(phones[1].state.game.cards.length === 1 && host.state.game.cards.length === 0, "other phones hold one card, the TV none");
mom.act("bingoAuto", { pid: kid1.pid, on: true });
await mom.until((s) => s.game.cards[1].auto);
assert(true, "auto dots on for one kid");
phones[1].act("bingoAuto", { pid: kid1.pid, on: true });
assert(await phones[1].refused(/someone else's/), "another phone can't touch the kid's card");
phones[1].act("bingoNext");
assert(await phones[1].refused(/host or helper/), "only the host or helper calls");

/** Each phone daubs every called square on its cards, by hand (auto cards excepted), and shouts when ready. */
const play = (p) => {
  const g = p.state.game;
  if (g.phase !== "calling" && g.phase !== "bingo") return;
  const called = new Set(g.calls);
  for (const c of g.cards) {
    if (c.claimed) continue;
    if (c.ready) { p.act("bingoClaim", { pid: c.pid }); continue; }
    if (!c.auto) c.cells.forEach((k, i) => { if (k !== -1 && called.has(k) && !c.daubed[i]) p.act("bingoDaub", { pid: c.pid, cell: i }); });
  }
};

for (let round = 1; round <= 2; round++) {
  await host.until((s) => s.game.phase === "ready" && s.game.round === round, 15000);
  host.act("bingoNext");
  await host.until((s) => s.game.phase === "calling" && s.game.calls.length === 1);
  if (round === 1) {
    const g = phones[1].state.game;
    const uncalled = g.cards[0].cells.findIndex((k) => k !== -1 && !g.calls.includes(k));
    phones[1].act("bingoDaub", { pid: pid(phones[1]), cell: uncalled });
    assert(await phones[1].refused(/Not called yet/), "can't daub a square that hasn't been called");
    phones[1].act("bingoClaim", { pid: pid(phones[1]) });
    assert(await phones[1].refused(/Not yet/), "an early BINGO is refused");
  }
  let n = 1;
  while (host.state.game.phase === "calling") {
    await Promise.all(phones.map((p) => p.until((s) => s.game.calls.length >= n)));
    phones.forEach(play);
    await new Promise((r) => setTimeout(r, 120));
    phones.forEach(play);
    await new Promise((r) => setTimeout(r, 120));
    if (host.state.game.phase !== "calling") break;
    host.act("bingoNext");
    n++;
    await host.until((s) => s.game.phase !== "calling" || s.game.calls.length >= n);
  }
  const s = await host.until((s) => s.game.phase === "bingo");
  assert(s.game.winners.length >= 1, `round ${round}: BINGO after ${s.game.calls.length} calls by ${s.game.winners.length} player(s)`);
  const w = s.game.wins[0];
  const called = new Set([...s.game.calls, -1]);
  assert(w.line.length === 5 && w.line.every((i) => called.has(w.cells[i])), "the winning line is all called squares");
  phones.forEach(play); // anyone else with it on this call gets to share
  const over = await host.until((s) => s.game.phase === "roundOver" || s.game.phase === "gameOver", 10000);
  assert(over.game.history.length === round, `round ${round} scored: ${over.game.history[round - 1].winners.length} winner(s)`);
  if (over.game.phase === "roundOver") host.act("bingoNext");
}
const end = await host.until((s) => s.game.phase === "gameOver");
const total = end.game.standings.reduce((a, r) => a + r.score, 0);
assert(total === end.game.history.reduce((a, h) => a + h.winners.length, 0), `standings add up (${total} round wins)`);
const pending = phones.flatMap((p) => p.errors.filter((e) => !/Not called yet|Not yet|someone else|host or helper|over|Too late/.test(e)));
assert(pending.length === 0, `no unexpected refusals ${pending.join("; ")}`);
host.act("playAgain");
await host.until((s) => s.game.phase === "ready" && s.game.round === 1);
assert(true, "play again deals new cards");
phones.forEach((p) => p.ws.close()); host.ws.close();
console.log("ALL PASSED");
