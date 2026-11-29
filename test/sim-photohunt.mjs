// End-to-end Photo Hunt against a running worker: N phones (one carrying two guests) play every
// round to game over. Checks that photos are served only while the game uses them, that names stay
// off photos until the results, that the host can hide a photo (and its URL dies), that votes and
// points add up, and that every photo is gone once the game ends.
// Usage: node test/sim-photohunt.mjs [baseUrl] [players]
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
  c.until = (pred, ms = 8000) => new Promise((res, rej) => {
    if (c.state && pred(c.state)) return res(c.state);
    const t = setTimeout(() => rej(new Error("timeout; phase=" + c.state?.game?.phase)), ms);
    c.waiters.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; });
  });
  return c;
}

// a tiny but real JPEG (1x1 px) with a per-photo comment so each upload is distinct
const JPEG_1PX = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==", "base64");
const photo = (tag) => Buffer.concat([JPEG_1PX.subarray(0, 2), Buffer.from([0xff, 0xfe, 0, tag.length + 2]), Buffer.from(tag), JPEG_1PX.subarray(2)]).toString("base64");
const fetchPhoto = async (code, id) => (await fetch(`${BASE}/api/photo/${code}/${id}`)).status;

const { code, hostToken } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const phones = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦊")}`);
  await p.open; phones.push(p);
}
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
// the last phone carries two kids without phones
const carrier = phones.at(-1);
carrier.act("addGuest", { name: "Kid1", avatar: "🐸" }, "room");
carrier.act("addGuest", { name: "Kid2", avatar: "🦄" }, "room");
await host.until((s) => s.room.players.length === N + 2);
const ids = host.state.room.players.map((p) => p.id);
const guests = host.state.room.players.filter((p) => p.guestOf).map((p) => p.id);
const ownerOf = (pid) => phones.find((p) => p.welcome.pid === pid) ?? carrier;
const seatAs = async (pid) => {
  carrier.act("seat", { pid }, "room");
  await carrier.until((s) => s.device.seat === pid);
};
/** Act as a player (seating the carrier phone first for a guest). */
const as = async (pid, a, extra) => {
  const c = ownerOf(pid);
  if (c === carrier) await seatAs(pid);
  c.act(a, extra);
  if (c === carrier) await carrier.until((s) => s.game.phase !== "hunt" || s.game.me.photo !== null || a !== "phSnap");
};

const ROUNDS = 3;
host.act("startGame", { game: "photohunt", opts: { rounds: ROUNDS, seconds: 60 } }, "room");
await host.until((s) => s.game?.kind === "photohunt" && s.game.phase === "hunt");
assert(host.state.game.seated.length === N + 2, `${N} phones + 2 guests seated for the hunt`);
assert(guests.every((g) => host.state.game.seated.includes(g)), "guests are entrants too");

