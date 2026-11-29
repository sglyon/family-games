// End-to-end Story Chain against a running worker: N phones pass stories around, the TV reads each
// one, everyone votes for the funniest, and we check that no line reaches a screen before it should.
// Usage: node test/sim-storychain.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 9);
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
const LINES = 6;
host.act("startGame", { game: "storychain", opts: { lines: LINES, perStory: 4, seconds: 60, vote: true } }, "room");
await host.until((s) => s.game?.kind === "storychain" && s.game.phase === "write");
await Promise.all(phones.map((p) => p.until((s) => s.game?.kind === "storychain")));
const stories = host.state.game.tracks.length;
assert(stories === Math.ceil(N / 4), `${N} players, ${stories} stories at once`);
const pid = (p) => p.welcome.pid;
const written = []; // every line text, in order

// pass the stories around until every one is full
let k = 0;
while (host.state.game.phase === "write") {
  await Promise.all(phones.map((p) => p.until((s) => s.game?.phase !== "write" || s.game.tracks.reduce((n, t) => n + t.written, 0) === k)));
  if (host.state.game.phase !== "write") break;
  const holders = phones.filter((p) => p.state.game.me.writing);
  assert(holders.length > 0, `step: ${holders.length} phones hold a story`);
  for (const p of holders) {
    const w = p.state.game.me.writing;
    const text = k % 5 === 0 ? w.sparks[0] : `LINE-${k}-${pid(p)}`; // every 5th one taps a spark
    if (w.line > 1) assert(written.includes(w.prev), `${pid(p)} sees the line before theirs`);
    written.push(text);
    p.act("scLine", { text });
    k++;
  }
  await host.until((s) => s.game.phase !== "write" || s.game.tracks.reduce((n, t) => n + t.written, 0) === k);
}
assert(k === stories * LINES, `${k} lines written`);

// nothing leaked while writing: each phone only ever saw the one line handed to it
for (const p of phones) {
  for (const s of p.log.filter((x) => x.game?.kind === "storychain" && x.game.phase === "write")) {
    const json = JSON.stringify(s.game);
    const seen = (json.match(/LINE-\d+-[\w-]+/g) ?? []).filter((t) => t !== s.game.me.writing?.prev);
    if (seen.length) assert(false, `${pid(p)} saw ${seen} while writing`);
  }
}
assert(!host.log.some((s) => s.game?.phase === "write" && /LINE-/.test(JSON.stringify(s.game))), "the TV saw no lines while writing");

// the TV reads each story; stories arrive one at a time
for (let i = 0; i < stories; i++) {
  await host.until((s) => s.game.phase === "read" && s.game.show.id === i);
  assert(host.state.game.told.length === i + 1, `reading story ${i + 1}: ${host.state.game.told[i].lines.length} lines`);
  host.act("scNext");
}
await host.until((s) => s.game.phase === "vote");
await Promise.all(phones.map((p) => p.until((s) => s.game.phase === "vote")));
// everyone votes for the first story that isn't theirs
const mine0 = phones.find((p) => p.state.game.me.story === 0);
mine0.act("scVote", { story: 0 });
await mine0.until(() => mine0.errors.length > 0);
assert(/your story/.test(mine0.errors.at(-1)), "can't vote for your own story");
for (const p of phones) p.act("scVote", { story: p.state.game.me.story === 0 ? 1 : 0 });
await host.until((s) => s.game.phase === "end");
const g = host.state.game;
assert(g.funniest.length >= 1, `funniest: story ${g.funniest.map((x) => x + 1).join(", ")} (${JSON.stringify(g.votes)})`);
host.act("scPlayAgain");
await host.until((s) => s.game.phase === "write" && s.game.tracks.every((t) => t.written === 0));
assert(true, "play again deals new stories");
const errs = phones.flatMap((p) => p.errors).filter((e) => !/your story/.test(e));
assert(errs.length === 0, `no unexpected errors ${errs}`);
console.log("ALL PASSED");
process.exit(0);
