// End-to-end Agent Grid against a running worker: players on 3 teams play two rounds over
// WebSockets. Clue givers read the key from their own view and guessers tap their team's cards,
// so the rounds end by a team finding all its cards. We check the key never reaches the TV or a
// guesser's phone mid-round, and that every phone sees the whole key once the round is over.
// Usage: node test/sim-agentgrid.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");
const N = Number(process.argv[3] || 7);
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
host.act("startGame", { game: "agentgrid", opts: { rounds: 2, size: 20, deck: "words" } }, "room");
await host.until((s) => s.game?.kind === "agentgrid" && s.game.phase === "clue");
assert(true, `${N} players on 3 teams, game started`);
const pid = (p) => p.welcome.pid;
const phoneOf = (id) => phones.find((p) => pid(p) === id);
const sync = (v) => Promise.all([host, ...phones].map((c) => c.until((s) => s.game?.phase === v.phase && s.game.turn === v.turn && s.game.cards.filter((c) => c.openedBy !== null).length === v.cards.filter((c) => c.openedBy !== null).length)));

let checked = false;
for (let round = 1; round <= 2; round++) {
  await host.until((s) => s.game.phase === "clue" && s.game.round === round);
  const g0 = host.state.game;
  assert(g0.cards.length === 20 && g0.cards.every((c) => c.owner === null), `round ${round}: the TV sees 20 face-down cards and no key`);
  for (let turn = 0; turn < 40 && host.state.game.phase !== "roundOver"; turn++) {
    const g = host.state.game;
    const giverId = g.givers.find((x) => x.team === g.turn).pid;
    const giver = phoneOf(giverId);
    await sync(g);
    const key = giver.state.game;
    assert(key.isGiver && key.cards.every((c) => c.owner !== null), "the clue giver sees the whole key");
    if (!checked) {
      for (const p of phones) if (!p.state.game.isGiver) assert(p.state.game.cards.every((c) => c.owner === null || c.openedBy !== null), `${pid(p)} (a guesser) sees no secret cards`);
      checked = true;
    }
    const mine = key.cards.filter((c) => c.owner === g.turn && c.openedBy === null);
    giver.act("agClue", { word: "", count: Math.min(mine.length, 3) });
    await host.until((s) => s.game.phase === "guess" || !!giver.errors.length);
    if (giver.errors.length) { assert(giver.errors[0] === "Type your clue word first", "typed clues need a word"); giver.errors.length = 0; giver.act("agClue", { word: "zzyzx", count: Math.min(mine.length, 3) }); await host.until((s) => s.game.phase === "guess"); }
    const guesser = phones.find((p) => p.state.me.team === g.turn && pid(p) !== giverId) ?? host;
    for (const c of mine.slice(0, 3)) {
      if (host.state.game.phase !== "guess") break;
      const before = host.state.game.version;
      guesser.act("agTap", { card: c.id });
      await host.until((s) => s.game.pointed === c.id);
      guesser.act("agTap", { card: c.id });
      await host.until((s) => s.game.cards[c.id].openedBy !== null);
    }
    if (host.state.game.phase === "guess") { guesser.act("agStop"); await host.until((s) => s.game.phase !== "guess"); }
  }
  const end = host.state.game;
  assert(end.phase === "roundOver" && end.end?.kind === "found", `round ${round}: ${host.state.room.teams[end.end.team].name} found all their cards`);
  await Promise.all(phones.map((p) => p.until((s) => s.game.phase === "roundOver")));
  assert(phones.every((p) => p.state.game.cards.every((c) => c.owner !== null)), "after the round every phone sees the key");
  host.act("next");
}
await host.until((s) => s.game.phase === "gameOver");
assert(host.state.game.winners.length >= 1, `game over, winners: ${host.state.game.winners.map((t) => host.state.room.teams[t].name).join(", ")}`);
const errs = phones.flatMap((p) => p.errors);
assert(errs.length === 0, `no refusals (${errs.join("; ")})`);
for (const c of [host, ...phones]) c.ws.close();
console.log("ALL PASSED");
