// End-to-end Hot Potato against a running worker: N phones (one carrying a guest) play a whole
// game. Whoever holds the potato does their task and throws it on. We check that phones only see
// the task when the potato is on them, that the fuse never reaches a screen, that a guest's
// carrier can act for them, and that the game ends with the fewest pops winning.
// Usage: node test/sim-hotpotato.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 5);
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
  c.until = (pred, ms = 10000) => new Promise((res, rej) => {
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
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
// phone 0 carries a kid with no phone
phones[0].act("addGuest", { name: "Kid", avatar: "🐣" }, "room");
await host.until((s) => s.room.players.length === N + 1);
const kid = host.state.room.players.find((p) => p.name === "Kid").id;
const pid = (p) => p.welcome.pid;
const phoneOf = (id) => (id === kid ? phones[0] : phones.find((p) => pid(p) === id));

host.act("startGame", { game: "hotpotato", opts: { rounds: 3, fuse: "short", tasks: "mix" } }, "room");
await host.until((s) => s.game?.kind === "hotpotato" && s.game.phase === "ready");
assert(host.state.game.seated.length === N + 1, `${N} phones and a guest seated, countdown running`);

let rounds = 0, throws = 0, guestActs = 0, wrongs = 0;
const deadlineish = (g) => JSON.stringify(g).match(/"(len|right|armsAt|lockedUntil)"/);
while (true) {
  const s = await host.until((s) => s.game.phase === "live" || s.game.phase === "gameOver", 15000);
  if (s.game.phase === "gameOver") break;
  rounds = s.game.round.n;
  assert(!deadlineish(s.game), `round ${rounds} (${s.game.round.kind}): no fuse or answer on the TV`);
  // play until it pops
  while (true) {
    const g = (await host.until((s) => s.game.phase !== "live" || s.game.holder !== null)).game;
    if (g.phase !== "live") break;
    const holder = g.holder;
    const p = phoneOf(holder);
    const ps = await p.until((s) => s.game.phase !== "live" || (s.game.me.hot && s.game.holder === holder));
    if (ps.game.phase !== "live") break;
    for (const o of phones) if (o !== p && o.state.game.phase === "live" && o.state.game.holder === holder && o.state.game.task) assert(false, "a phone without the potato saw the task");
    if (holder === kid) guestActs++;
    const t = ps.game.task;
    if (t.kind === "tap") {
      // try tiles in order; wrong ones lock for a second
      for (let i = 0; i < 4; i++) {
        const before = p.state.game;
        if (before.armed || before.holder !== holder || before.phase !== "live") break;
        p.act("potatoTap", { i });
        const after = await p.until((s) => s.game.phase !== "live" || s.game.armed || s.game.task?.kind === "tap" && s.game.task.tiles[i].wrong || s.game.holder !== holder, 4000).catch(() => p.state);
        if (after.game.task?.kind === "tap" && after.game.task.tiles[i]?.wrong) { wrongs++; await new Promise((r) => setTimeout(r, 1050)); }
      }
    } else {
      await p.until((s) => s.game.phase !== "live" || s.game.task?.ready === true || s.game.holder !== holder, 4000).catch(() => {});
      p.act("potatoSaid");
    }
    const armed = await p.until((s) => s.game.phase !== "live" || s.game.armed || s.game.holder !== holder, 4000).catch(() => p.state);
    if (armed.game.phase !== "live" || armed.game.holder !== holder) continue;
    const targets = armed.game.me.targets;
    assert(targets.length > 0 && !targets.includes(holder), "throw targets exclude the holder");
    if (g.from) assert(!targets.includes(g.from), "no throwing straight back");
    p.act("potatoThrow", { to: Math.random() < 0.3 ? null : targets[Math.floor(Math.random() * targets.length)] });
    throws++;
    await host.until((s) => s.game.phase !== "live" || s.game.holder !== holder, 4000).catch(() => {});
  }
  const b = await host.until((s) => s.game.phase === "boom" || s.game.phase === "gameOver", 30000);
  if (b.game.phase === "boom") assert(b.game.popped && b.game.burns[b.game.popped] >= 1, `round ${rounds} popped on ${b.game.popped}`);
}
const g = host.state.game;
assert(rounds === 3, "three rounds played");
assert(throws > 3, `the potato got thrown (${throws} throws, ${wrongs} wrong taps)`);
const least = Math.min(...g.seated.map((id) => g.burns[id]));
assert(g.winners.length && g.winners.every((w) => g.burns[w] === least), "fewest pops win");
assert(Object.values(g.burns).reduce((a, b) => a + b, 0) === 3, "one pop per round");
console.log(`guest held it ${guestActs} times`);
host.act("playAgain");
await host.until((s) => s.game.phase === "ready");
assert(true, "play again");
process.exit(0);
