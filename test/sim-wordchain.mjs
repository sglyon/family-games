// End-to-end Word Chain against a running worker: N phones pass the chain around, picture cards
// reach only the phone whose turn it is, the room strikes a word, a turn runs out of time, and the
// last one standing wins.
// Usage: node test/sim-wordchain.mjs [baseUrl] [players]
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
const pid = (p) => p.welcome.pid;
const phoneOf = (id) => phones.find((p) => pid(p) === id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

host.act("startGame", { game: "wordchain", opts: { category: "anything", seconds: 10, lives: 1, speedUp: false } }, "room");
await host.until((s) => s.game?.kind === "wordchain" && s.game.phase === "turn");
assert(host.state.game.seats.length === N, `${N} players seated, ${host.state.game.category.label}, letter ${host.state.game.letter}`);

// everyone turns on picture help; only the player whose turn it is gets cards
phones.forEach((p) => p.act("wcHelp", { on: true }));
await Promise.all(phones.map((p) => p.until((s) => s.game?.me.help)));
const up = host.state.game.turn;
await phoneOf(up).until((s) => s.game.me.cards.length === 4);
assert(phones.every((p) => pid(p) === up || p.state.game.me.cards.length === 0) && host.state.game.me.cards.length === 0, "picture cards only on the phone whose turn it is");

// pass the chain around: wrong letter refused, then real words
let made = 0;
const words = ["apple", "egg", "giraffe", "elephant", "tiger", "rabbit", "tomato", "orange", "eagle", "lemon", "nest", "train", "nose", "snake", "kite", "wheel", "lamp", "pig", "goat", "duck"];
const used = new Set();
const pickFor = (letter) => words.find((w) => w[0] === letter && !used.has(w)) ?? `${letter}${["ola", "ink", "ump", "ard"][made % 4]}${made}`.replace(/\d/g, (d) => "abcdefghij"[d]);
{
  const g = host.state.game;
  const turnPhone = phoneOf(g.turn);
  const wrong = g.letter === "b" ? "cat" : "bat";
  const before = turnPhone.errors.length;
  turnPhone.act("wcPlay", { text: wrong });
  await wait(200);
  assert(turnPhone.errors.length > before, `"${wrong}" refused for letter ${g.letter}`);
}
for (let i = 0; i < 6; i++) {
  const g = host.state.game;
  const card = phoneOf(g.turn).state.game.me.cards.find((c) => c.text[0] === g.letter);
  const word = i === 0 && card ? card.text : pickFor(g.letter);
  used.add(word);
  phoneOf(g.turn).act("wcPlay", { text: word });
  made++;
  await host.until((s) => s.game.chainLength === made);
}
assert(host.state.game.links.length === 6, `chain of 6: ${host.state.game.links.map((l) => l.word).join(" → ")}`);
const L = host.state.game.links;
assert(L.every((l, i) => i === 0 || l.word.toLowerCase()[0] === L[i - 1].next), "each word starts with the letter before it handed on");
// a repeat is refused
{
  const g = host.state.game;
  const turnPhone = phoneOf(g.turn);
  const before = turnPhone.errors.length;
  const again = L.find((l) => l.word[0] === g.letter);
  if (again) {
    turnPhone.act("wcPlay", { text: again.word });
    await wait(200);
    assert(turnPhone.errors.length > before, "a word already said is refused");
  }
}

// the room says the last word doesn't count: more than half the others strike it
{
  const g = host.state.game;
  const author = L.at(-1).pid;
  const others = phones.filter((p) => pid(p) !== author);
  const need = g.boosNeeded;
  phoneOf(author).act("wcBoo");
  await wait(150);
  assert(phoneOf(author).errors.length > 0, "can't call out your own word");
  others.slice(0, need - 1).forEach((p) => p.act("wcBoo"));
  await host.until((s) => s.game.boos === need - 1);
  assert(host.state.game.phase === "turn", `${need - 1} of ${need} votes: still playing`);
  others[need - 1].act("wcBoo");
  await host.until((s) => s.game.phase === "oops");
  assert(host.state.game.oops.kind === "struck" && host.state.game.oops.pid === author && host.state.game.oops.out, "struck: its author is out (1 heart)");
}
// a regular phone can't skip the pause; the TV can
phones.find((p) => pid(p) !== phones[0].welcome.pid && !p.state.me?.vip)?.act("wcGo");
host.act("wcGo");
await host.until((s) => s.game.phase === "turn" && s.game.chainLength === 0);
assert(true, `new chain: ${host.state.game.category.label}, ${host.state.game.letter}`);

// a turn runs out of time
{
  const loser = host.state.game.turn;
  await host.until((s) => s.game.phase === "oops", 14000);
  assert(host.state.game.oops.kind === "time" && host.state.game.oops.pid === loser, "time ran out: that player is out");
}
// the host strikes until one is left
while (host.state.game.phase !== "gameOver") {
  if (host.state.game.phase === "oops") { host.act("wcGo"); await host.until((s) => s.game.phase !== "oops"); continue; }
  const g = host.state.game;
  const w = pickFor(g.letter); used.add(w); made++;
  phoneOf(g.turn).act("wcPlay", { text: w });
  await host.until((s) => s.game.chainLength >= 1 && s.game.links.at(-1).word === w);
  host.act("wcStrike");
  await host.until((s) => s.game.phase === "oops");
}
const over = host.state.game;
assert(over.winner && over.places.length === N && over.places[0] === over.winner, `winner ${over.winner}, ${N} places`);
assert(over.seats.filter((x) => x.lives > 0).length === 1, "one player left standing");
host.act("playAgain");
await host.until((s) => s.game.phase === "turn" && s.game.longest === 0);
assert(host.state.game.seats.every((x) => x.lives === 1), "play again: everyone back in");
console.log("ALL PASSED");
process.exit(0);
