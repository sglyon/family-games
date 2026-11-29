// End-to-end Secret Location against a running worker: N phones (the first also carries a kid with
// no phone) play three rounds, each ending a different way, and we check no secret ever reaches the
// TV or the wrong phone. Usage: node test/sim-secretloc.mjs [baseUrl] [players]
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 6);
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
  const p = client(`${WS}/ws/${code}?role=player&name=P${i}&avatar=${encodeURIComponent("🦊")}`);
  await p.open; phones.push(p);
}
await host.until((s) => s.room.players.length === N);
await Promise.all(phones.map((p) => p.until((s) => !!s.me)));
const mom = phones[0];
mom.act("addGuest", { name: "Kid", avatar: "" }, "room");
await host.until((s) => s.room.players.length === N + 1);
const kid = host.state.room.players.find((p) => p.name === "Kid").id;
const pid = (p) => p.welcome.pid;
const momId = pid(mom);

host.act("startGame", { game: "secretloc", opts: { rounds: 3, minutes: 4 } }, "room");
await host.until((s) => s.game?.kind === "secretloc" && s.game.phase === "peek");
assert(host.state.game.seated.length === N + 1, `${N} phones + 1 guest seated`);

/** Reads every seat's card: phones directly, the kid by switching mom's phone to the kid's seat. */
async function cards() {
  const out = {};
  for (const p of phones.slice(1)) out[pid(p)] = p.state.game.me.card;
  mom.act("seat", { pid: kid }, "room");
  await mom.until((s) => s.device.seat === kid && s.game.me.card);
  out[kid] = mom.state.game.me.card;
  mom.act("slSeen");
  await host.until((s) => s.game.seen.includes(kid));
  mom.act("seat", { pid: momId }, "room");
  await mom.until((s) => s.device.seat === momId && s.game.me.card);
  out[momId] = mom.state.game.me.card;
  return out;
}

function secrecy(label) {
  const tv = JSON.stringify(host.log.filter((s) => s.game?.kind === "secretloc" && s.game.phase !== "reveal" && s.game.phase !== "gameOver").map((s) => s.game));
  assert(!tv.includes('"kind":"agent"') && !tv.includes('"role"'), `${label}: TV never got a card or a role`);
  for (const p of phones) {
    const mine = p.log.filter((s) => s.game?.kind === "secretloc" && !["reveal", "gameOver"].includes(s.game.phase));
    for (const s of mine) if (s.game.me.card?.kind === "spy" && s.game.reveal) assert(false, `${label}: a spy saw the reveal early`);
  }
}

const sendAs = async (id, a, extra = {}) => {
  const p = phones.find((q) => pid(q) === id);
  if (p) return p.act(a, extra);
  mom.act("seat", { pid: id }, "room");
  await mom.until((s) => s.device.seat === id);
  mom.act(a, extra);
  await new Promise((r) => setTimeout(r, 80));
  mom.act("seat", { pid: momId }, "room");
  await mom.until((s) => s.device.seat === momId);
};

for (let round = 1; round <= 3; round++) {
  await host.until((s) => s.game.phase === "peek" && s.game.round === round);
  await Promise.all(phones.map((p) => p.until((s) => s.game?.phase === "peek" && s.game.round === round && s.game.me.card)));
  const c = await cards();
  const spies = Object.keys(c).filter((id) => c[id].kind === "spy");
  const agents = Object.keys(c).filter((id) => c[id].kind === "agent");
  assert(spies.length === host.state.game.spyCount, `round ${round}: ${spies.length} spy card(s)`);
  assert(new Set(agents.map((id) => c[id].place.name)).size === 1, `round ${round}: agents share "${c[agents[0]].place.name}"`);
  const place = c[agents[0]].place;
  for (const p of phones) p.act("slSeen");
  await host.until((s) => s.game.phase === "ask");
  assert(agents.includes(host.state.game.asker), "an agent asks first");
  // a couple of questions
  for (let q = 0; q < 3; q++) {
    const a = host.state.game.asker;
    const to = host.state.game.seated.find((id) => id !== a && id !== host.state.game.lastAsker);
    await sendAs(a, "slAsk", { pid: to });
    await host.until((s) => s.game.asker === to);
  }
  assert(host.state.game.asked === 3, "three questions asked, turn passed each time");

  if (round === 1) {
    // a wrong accusation fails, then the right one passes
    const [by, target] = agents.filter((id) => id !== kid);
    await sendAs(by, "slAccuse", { pid: target });
    await host.until((s) => s.game.phase === "accuse");
    for (const id of host.state.game.seated) if (id !== by && id !== target) await sendAs(id, "slVerdict", { yes: false });
    await host.until((s) => s.game.phase === "ask");
    assert(true, "a failed vote goes back to questions");
    const by2 = agents.find((id) => id !== by && id !== kid);
    await sendAs(by2, "slAccuse", { pid: spies[0] });
    await host.until((s) => s.game.phase === "accuse");
    for (const id of host.state.game.seated) if (id !== by2 && id !== spies[0]) await sendAs(id, "slVerdict", { yes: true });
    await host.until((s) => s.game.phase === "reveal");
    assert(host.state.game.reveal.outcome.how === "caught", "round 1: the spy is caught");
    assert(host.state.game.reveal.deltas[by2] === 2, "the caller gets the bonus");
  } else if (round === 2) {
    await sendAs(spies[0], "slGuessPlace", { place: place.id });
    await host.until((s) => s.game.phase === "reveal");
    assert(host.state.game.reveal.outcome.how === "guessed" && host.state.game.reveal.deltas[spies[0]] === 4, "round 2: the spy names the place");
  } else {
    host.act("slTimeUp");
    await host.until((s) => s.game.phase === "lastVote");
    for (const id of host.state.game.seated) await sendAs(id, "slLastVote", { pid: id === spies[0] ? agents[0] : spies[0] });
    await host.until((s) => s.game.phase === "reveal");
    assert(host.state.game.reveal.outcome.how === "caught", "round 3: the last vote finds the spy");
  }
  assert(host.state.game.reveal.place.name === place.name, "the reveal shows the place");
  secrecy(`round ${round}`);
  host.act("slNext");
}
await host.until((s) => s.game.phase === "gameOver");
assert(true, "game over after 3 rounds");
const errs = phones.flatMap((p) => p.errors);
assert(errs.length === 0, `no refusals (${errs.join("; ")})`);
host.ws.close(); for (const p of phones) p.ws.close();
console.log("ALL OK");