const expected = Object.fromEntries(ids.map((p) => [p, 0]));
let firstRoundIds = [];
for (let round = 1; round <= ROUNDS; round++) {
  await host.until((s) => s.game.phase === "hunt" && s.game.round === round);
  // everyone but the last guest snaps; the carrier's own phone shows the waiting guests
  const snappers = ids.slice(0, -1);
  for (const pid of snappers) await as(pid, "phSnap", { jpeg: photo(`${round}-${pid}`) });
  await host.until((s) => s.game.done.length === snappers.length);
  assert(host.state.game.phase === "hunt", `round ${round}: hunt open with one guest still hunting`);
  await seatAs(carrier.welcome.pid);
  assert(carrier.state.device.waiting.includes(ids.at(-1)), `round ${round}: the carrier's phone flags the guest who has no photo`);
  // a bad upload is refused
  phones[0].act("phSnap", { jpeg: Buffer.from("<html>not a photo</html>").toString("base64") });
  await phones[0].until(() => phones[0].errors.length > 0);
  assert(/didn't come through/.test(phones[0].errors.pop()), "a non-JPEG upload is refused");
  // the host ends the hunt early: gallery
  host.act("phStop");
  await host.until((s) => s.game.phase === "show");
  const photos = host.state.game.photos;
  assert(photos.length === snappers.length, `round ${round}: ${photos.length} photos in the gallery`);
  assert(photos.every((c) => c.by === null), "TV: no names on photos in the gallery");
  await Promise.all(phones.map((p) => p.until((s) => s.game.phase === "show")));
  const mine0 = phones[0].state.game.photos.filter((c) => c.mine);
  assert(mine0.length === 1 && mine0[0].by === phones[0].welcome.pid, "a phone sees its own photo as its own");
  assert((await fetchPhoto(code, photos[0].id)) === 200, "photos are served while in use");
  assert((await fetchPhoto("ZZZZ", photos[0].id)) === 404, "not from another room's code");
  if (round === 1) firstRoundIds = photos.map((c) => c.id);
  host.act("phVoteNow");
  await Promise.all([host, ...phones].map((p) => p.until((s) => s.game.phase === "vote")));
  // round 2: hide one photo first; its URL dies and nobody can vote for it
  let hidden = null;
  if (round === 2) {
    hidden = photos.find((c) => c.id !== null);
    host.act("phHide", { photo: hidden.id });
    await host.until((s) => !s.game.photos.some((c) => c.id === hidden.id));
    assert((await fetchPhoto(code, hidden.id)) === 404, "a hidden photo can't be loaded any more");
    phones[1].act("phHide", { photo: photos[1].id });
    await phones[1].until(() => phones[1].errors.length > 0);
    assert(/Only the host/.test(phones[1].errors.pop()), "a player (not the helper) can't hide photos");
  }
  // everyone votes for the first photo that isn't theirs; who took what comes from each phone's own view
  const owner = {};
  for (const p of phones) for (const c of p.state.game.photos) if (c.mine) owner[c.id] = c.by;
  for (const g of guests) { await seatAs(g); for (const c of carrier.state.game.photos) if (c.mine) owner[c.id] = c.by; }
  await seatAs(carrier.welcome.pid);
  const live = host.state.game.photos.map((c) => c.id);
  const voters = host.state.game.seated;
  const votes = {};
  for (const pid of voters) {
    const pick = live.find((id) => owner[id] !== pid);
    votes[pid] = pick;
    const c = ownerOf(pid);
    if (c === carrier) await seatAs(pid);
    c.act("phVote", { photo: pick });
    if (c === carrier) await carrier.until((s) => s.game.phase !== "vote" || s.game.me.vote === pick);
  }
  await host.until((s) => s.game.phase === "results" && s.game.round === round);
  const res = host.state.game;
  assert(res.photos.every((c) => c.by !== null && c.votes !== null), `round ${round}: results show names and votes`);
  const counts = {};
  for (const v of Object.values(votes)) counts[v] = (counts[v] ?? 0) + 1;
  for (const c of res.photos) {
    assert((counts[c.id] ?? 0) === c.votes, `round ${round}: ${c.id.slice(0, 6)} has ${c.votes} votes`);
    expected[c.by] += 1 + c.votes;
  }
  const top = Math.max(...res.photos.map((c) => c.votes));
  assert(res.photos.filter((c) => c.best).every((c) => c.votes === top), `round ${round}: the ribbon goes to the most votes`);
  for (const r of res.standings) assert(r.score === (expected[r.pid] ?? 0), `round ${round}: ${r.pid.slice(0, 6)} has ${r.score} points`);
  host.act("phNext");
  if (round < ROUNDS) {
    await host.until((s) => s.game.phase === "hunt" && s.game.round === round + 1);
    if (round === 1) {
      const best = res.photos.find((c) => c.best);
      const rest = firstRoundIds.filter((id) => id !== best.id);
      assert((await fetchPhoto(code, best.id)) === 200, "the round's best shot is kept for the end");
      assert((await Promise.all(rest.map((id) => fetchPhoto(code, id)))).every((st) => st === 404), "the round's other photos are deleted when the next one starts");
    }
  }
}
await host.until((s) => s.game.phase === "over");
const best = host.state.game.best;
assert(best.length === ROUNDS, `${best.length} best shots on the wall`);
assert((await fetchPhoto(code, best[0].id)) === 200, "best shots are served at game over");
host.act("endGame", {}, "room");
await host.until((s) => s.game === null);
assert((await Promise.all(best.map((b) => fetchPhoto(code, b.id)))).every((st) => st === 404), "every photo is deleted when the game ends");
for (const c of [host, ...phones]) c.ws.close();
console.log("ALL PASSED");
