// End-to-end simulation of a Name Game against a running worker.
// Usage: node test/sim.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://localhost:8787";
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
    if (m.t === "fatal") c.fatal = m;
    c.waiters = c.waiters.filter((w) => !w());
  });
  c.closed = new Promise((r) => ws.on("close", (code) => r(code)));
  c.open = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  c.act = (a, extra = {}, scope = "room") => ws.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  c.g = (a, extra) => c.act(a, extra, "game");
  c.until = (pred, ms = 4000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout waiting; phase=" + c.state?.game?.phase + " got=" + c.state?.game?.turnGotCount + " deadline-now=" + (c.state?.game?.deadline - Date.now()))), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
assert(/^[A-Z]{4}$/.test(code), `room created ${code}`);
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const bad = client(`${WS}/ws/${code}?role=host&token=nope`);
assert((await bad.closed) === 4001, "bad host token rejected");

const players = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦊")}`);
  await p.open; players.push(p);
}
await host.until((s) => s.room.players.length === N);
assert(true, `${N} players joined`);
const counts = [0, 0];
host.state.room.players.forEach((p) => counts[p.team]++);
assert(Math.abs(counts[0] - counts[1]) <= 1, `teams balanced ${counts}`);
await sleep(100);
assert(players[0].state.controller === true && players[1].state.controller === false, "first player is helper");

// rejoin after "phone sleep"
const tok = players[1].welcome.token, pid1 = players[1].welcome.pid;
players[1].ws.close();
await host.until((s) => s.room.players.find((p) => p.id === pid1)?.connected === false);
assert(true, "disconnect shows as asleep");
players[1] = client(`${WS}/ws/${code}?role=player&token=${tok}`);
await players[1].open;
await host.until((s) => s.room.players.find((p) => p.id === pid1)?.connected === true);
assert(host.state.room.players.length === N, "rejoin with token keeps same player");
const stale = client(`${WS}/ws/${code}?role=player&token=deadbeef`);
assert((await stale.closed) === 4010, "unknown token asked to re-join");

// start the name game with short turns
host.act("startGame", { game: "namegame", opts: { namesPerPlayer: 2, turnSeconds: 10, skips: true } });
await host.until((s) => s.game?.phase === "submit");
assert(true, "game started in submit phase");
players[0].g("submit", { text: "Grandma" });
await players[0].until((s) => s.game?.myCards.length === 1);
players[1].g("submit", { text: "grandma!" });
await sleep(150);
assert(players[1].errors.some((e) => /already/.test(e)), "duplicate name rejected");
players[1].g("submit", { random: true });
await players[1].until((s) => s.game?.myCards.length === 1);
assert(!!players[1].state.game.myCards[0].emoji, "surprise me gives a picture card");
host.g("fillRandom");
await host.until((s) => s.game.totalCards === N * 2);
assert(true, "fill rest tops everyone up");
assert(players[2].state.game.card === null, "nobody sees cards in submit");

host.g("beginPlay");
await host.until((s) => s.game.phase === "ready");
const total = host.state.game.totalCards;

// play the whole game: the giver gets every card they see, sometimes skipping
let rounds = 0, turns = 0, sawTimeout = false, sawUndo = false;
const byId = () => Object.fromEntries(players.map((p) => [p.state.me.id, p]));
while (true) {
  const s = await host.until((s) => ["ready", "turnEnd", "roundEnd", "gameOver"].includes(s.game.phase));
  const g = s.game;
  if (g.phase === "gameOver") break;
  if (g.phase === "roundEnd") { rounds++; host.g("nextRound"); await host.until((s) => s.game.phase === "ready"); continue; }
  if (g.phase === "turnEnd") { host.g("nextTurn"); await host.until((s) => s.game.phase === "ready"); continue; }
  const giver = byId()[g.giver];
  turns++;
  // others must not see the card
  giver.g("startTurn");
  await giver.until((s) => s.game.phase === "turn" && s.game.card);
  await sleep(50);
  assert(players.filter((p) => p !== giver).every((p) => p.state.game.card === null) && host.state.game.card === null, `turn ${turns}: only giver sees the card`);
  // get 2 cards per turn, then let the timer run out (exercises alarm)
  for (let k = 0; k < 2; k++) {
    const cur = giver.state.game;
    if (cur.phase !== "turn" || !cur.card) break;
    giver.g("got", { card: cur.card.id });
    giver.g("got", { card: cur.card.id }); // double-tap must not double count
    await giver.until((s) => s.game.phase !== "turn" || s.game.turnGotCount === k + 1 || s.game.card?.id !== cur.card.id);
    if (!sawUndo && giver.state.game.phase === "turn" && giver.state.game.turnGotCount === 1) {
      giver.g("undo"); await giver.until((s) => s.game.turnGotCount === 0); sawUndo = true;
      const c2 = giver.state.game.card; giver.g("got", { card: c2.id }); await giver.until((s) => s.game.turnGotCount === 1 || s.game.phase !== "turn");
    }
  }
  if (giver.state.game.phase === "turn") {
    await host.until((s) => s.game.phase !== "turn", 12000);
    if (host.state.game.phase === "turnEnd") sawTimeout = true;
  }
}
const fin = host.state.game;
assert(fin.phase === "gameOver", `game over after ${turns} turns`);
assert(rounds === 2, "went through 3 rounds");
assert(sawTimeout, "server timer ended a turn");
assert(sawUndo, "undo worked");
const sum = fin.totals.reduce((a, b) => a + b, 0);
assert(sum === total * 3, `every card scored once per round (${sum} = ${total}×3)`);

// host screen refresh: reconnect as host and get full state
host.ws.close();
const host2 = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host2.until((s) => s.game?.phase === "gameOver");
assert(true, "host reconnect restores state");
host2.g("playAgain");
await host2.until((s) => s.game.phase === "ready" && s.game.totals.every((x) => x === 0));
assert(true, "play again resets scores with same hat");
host2.act("endGame");
await host2.until((s) => !s.room.gameId);
assert(true, "back to lobby");
for (const p of players) p.ws.close();
host2.ws.close();
console.log("ALL PASSED");
process.exit(0);
