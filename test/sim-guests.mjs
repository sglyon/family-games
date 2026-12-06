// Players without a phone (guests), end to end: one phone carries three kids through a round of
// Who Said It?, plus the room rules for guests (seats, kicking, the helper).
// Usage: node test/sim-guests.mjs [baseUrl]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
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
const host = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host.open;
const mom = client(`${WS}/ws/${code}?role=player&name=Mom&avatar=${encodeURIComponent("🦊")}`);
await mom.open;
const dad = client(`${WS}/ws/${code}?role=player&name=Dad&avatar=${encodeURIComponent("🐼")}`);
await dad.open;
await host.until((s) => s.room.players.length === 2);

// the lobby: Mom adds a kid; the room shows them as a player carried by Mom's phone
mom.act("addGuest", { name: "Ava", avatar: "" });
let s = await mom.until((s) => s.room.players.length === 3);
const momId = mom.welcome.pid;
const ava = s.room.players.find((p) => p.name === "Ava");
assert(ava && ava.guestOf === momId && ava.connected, "a guest joins, carried by Mom's phone and awake with it");
assert(s.device.owner === momId && s.device.seats.join() === [momId, ava.id].join() && s.device.seat === momId, "Mom's phone lists its seats");
assert(dad.state.device.seats.length === 1, "Dad's phone carries only Dad");
dad.act("seat", { pid: ava.id });
await sleep(100);
assert(dad.errors.some((e) => /not one of yours/.test(e)), "another phone can't play as Mom's guest");
host.act("setVip", { pid: ava.id });
await sleep(100);
assert(host.errors.some((e) => /own phone/.test(e)), "a guest can't be the helper");
mom.act("addGuest", { name: "Mom", avatar: "" });
await sleep(100);
assert(mom.errors.some((e) => /your name/.test(e)), "a guest can't take the owner's name");

// the game: Mom answers for herself, then adds Ben and Cy with their answers in one go each
host.act("startGame", { game: "familygame", opts: { readAloud: false, pictures: false, deck: "categories" } });
s = await host.until((s) => s.game?.kind === "familygame" && s.game.phase === "write");
assert(s.game.opts.deck === "categories" && /^(Name|A name|Something)/.test(s.game.question), `category card: ${s.game.question}`);
mom.g("answer", { text: "Cheerios" });
dad.g("answer", { text: "Frosted Flakes" });
const then = (text) => ({ t: "act", scope: "game", a: "answer", text });
mom.act("addGuest", { name: "Ben", avatar: "", then: then("Corn Pops") });
mom.act("addGuest", { name: "Cy", avatar: "", then: then("Lucky Charms") });
s = await host.until((s) => s.room.players.length === 5 && s.game.answerCount === 4);
assert(true, "two guests added mid-game, each with an answer");
const idOf = (n) => host.state.room.players.find((p) => p.name === n).id;
s = await mom.until((s) => s.device.seats.length === 4);
assert(s.device.waiting.join() === idOf("Ava"), "Mom's phone shows it's waiting on Ava's answer");
assert(s.game.myAnswer?.text === "Cheerios", "Mom's phone still shows Mom's answer");
// typing an existing guest's name reuses them (no duplicate Ava)
mom.act("addGuest", { name: "ava", avatar: "", then: then("Trix") });
s = await host.until((s) => s.game.answerCount === 5);
assert(s.room.players.length === 5, "re-typing a guest's name answers for them instead of adding a second one");
mom.act("seat", { pid: idOf("Ava") });
s = await mom.until((s) => s.device.seat === idOf("Ava"));
assert(s.me.id === idOf("Ava") && s.game.myAnswer?.text === "Trix", "seated as Ava, the phone shows Ava's answer");
mom.g("unanswer");
await host.until((s) => s.game.answerCount === 4);
mom.g("answer", { text: "Trix!" });
await host.until((s) => s.game.answerCount === 5);
assert(true, "a guest's answer is changed from their seat");
mom.act("seat", { pid: momId });
await mom.until((s) => s.device.seat === momId);

// guessing: whoever is up, their phone acts as them
host.g("startReading");
await host.until((s) => s.game.phase === "read");
host.g("continueReveal"); // skip the reading
await host.until((s) => s.game.phase === "guess");
const answers = Object.fromEntries(["Mom", "Dad", "Ava", "Ben", "Cy"].map((n) => [idOf(n), n]));
const said = { Mom: "Cheerios", Dad: "Frosted Flakes", Ava: "Trix!", Ben: "Corn Pops", Cy: "Lucky Charms" };
let guesses = 0, guestTurns = 0;
while (host.state.game.phase !== "roundOver" && guesses < 40) {
  const g = (await host.until((s) => s.game.phase === "guess" || s.game.phase === "roundOver")).game;
  if (g.phase === "roundOver") break;
  const who = g.guesser;
  const phone = who === dad.welcome.pid ? dad : mom;
  if (phone === mom) {
    if (mom.state.device.seat !== who) {
      const st = await mom.until((s) => s.device.waiting.includes(who));
      assert(st.device.waiting.includes(who), `Mom's phone flags ${answers[who]}'s turn`);
      mom.act("seat", { pid: who });
      await mom.until((s) => s.device.seat === who && s.game.isGuesser);
    }
    if (who !== momId) guestTurns++;
  }
  // first guess: Ben is asked and says no, so the turn goes to a guest. Then always right.
  const heads = g.families.map((f) => f.head).filter((h) => h !== who);
  const ben = idOf("Ben");
  const miss = guesses === 0 && who !== ben;
  const target = miss ? ben : heads[0];
  phone.g("fgAsk", { target });
  await host.until((s) => s.game.asking === target);
  // the asked player answers from the phone that holds them (kids answer on Mom's phone)
  const holder = target === dad.welcome.pid ? dad : mom;
  const other = holder === mom ? dad : mom;
  if (guesses === 0) {
    const st = await holder.until((s) => s.game.askedAnswer !== null);
    assert(st.game.askedAnswer.text === said[answers[target]], `the phone holding ${answers[target]} shows their own answer to check`);
    assert(other.state.game.askedAnswer === null, "the other phone doesn't see it");
    assert(host.state.game.answers.length === 0, "the answer list is gone once guessing starts");
    other.g("fgSaid", { said: true, turn: g.turn });
    await sleep(150);
    assert(other.errors.some((e) => /being asked/.test(e)), "only the asked player's phone (or the host) can answer");
  }
  holder.g("fgSaid", { said: !miss, turn: g.turn });
  guesses++;
  await host.until((s) => s.game.turn > g.turn);
  host.g("continueReveal");
}
assert(host.state.game.phase === "roundOver", `round over after ${guesses} guesses`);
assert(guesses >= 4 && host.state.game.winner, `${answers[host.state.game.winner]} wins`);
assert(guestTurns >= 1, `a kid took ${guestTurns} turn(s) from Mom's phone`);

// kicking a phone takes its guests with it
host.act("endGame");
host.act("kick", { pid: momId });
s = await host.until((s) => s.room.players.length === 1);
assert(s.room.players[0].name === "Dad", "kicking Mom removes Mom and the kids on her phone");
console.log("\nALL GOOD");
process.exit(0);
