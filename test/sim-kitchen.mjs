// End-to-end Royal Kitchen against a running worker: N phones (the first also carries a kid with no
// phone) play a whole game: failed votes into kitchen chaos, cooking, powers, to a win. Along the way
// we check that no card, hand or secret note ever reaches the TV or the wrong seat.
// Usage: node test/sim-kitchen.mjs [baseUrl] [phones]   (players = phones + 1 guest, 5 to 10)
import WebSocket from "ws";
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const N = Number(process.argv[3] || 7);
const WS = BASE.replace(/^http/, "ws");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok -", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  c.until = (pred, ms = 6000) => new Promise((res, rej) => {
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

host.act("startGame", { game: "kitchen", opts: { powers: true } }, "room");
await host.until((s) => s.game?.kind === "kitchen" && s.game.phase === "deal");
const players = N + 1;
assert(host.state.game.seated.length === Math.min(10, players), `${host.state.game.seated.length} seated (${N} phones + 1 guest)`);

/** Act as any seat: phones directly, the kid by switching mom's phone to the kid's seat. */
const seatAs = async (id) => {
  if (id !== kid) return phones.find((q) => pid(q) === id);
  mom.act("seat", { pid: kid }, "room");
  await mom.until((s) => s.device.seat === kid);
  return mom;
};
const backToMom = async () => {
  if (mom.state.device.seat === momId) return;
  mom.act("seat", { pid: momId }, "room");
  await mom.until((s) => s.device.seat === momId);
};
const sendAs = async (id, a, extra = {}) => {
  const p = await seatAs(id);
  p.act(a, extra);
  await sleep(60);
  if (p === mom) await backToMom();
};

// ---------- the deal: each seat sees only its own card ----------
await Promise.all(phones.map((p) => p.until((s) => s.game?.phase === "deal" && s.game.me.role)));
const roles = {};
for (const p of phones.slice(1)) roles[pid(p)] = p.state.game.me.role;
{
  const p = await seatAs(kid);
  await p.until((s) => s.game.me.role && s.device.seat === kid);
  roles[kid] = mom.state.game.me.role;
  mom.act("rkSeen");
  await host.until((s) => s.game.seen.includes(kid));
  await backToMom();
  await mom.until((s) => s.game.me.role);
  roles[momId] = mom.state.game.me.role;
}
const ids = Object.keys(roles);
const king = ids.find((id) => roles[id] === "king");
const goblins = ids.filter((id) => roles[id] !== "cook");
assert(ids.filter((id) => roles[id] === "king").length === 1, "exactly one Goblin King");
assert(goblins.length === host.state.game.goblins, `${goblins.length} goblins, King included`);
for (const p of phones.slice(1)) {
  const me = p.state.game.me;
  const want = roles[pid(p)] === "goblin" || (roles[pid(p)] === "king" && host.state.game.kingKnows) ? goblins.filter((x) => x !== pid(p) && (roles[pid(p)] === "goblin" || roles[x] === "goblin")) : [];
  assert(me.mates.map((m) => m.pid).sort().join() === want.sort().join(), `P${phones.indexOf(p)} (${roles[pid(p)]}) knows ${me.mates.length} teammate(s)`);
}
for (const p of phones) p.act("rkSeen");
await host.until((s) => s.game.phase === "nominate");

