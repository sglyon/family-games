// End-to-end Emoji Riddles against a running worker: N phones play a deck game and a
// write-your-own game. Checks that answers, choices and tries stay private until the reveal, that
// typed and picked answers score, and that writers sit out their own riddle.
// Usage: node test/sim-emoji.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Math.max(3, Number(process.argv[3] || 5));
const WS = BASE.replace(/^http/, "ws");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };

function client(url) {
  const ws = new WebSocket(url);
  const c = { ws, state: null, welcome: null, errors: [], waiters: [], raw: [] };
  ws.on("message", (d) => {
    const s = d.toString();
    const m = JSON.parse(s);
    if (m.t === "state") { c.state = m; c.raw.push(s); }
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
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🐸")}`);
  await p.open; phones.push(p);
}
await host.until((s) => s.room.players.length === N);
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
const pid = (p) => p.welcome.pid;
const g = (c) => c.state.game;

// ---------- a deck game ----------
const ROUNDS = 5;
host.act("startGame", { game: "emoji", opts: { riddles: ROUNDS, seconds: 90, hints: "tap" } }, "room");
await host.until((s) => s.game?.kind === "emoji" && s.game.phase === "guess");
assert(g(host).total === ROUNDS, `${N} players, ${ROUNDS} riddles`);
const total = {};
for (let round = 1; round <= ROUNDS; round++) {
  await host.until((s) => s.game.phase === "guess" && s.game.round === round);
  const [picker, wrong, ...typers] = phones;
  wrong.act("erGuess", { text: `zzz nope ${round}` });
  await wrong.until((s) => s.game.me.tries.length === 1);
  picker.act("erChoices");
  const choices = (await picker.until((s) => !!s.game.me.choices)).game.me.choices;
  assert(choices.length === 4, `round ${round}: picker gets 4 choices`);
  host.act("erHint");
  await host.until((s) => s.game.hints === 1 && s.game.riddle.label !== null);
  // the first typer tries each choice until one is right
  let answer = null;
  for (const c of choices) {
    typers[0].act("erGuess", { text: c });
    await typers[0].until((s) => s.game.me.outcome !== null || s.game.me.tries.some((t) => t.text === c));
    if (typers[0].state.game.me.outcome) { answer = c; break; }
  }
  assert(answer !== null, `round ${round}: a typed guess is right`);
  const leaked = [host, wrong, ...phones.slice(3)].some((c) => c.raw.some((s) => s.includes(`zzz nope ${round}`) && c !== wrong));
  assert(!leaked, "nobody else sees a wrong try before the reveal");
  assert(!host.raw.at(-1).includes(JSON.stringify(choices)), "the TV never gets the choices");
  for (const t of typers.slice(1)) t.act("erGuess", { text: answer.toLowerCase() + "!" });
  picker.act("erPick", { i: choices.indexOf(answer) });
  await new Promise((r) => setTimeout(r, 150));
  assert(g(host).phase === "guess", "still waiting on the player who got it wrong");
  host.act("reveal");
  await host.until((s) => s.game.phase === "reveal" && s.game.round === round);
  const r = g(host).result;
  assert(r.answer === answer, `round ${round}: answer is ${r.answer}`);
  assert(r.rows.length === N - 1 && r.rows[0].pid === pid(typers[0]) && r.rows[0].points === 8 + 3, "first typer (1 hint out) scores 8 + 3");
  assert(r.rows.find((x) => x.pid === pid(picker))?.points === 3, "picker scores 3");
  assert(r.misses.some((m) => m.pid === pid(wrong) && m.text === `zzz nope ${round}`), "wrong try shows on the reveal");
  for (const x of r.rows) total[x.pid] = (total[x.pid] ?? 0) + x.points;
  host.act("next");
}
await host.until((s) => s.game.phase === "gameOver");
const sc = g(host).scores;
assert(Object.keys(total).every((id) => sc[id] === total[id]), "scores add up");
assert(g(host).winners.includes(pid(phones[2])), "the fastest typer wins");
phones[1].act("playAgain");
await new Promise((r) => setTimeout(r, 200));
assert(phones[1].errors.length > 0, "a regular phone can't restart");

// ---------- write your own ----------
host.act("endGame", {}, "room");
host.act("startGame", { game: "emoji", opts: { riddles: 5, seconds: 90, own: true } }, "room");
await host.until((s) => s.game?.kind === "emoji" && s.game.phase === "write");
phones[0].act("erWrite", { emoji: "abc", answer: "Rainbow", kind: "thing" });
await phones[0].until(() => phones[0].errors.length > 0);
assert(true, "a riddle with letters is refused");
const own = phones.map((p, i) => ({ emoji: ["🌧️🎀", "🐍🪜", "🦷🧚", "🔥🐶", "🍕🍕", "🌙🚶", "🐝🐝"][i % 7], answer: `Secret ${i} thing`, kind: "thing" }));
phones.forEach((p, i) => p.act("erWrite", own[i]));
await host.until((s) => s.game.phase === "guess");
assert(!host.raw.some((s) => s.includes("Secret 0 thing")), "the TV never saw a written answer while writing");
assert(g(host).total === Math.max(5, N), `${g(host).total} riddles: everyone's plus the deck`);
let played = 0;
while (g(host).phase !== "gameOver") {
  const v = g(host);
  const by = v.riddle.by;
  if (by) {
    played++;
    const i = phones.findIndex((p) => pid(p) === by);
    await phones[i].until((s) => s.game.round === v.round);
    assert(phones[i].state.game.me.mine && !v.seated.includes(by), `riddle by P${i}: they sit out`);
    phones.filter((_, k) => k !== i).forEach((p) => p.act("erGuess", { text: own[i].answer }));
    await host.until((s) => s.game.phase === "reveal");
    assert(g(host).result.writer.points === N - 1, "writer scores for each right guess");
  } else {
    host.act("reveal");
    await host.until((s) => s.game.phase === "reveal");
  }
  host.act("next");
  await host.until((s) => s.game.phase === "gameOver" || (s.game.phase === "guess" && s.game.round === v.round + 1));
}
assert(played === N, "every written riddle was played");
console.log("ALL PASSED");
process.exit(0);
