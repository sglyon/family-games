// End-to-end Freeze Dance against a running worker, with fake Wi-Fi: every phone's messages are
// delayed both ways, and phone 0 has by far the worst connection (but the quickest reflexes).
// Phones sync their clocks the way the real client does (src/kit/timesync.ts), "hear" the stop
// at the TV's stopAt, wait their reaction time, and tap with a sentAt stamp. With latency
// compensation, phone 0 must win: on arrival times alone it would be the slowest every song.
// We also check that phones never learn the stop time and that the early tapper goes out.
// Usage: node test/sim-freeze.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Math.max(3, Number(process.argv[3] || 6));
const WS = BASE.replace(/^http/, "ws");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(url, lag = 0) {
  const ws = new WebSocket(url);
  const c = { ws, lag, state: null, welcome: null, errors: [], waiters: [], samples: [] };
  ws.on("message", (d) => {
    const recv = Date.now();
    setTimeout(() => {
      const m = JSON.parse(d.toString());
      const at = Date.now();
      if (m.t === "time") c.samples.push({ rtt: at - m.c, offset: m.s - (m.c + at) / 2 });
      if (m.t === "state") c.state = m;
      if (m.t === "welcome") c.welcome = m;
      if (m.t === "error") c.errors.push(m.msg);
      c.waiters = c.waiters.filter((w) => !w());
    }, lag);
    void recv;
  });
  c.open = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  c.send = (s) => setTimeout(() => ws.send(s), lag);
  c.act = (a, extra = {}, scope = "game") => c.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  c.offset = () => c.samples.length ? c.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset : 0;
  c.sync = async () => { for (let i = 0; i < 6; i++) { c.send(JSON.stringify({ t: "sync", c: Date.now() })); await sleep(120); } await sleep(lag * 2 + 100); };
  c.until = (pred, ms = 15000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout; phase=" + c.state?.game?.phase)), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`, 20);
await host.open;
// phone 0: 350ms each way, 120ms reflexes. The rest: 10-60ms each way, slower reflexes.
const lags = Array.from({ length: N }, (_, i) => (i === 0 ? 350 : 10 + (i % 6) * 10));
const reflex = Array.from({ length: N }, (_, i) => (i === 0 ? 120 : 200 + i * 90));
const phones = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦊")}`, lags[i]);
  await p.open; phones.push(p);
}
await host.until((s) => s.room.players.length === N);
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
await Promise.all([host.sync(), ...phones.map((p) => p.sync())]);
const pid = (p) => p.welcome.pid;
const naive = phones.map((p) => p.state.now); void naive;
assert(Math.abs(phones[0].offset() - host.offset()) < 40, `phone 0's synced clock agrees with the TV's within 40ms (${Math.round(phones[0].offset() - host.offset())}ms)`);

host.act("startGame", { game: "freeze", opts: { pace: "fast", cut: "one" } }, "room");
await host.until((s) => s.game?.kind === "freeze" && s.game.phase === "ready");
phones[1].act("freezeTap");
await phones[1].until(() => phones[1].errors.length > 0);
assert(/Wait for the music/.test(phones[1].errors.at(-1)), "no freezing during the countdown");

let songs = 0;
const early = N - 1; // the last phone always jumps the gun on song 1
while (true) {
  const s = await host.until((s) => s.game.phase === "gameOver" || (s.game.phase === "dance" && s.game.n > songs), 30000);
  if (s.game.phase === "gameOver") break;
  const g = s.game;
  songs = g.n;
  assert(g.song && g.song.stopAt > g.song.startAt, `song ${songs}: TV knows the stop (${g.song.stopAt - g.song.startAt}ms in, x${g.song.tempo})`);
  const stopLocal = g.song.stopAt - host.offset(); // when the room hears the music stop, on this machine's clock
  const tapping = phones.filter((p) => s.game.dancing.includes(pid(p)));
  await Promise.all(tapping.map(async (p, k) => {
    await p.until((ps) => ps.game.phase === "dance");
    if (p.state.game.song !== null || p.state.game.deadline !== null) assert(false, "a phone learned when the music stops");
    const i = phones.indexOf(p);
    const when = i === early && songs === 1 ? stopLocal - 400 : stopLocal + reflex[i];
    await sleep(Math.max(0, when - Date.now()));
    p.act("freezeTap", { sentAt: Math.round(Date.now() + p.offset()) });
    void k;
  }));
  const r = await host.until((s) => s.game.phase !== "dance" || s.game.n !== songs);
  if (r.game.phase === "result") {
    const outs = Object.entries(r.game.misses);
    console.log(`   song ${songs}: out ${outs.map(([id, why]) => `${r.room.players.find((p) => p.id === id)?.name}(${why})`).join(", ")}; fastest ${r.game.reactions.slice(0, 3).map((x) => `${r.room.players.find((p) => p.id === x.pid)?.name} ${x.ms}ms`).join(", ")}`);
    if (songs === 1) assert(r.game.misses[pid(phones[early])] === "early", "the one who froze while the music played is out");
    assert(!(pid(phones[0]) in r.game.misses), "phone 0 (worst wifi, best reflexes) is never judged slow");
    const fast = r.game.reactions[0];
    if (fast) assert(fast.pid === pid(phones[0]) && Math.abs(fast.ms - reflex[0]) < 60, `fastest is phone 0 at ~${reflex[0]}ms (${fast.ms}ms)`);
    const mine = phones[0].state;
    void mine;
  }
}
const g = host.state.game;
assert(g.winners.length === 1 && g.winners[0] === pid(phones[0]), `phone 0 wins after ${songs} songs`);
assert(g.standings[0].pid === pid(phones[0]), "standings lead with the winner");
host.act("playAgain");
await host.until((s) => s.game.phase === "ready");
assert(true, "play again");
process.exit(0);
