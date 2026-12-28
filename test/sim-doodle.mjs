// End-to-end Doodle Relay against a running worker: N simulated phones, 5 pages a book,
// a timed-out page, a player removed mid-game, the whole show with reactions, play again.
// Usage: node test/sim-doodle.mjs [baseUrl] [players] [circle|mixed]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 9);
const WS = BASE.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };

function client(url) {
  const ws = new WebSocket(url);
  const c = { ws, state: null, errors: [], waiters: [] };
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === "state") c.state = m;
    if (m.t === "error") c.errors.push(m.msg);
    c.waiters = c.waiters.filter((w) => !w());
  });
  c.open = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  c.act = (a, extra = {}, scope = "room") => ws.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  c.g = (a, extra) => c.act(a, extra, "game");
  c.until = (pred, ms = 5000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout; phase=" + c.state?.game?.phase + " " + JSON.stringify({ step: c.state?.game?.step, crews: c.state?.game?.crews, task: c.state?.game?.task && { ...c.state.game.task, sketch: undefined } }))), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

const sketch = (i) => ({ strokes: [{ c: i % 9, w: 1, d: `M${50 + i} 50L${200 + i} 300L400 ${100 + i}` }] });

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const players = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=D${i}&avatar=${encodeURIComponent("🦊")}`);
  await p.open; players.push(p);
}
await host.until((s) => s.room.players.length === N);
assert(host.state.room.games.some((g) => g.id === "doodle"), "Doodle Relay is in the lobby list");

host.act("startGame", { game: "doodle", opts: { pace: "off", crewSize: 5, starters: "silly", passing: process.argv[4] || "circle" } });
await host.until((s) => s.game?.kind === "doodle" && s.game.phase === "pick");
assert(host.state.game.crews.map((c) => c.members.length).join() === `${N}`, `all ${N} players pass books in one group`);

host.g("fillRandom"); host.g("bogus");
await sleep(150);
assert(host.state.game.phase === "pick", "other games' acts are ignored");

for (const [i, p] of players.entries()) {
  await p.until((s) => s.game?.phase === "pick" && s.game.choices.length === 3);
  if (i === 0) p.g("writeStarter", { text: "A cat on the moon" });
  else p.g("pickStarter", { index: i % 3 });
}
await host.until((s) => s.game.phase === "play" && s.game.step === 0);
assert(players[0].state.game.task.words.text === "A cat on the moon", "you draw your own starter first");
assert(host.state.game.task === null, "the TV never sees a task");

// A phone streams its drawing as a quiet draft: the room keeps it without re-sending screens.
const gone = players.pop();
const goneId = gone.state.me.id;
const drawn = { strokes: [{ c: 2, w: 2, d: "M10 10L250 250L490 30" }] };
let heard = 0;
const count = () => heard++;
host.ws.on("message", count);
const gt = gone.state.game.task;
gone.g("draftSketch", { book: gt.book, page: gt.page, sketch: drawn });
await sleep(300);
host.ws.off("message", count);
assert(heard === 0, "a draft doesn't re-send every screen");
// Remove that player mid-page: the drawing on their pad goes in the book; later pages fill themselves.
host.act("kick", { pid: goneId });

let steps = 0;
while (host.state.game.phase === "play") {
  const step = host.state.game.step;
  for (const p of players) await p.until((s) => s.game.phase === "reveal" || (s.game.phase === "play" && s.game.step === step));
  for (const [i, p] of players.entries()) {
    const t = p.state.game.task;
    if (!t) continue;
    if (step === 1 && i === 1) continue; // this one runs out of time
    if (t.kind === "sketch") p.g("submitSketch", { book: t.book, page: t.page, sketch: sketch(i) });
    else p.g("submitGuess", { book: t.book, page: t.page, words: { text: `guess ${step}.${i}` } });
  }
  if (step === 1) {
    await sleep(200);
    assert(host.state.game.step === 1, "the step waits for the missing guess");
    host.g("hurry");
    await host.until((s) => s.game.phase === "play" && s.game.deadline !== null);
    assert(host.state.game.deadline - Date.now() < 21_000, "hurry sets a 20 second clock");
    // The server fills it at the deadline plus grace; the sim doesn't wait that long:
    // the late phone hands in now (as a phone does when its clock hits zero).
    const late = players[1].state.game.task;
    players[1].g("submitGuess", { book: late.book, page: late.page, words: { text: "late guess" } });
  }
  await host.until((s) => s.game.phase !== "play" || s.game.step !== step, 8000);
  steps++;
}
assert(host.state.game.phase === "reveal", `the relay ends in the show after ${steps} steps`);

// The album is saved as the show starts, with a key for phones and none for the TV.
await players[0].until((s) => s.albums.length === 1);
const { id: albumId, key: albumKey } = players[0].state.albums[0];
const album = async (id = albumId) => { const r = await fetch(`${BASE}/api/albums/${id}`); return r.ok ? r.json() : r.status; };
const del = (id, key) => fetch(`${BASE}/api/albums/${id}/delete`, { method: "POST", body: key }).then((r) => r.status);
await host.until((s) => s.albums.length === 1);
assert(albumKey && host.state.albums[0].key === null, "phones get the album's key, the TV doesn't");
const early = await album();
assert(early.books.length === N && early.people[goneId]?.name === `D${N - 1}`, "the album has every book, and names the player who left");

let pages = 0;
let draftShown = false;
while (host.state.game.phase === "reveal") {
  const g = host.state.game;
  const p0 = g.book.pages.find((p) => p.by === goneId && p.kind === "sketch");
  if (p0) draftShown ||= JSON.stringify(p0.sketch) === JSON.stringify(drawn);
  assert(g.book.total === 5, `sketchbook ${g.bookIndex + 1} has the 5 pages picked`);
  if (g.book.shown >= 0) {
    pages++;
    for (const p of players) p.g("react", { reaction: "laugh" });
  }
  const before = `${g.bookIndex}:${g.book.shown}`;
  host.g("nextPage");
  await host.until((s) => s.game.phase !== "reveal" || `${s.game.bookIndex}:${s.game.book.shown}` !== before);
}
assert(host.state.game.phase === "over", `the show walked ${pages} pages`);
assert(draftShown, "the removed player's unfinished drawing is in the book");
assert(host.state.game.favorites.length > 0, "the crowd has favorites");
assert(host.state.game.books.length === N, "every sketchbook is listed at the end");

const laughs = (a) => a.books.flatMap((b) => b.pages).reduce((n, p) => n + p.reactions.laugh, 0);
for (let i = 0; i < 20 && !laughs(await album()); i++) await sleep(100);
assert(laughs(await album()) > 0, "the end of the show adds everyone's reactions");
assert(await album("0".repeat(32)) === 404, "a made-up album id finds nothing");

host.g("playAgain");
await host.until((s) => s.game.phase === "pick");
assert((await album()).books?.length === N && !players[0].state.albums[0].current, "the album outlives the game");
const shelf = await fetch(`${BASE}/api/albums/shelf`, { method: "POST", body: JSON.stringify([{ id: albumId, key: albumKey }]) });
const back = await fetch(`${BASE}/api/albums/shelf`, { method: "POST", body: "[]", headers: { cookie: shelf.headers.get("set-cookie").split(";")[0] } });
assert((await back.json()).refs[0]?.key === albumKey, "a phone with cleared storage gets its albums back from the cookie");
assert(await del(albumId, "0".repeat(32)) === 403 && (await album()).books, "the wrong key can't delete it");
assert(await del(albumId, albumKey) === 200 && await album() === 404, "the right key deletes it");
await players[1].until((s) => s.albums.length === 0);
assert(host.state.game.crews.flatMap((c) => c.members).length === N - 1, "play again reseats the players still here");
host.act("endGame");
await host.until((s) => s.game === null);
const errs = [...host.errors, ...players.flatMap((p) => p.errors)];
assert(errs.length === 0, `no errors (${errs.join("; ")})`);
console.log("ALL PASSED");
process.exit(0);