// ---------- play ----------
let noVotes = 0, sawChaos = false, sawPower = new Set(), turns = 0;
while (host.state.game.phase !== "over" && turns < 500) {
  const g = host.state.game;
  turns++;
  switch (g.phase) {
    case "nominate": {
      const p = await seatAs(g.head);
      await p.until((s) => s.game.phase === "nominate" && s.game.me.choices.length);
      const choices = p.state.game.me.choices;
      // never crown the King: keep the game going to a dish win or a kick
      const sous = choices.find((c) => c !== king) ?? choices[0];
      p.act("rkNominate", { pid: sous });
      if (p === mom) { await host.until((s) => s.game.phase === "vote"); await backToMom(); }
      await host.until((s) => s.game.phase === "vote");
      break;
    }
    case "vote": {
      // the first three turns fail, to show kitchen chaos
      const yes = noVotes >= 3 && !(g.sous === king && g.yucky >= 3);
      for (const id of g.seated.filter((x) => !(x in g.out))) await sendAs(id, "rkVote", { yes });
      if (!yes) noVotes++;
      await host.until((s) => s.game.phase !== "vote");
      break;
    }
    case "voteResult": host.act("rkNext"); await host.until((s) => s.game.phase !== "voteResult"); break;
    case "chefDraw":
    case "sousPick": {
      const seat = g.phase === "chefDraw" ? g.head : g.sous;
      const p = await seatAs(seat);
      await p.until((s) => s.game.phase === g.phase && s.game.me.hand.length === (g.phase === "chefDraw" ? 3 : 2));
      const hand = p.state.game.me.hand;
      const good = roles[seat] === "cook";
      let toss = hand.findIndex((c) => c === (good ? "yucky" : "yummy"));
      if (toss < 0) toss = 0;
      p.act(g.phase === "chefDraw" ? "rkChefToss" : "rkSousToss", { card: toss });
      await host.until((s) => s.game.phase !== g.phase);
      if (p === mom) await backToMom();
      break;
    }
    case "served":
      if (g.served.by === "chaos") sawChaos = true;
      host.act("rkNext");
      await host.until((s) => s.game.phase !== "served");
      break;
    case "power": {
      sawPower.add(g.power.kind);
      const p = await seatAs(g.head);
      await p.until((s) => s.game.phase === "power");
      if (g.power.kind === "peek") p.act("rkPowerDone");
      else {
        const pick = p.state.game.me.choices.find((c) => c !== king && c !== kid) ?? p.state.game.me.choices[0];
        p.act("rkPower", { pid: pick });
        await host.until((s) => s.game.power?.target || s.game.phase !== "power");
        if (host.state.game.phase === "power" && g.power.kind === "taste") p.act("rkPowerDone");
        else if (host.state.game.phase === "power") host.act("rkNext");
      }
      await host.until((s) => s.game.phase !== "power");
      if (p === mom) await backToMom();
      break;
    }
  }
}
const end = host.state.game;
assert(end.phase === "over", `game over after ${end.round} turns: ${end.winner?.side} (${end.winner?.how}), ${end.yummy} yummy, ${end.yucky} yucky`);
assert(sawChaos, "three No votes caused kitchen chaos");
assert(end.seated.every((id) => end.reveal[id] === roles[id]) && Object.keys(end.reveal).length === end.seated.length, "the end shows every card, matching what each seat was dealt");
console.log("powers used:", [...sawPower].join(", ") || "none");

// ---------- secrecy across the whole game ----------
const ROLE_RX = /"(cook|goblin|king)"/;
const during = (log) => log.filter((s) => s.game?.kind === "kitchen" && s.game.phase !== "over").map((s) => s.game);
const tvLog = during(host.log);
assert(tvLog.length > 10, `checked ${tvLog.length} TV states`);
assert(tvLog.every((g) => g.me.role === null && g.me.hand.length === 0 && g.me.notes.length === 0 && g.me.mates.length === 0 && g.reveal === null), "TV never got a card, a hand, a teammate or a note");
assert(tvLog.every((g) => !ROLE_RX.test(JSON.stringify({ ...g, me: null }))), "no role anywhere in what the TV saw");
const powerHeads = new Set(tvLog.filter((g) => g.phase === "power").map((g) => g.head));
let checked = 0;
for (const p of phones) {
  for (const st of p.log) {
    const g = st.game;
    if (g?.kind !== "kitchen" || g.phase === "over") continue;
    const seat = st.device?.seat ?? pid(p);
    checked++;
    if (ROLE_RX.test(JSON.stringify({ ...g, me: null }))) assert(false, `a role leaked outside "me" on ${seat}'s phone`);
    if (g.me.role && g.me.role !== roles[seat]) assert(false, `${seat}'s phone showed someone else's card`);
    const holding = (g.phase === "chefDraw" && seat === g.head) || (g.phase === "sousPick" && seat === g.sous);
    if (!holding && g.me.hand.length) assert(false, `${seat} saw a hand that wasn't theirs (${g.phase})`);
    if (roles[seat] === "cook" && g.me.mates.length) assert(false, `cook ${seat} was told about teammates`);
    if (g.me.notes.length && !powerHeads.has(seat)) assert(false, `${seat} saw secret notes from someone else's power`);
  }
}
assert(checked > 50, `checked ${checked} phone states: each seat saw only its own card, hand and notes`);
const errs = phones.flatMap((p) => p.errors);
assert(errs.length === 0, `no refusals (${errs.join("; ")})`);
host.ws.close(); for (const p of phones) p.ws.close();
console.log("ALL OK");
