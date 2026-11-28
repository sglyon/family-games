// End-to-end Charades against a running worker: N simulated phones, 2 teams, short turns.
// Usage: node test/sim-charades.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 6);
const WS = BASE.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  c.act = (a, extra = {}, scope = "room") => ws.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  c.g = (a, extra) => c.act(a, extra, "game");
  c.until = (pred, ms = 4000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout; phase=" + c.state?.game?.phase)), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const players = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=C${i}&avatar=${encodeURIComponent("🐼")}`);
  await p.open; players.push(p);
}
await host.until((s) => s.room.players.length === N);
assert(host.state.room.games.some((g) => g.id === "charades"), "charades is in the lobby list");

host.act("startGame", { game: "charades", opts: { turnSeconds: 10, rounds: 2, deck: "mix", skips: true, showCategory: true } });
await host.until((s) => s.game?.kind === "charades" && s.game.phase === "ready");
assert(host.state.game.opts.rounds === 2 && host.state.game.opts.deck === "mix", "options applied");

// Name Game acts are not Charades acts: dropped without breaking anything
host.g("fillRandom"); host.g("submit", { text: "x" });
host.g("bogus");
await sleep(150);
assert(host.state.game.phase === "ready", "other games' acts are ignored");

const byId = () => Object.fromEntries(players.map((p) => [p.state.me.id, p]));
let turns = 0, scored = 0, sawUndo = false, sawSkip = false, sawTimeout = false;
const seenGivers = new Set();
while (true) {
  const s = await host.until((s) => ["ready", "turnEnd", "gameOver"].includes(s.game.phase), 15000);
  const g = s.game;
  if (g.phase === "gameOver") break;
  if (g.phase === "turnEnd") {
    const giver = byId()[g.giver];
    // the actor's own phone can move on too
    giver.g("nextTurn");
    await host.until((s) => s.game.phase !== "turnEnd");
    continue;
  }
  const giver = byId()[g.giver];
  seenGivers.add(g.giver);
  turns++;
  giver.g("startTurn");
  await giver.until((s) => s.game.phase === "turn" && s.game.card);
  await sleep(60);
  const others = players.filter((p) => p !== giver);
  assert(others.every((p) => p.state.game.card === null) && host.state.game.card === null, `turn ${turns}: only the actor sees the card`);
  assert(host.state.game.category === giver.state.game.card.cat, `turn ${turns}: TV shows the category`);
  for (let k = 0; k < 3; k++) {
    const cur = giver.state.game;
    if (cur.phase !== "turn" || !cur.card) break;
    if (k === 1 && !sawSkip) {
      giver.g("skip", { card: cur.card.id });
      await giver.until((s) => s.game.card?.id !== cur.card.id);
      sawSkip = true;
      continue;
    }
    giver.g("got", { card: cur.card.id });
    giver.g("got", { card: cur.card.id }); // double tap
    await giver.until((s) => s.game.turnGotCount > cur.turnGotCount);
    if (!sawUndo) {
      giver.g("undo");
      await giver.until((s) => s.game.turnGotCount === cur.turnGotCount);
      assert(giver.state.game.card.text === cur.card.text, "undo puts the card back");
      sawUndo = true;
      giver.g("got", { card: giver.state.game.card.id });
      await giver.until((s) => s.game.turnGotCount > cur.turnGotCount);
    }
  }
  await sleep(60);
  const got = giver.state.game.turnGotCount;
  assert(host.state.game.turnGot.length === got, `turn ${turns}: TV sees ${got} guessed cards live`);
  scored += got;
  if (turns === 1) {
    host.g("endTurn");
    await host.until((s) => s.game.phase === "turnEnd");
    assert(host.state.game.lastEnd === "host", "host can end a turn early");
  } else {
    await host.until((s) => s.game.phase !== "turn", 12000);
    if (host.state.game.lastEnd === "time") sawTimeout = true;
  }
  if (turns === 1) assert(host.state.game.turnPassed.length === 1, "passed card shown after the turn");
}
const fin = host.state.game;
assert(turns === 4, `2 rounds × 2 teams = ${turns} turns`);
assert(seenGivers.size === 4, "a different actor each turn");
assert(fin.totals.reduce((a, b) => a + b, 0) === scored, `totals add up (${scored})`);
assert(sawTimeout, "server timer ended a turn");

host.ws.close();
const host2 = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host2.until((s) => s.game?.phase === "gameOver");
assert(true, "TV refresh restores the game");
players[0].g("playAgain"); // first player is the helper
await host2.until((s) => s.game.phase === "ready" && s.game.totals.every((x) => x === 0) && s.game.round === 0);
assert(true, "helper can start a new game");
host2.act("endGame");
await host2.until((s) => !s.room.gameId);
assert(true, "back to lobby");
for (const p of players) p.ws.close();
host2.ws.close();
console.log("ALL PASSED");
process.exit(0);
