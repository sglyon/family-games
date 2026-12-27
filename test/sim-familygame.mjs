// End-to-end simulation of Who Said It? against a running worker.
// Usage: node test/sim-familygame.mjs [baseUrl] [players]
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
const players = [];
for (let i = 0; i < N; i++) {
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦊")}`);
  await p.open; players.push(p);
}
await host.until((s) => s.room.players.length === N);
const pidOf = (p) => p.welcome.pid;
const byPid = () => Object.fromEntries(players.map((p) => [pidOf(p), p]));

host.act("startGame", { game: "familygame", opts: { readAloud: true, pictures: true } });
const s0 = await host.until((s) => s.game?.kind === "familygame" && s.game.phase === "write");
assert(s0.game.question.length > 5, `question: ${s0.game.question}`);

// everyone answers in secret (one with a picture, if the question has pictures)
const said = {};
for (const [i, p] of players.entries()) {
  const pic = i === 0 && s0.game.pics[0];
  const text = pic ? pic.word : `answer number ${i}`;
  said[pidOf(p)] = text;
  p.g("answer", pic ? { text: pic.word, emoji: pic.emoji } : { text });
}
await host.until((s) => s.game.answerCount === N);
assert(true, `${N} answers in`);
await sleep(100);
assert(players.every((p) => p.state.game.myAnswer?.text === said[pidOf(p)]), "each phone sees only its own answer");
assert(host.state.game.answers.length === 0 && host.state.game.myAnswer === null, "TV sees no answers while writing");
players[1].g("answer", { text: "again" });
await sleep(100);
assert(players[1].errors.some((e) => /already/.test(e)), "a second answer is refused");
players[2].g("startReading");
await sleep(100);
assert(players[2].errors.some((e) => /host or helper/.test(e)), "only the host or helper can start reading");

// reading: the server moves on to guessing by itself (DO alarm)
host.g("startReading");
const r = await host.until((s) => s.game.phase === "read");
assert(r.game.answers.length === N && r.game.answers.every((a) => a.by === null), "all answers shown, nobody's name on them");
assert(players.every((p) => p.state.game.answers.length === 0), "phones never get the list: only the TV reads it");
const readMs = r.game.readPasses * (N * r.game.readStepMs + r.game.passGapMs) + 1500;
await host.until((s) => s.game.phase === "guess", readMs + 3000);
assert(r.game.readPasses === 3, "the list is read three times");
assert(true, "reading finished on its own and guessing started");
assert(host.state.game.answers.length === 0, "then the list is gone from the TV too");
host.g("readAgain"); // gone from the game: dropped
await sleep(150);
assert(host.state.game.phase === "guess" && host.state.game.answers.length === 0, "there's no reading it again");

// play it out: guessers mostly know the answer; sometimes they guess wrong on purpose
let guesses = 0, right = 0, wrong = 0, kicked = false;
while (host.state.game.phase !== "roundOver" && guesses < 200) {
  const g = (await host.until((s) => s.game.phase === "guess" || s.game.phase === "roundOver")).game;
  if (g.phase === "roundOver") break;
  const me = byPid()[g.guesser];
  const heads = g.families.map((f) => f.head).filter((h) => h !== g.guesser);
  const target = heads[guesses % heads.length];
  const truthy = guesses % 3 !== 1; // every third guess, the asked player says no
  me.g("fgAsk", { target });
  await host.until((s) => s.game.asking === target);
  const asked = byPid()[target];
  await asked.until((s) => s.game.askedAnswer !== null);
  assert(asked.state.game.askedAnswer.text === said[target], `guess ${guesses + 1}: the asked phone shows its own answer`);
  if (guesses === 0) {
    assert(players.filter((p) => p !== asked).every((p) => p.state.game.askedAnswer === null), "no other phone sees it");
    const bystander = players.find((p) => p !== asked && p !== me && pidOf(p) !== host.state.room.vip);
    bystander.g("fgSaid", { said: true, turn: g.turn });
    await sleep(100);
    assert(bystander.errors.some((e) => /being asked/.test(e)), "a bystander can't answer for them");
  }
  asked.g("fgSaid", { said: truthy, turn: g.turn });
  asked.g("fgSaid", { said: truthy, turn: g.turn }); // double-tap is ignored
  const rv = await host.until((s) => s.game.phase === "reveal" || s.game.phase === "roundOver");
  guesses++;
  if (rv.game.last.correct) right++; else wrong++;
  assert(rv.game.last.correct === truthy, `guess ${guesses}: ${rv.game.last.correct ? "caught" : "missed"}`);
  if (rv.game.last.correct) {
    const shown = rv.game.answers.find((a) => a.id === rv.game.last.answer);
    assert(shown?.by === target && shown.text === said[target], "the caught answer comes back, with who said it");
    assert(rv.game.answers.every((a) => a.by), "and only caught answers are shown");
  } else assert(rv.game.last.answer === null, "a miss reveals nothing");
  // mid-game: the helper removes a player who isn't a head (they were caught)
  if (!kicked && rv.game.last.correct && rv.game.families.length > 2) {
    const victim = rv.game.last.target;
    host.act("kick", { pid: victim });
    await host.until((s) => !s.room.players.some((p) => p.id === victim));
    players.splice(players.findIndex((p) => pidOf(p) === victim), 1);
    kicked = true;
    assert(!host.state.game.families.some((f) => f.head === victim || f.members.includes(victim)), "a removed player leaves their family");
  }
  if (host.state.game.phase === "reveal") {
    if (guesses % 2) host.g("continueReveal");
    await host.until((s) => s.game.phase !== "reveal", 7000); // or the reveal timer ends it
  }
}
const end = host.state.game;
assert(end.phase === "roundOver", `round over after ${guesses} guesses (${right} right, ${wrong} wrong)`);
assert(end.families.length === 1 && end.families[0].head === end.winner, "one family left, its head wins");
assert(end.wins[end.winner] === 1, "winner gets a star");
assert(end.answers.length === N - 1 && end.answers.every((a) => a.by), "the round's over: every answer is shown with who said it");
assert(kicked, "removed a player mid-round");

// TV refresh keeps everything
host.ws.close();
const host2 = client(`${WS}/ws/${code}?role=host&token=${hostToken}`);
await host2.until((s) => s.game?.phase === "roundOver");
assert(true, "host reconnect restores state");
const q1 = end.question;
host2.g("nextQuestion");
const n = await host2.until((s) => s.game.phase === "write");
assert(n.game.question !== q1 && n.game.answerCount === 0 && n.game.round === 1, "next question starts a fresh round");
host2.act("endGame");
await host2.until((s) => !s.room.gameId);
for (const p of players) p.ws.close();
host2.ws.close();
console.log("ALL PASSED");
process.exit(0);
