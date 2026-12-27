// Unit tests for Secret Location's domain and per-viewer projection.
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/secretloc/domain";
import { rulesFrom, viewFor, SecretLoc } from "../src/games/secretloc/index";
import { PLACES, deckOf } from "../src/games/secretloc/places";
import { fakeRoom } from "../src/kit/testing";

const seeded = (seed = 7): D.Rng => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);
const player = (pid: string) => ({ kind: "player" as const, pid });

function toAsk(g: D.SecretLocGame, now = 0, rng = seeded()) {
  for (const p of g.r.seated) D.markSeen(g, p, now, all, rng);
  assert.equal(g.phase, "ask");
}
const agentsOf = (g: D.SecretLocGame) => g.r.seated.filter((p) => !D.isSpy(g, p));

test("spy count scales with the table, at least three agents per spy", () => {
  assert.equal(D.spyCountFor(3, 0), 1);
  assert.equal(D.spyCountFor(12, 0), 1);
  assert.equal(D.spyCountFor(13, 0), 2);
  assert.equal(D.spyCountFor(30, 0), 3);
  assert.equal(D.spyCountFor(4, 2), 1); // agents always outnumber spies
  assert.equal(D.spyCountFor(5, 2), 2);
  assert.equal(D.spyCountFor(5, 3), 2);
  assert.equal(D.spyCountFor(7, 3), 3);
  assert.equal(D.spyCountFor(8, 2), 2);
});

test("every place has a picture and at least five roles; decks split cleanly", () => {
  for (const p of PLACES) {
    assert.ok(p.emoji && p.name, p.id);
    assert.ok(p.roles.length >= 5, `${p.id} has roles`);
  }
  assert.equal(deckOf("town").length + deckOf("adventure").length, PLACES.length);
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
});

test("dealing: spies get no place, agents share one place with spread-out roles", () => {
  const rng = seeded(3);
  for (let n = 3; n <= 30; n++) {
    const g = D.newGame(rules({ deck: "all" }), ids(n), rng);
    assert.equal(g.r.seated.length, n);
    assert.equal(g.r.spies.length, D.spyCountFor(n, 0));
    for (const s of g.r.spies) assert.deepEqual(D.cardFor(g, s), { kind: "spy" });
    const agents = agentsOf(g);
    for (const a of agents) {
      const c = D.cardFor(g, a)!;
      assert.equal(c.kind, "agent");
      if (c.kind === "agent") assert.equal(c.place, g.r.place);
    }
    const roles = new Set(agents.map((a) => g.r.roles[a]));
    assert.equal(roles.size, Math.min(agents.length, PLACES[g.r.place].roles.length), "roles spread before repeating");
  }
});

test("places don't repeat until the deck runs out", () => {
  const rng = seeded(11);
  const g = D.newGame(rules({ rounds: 8 }), ids(4), rng);
  const seen = [g.r.place];
  for (let i = 0; i < deckOf("town").length - 1; i++) {
    g.phase = "reveal";
    g.round = 0;
    D.nextRound(g, ids(4), rng);
    seen.push(g.r.place);
  }
  assert.equal(new Set(seen).size, deckOf("town").length);
  assert.ok(seen.every((i) => PLACES[i].deck === "town"));
});

test("peek → ask once everyone awake has seen their card; first asker is an agent", () => {
  const rng = seeded(5);
  for (let k = 0; k < 20; k++) {
    const g = D.newGame(rules(), ids(6), rng);
    const asleep = g.r.seated[0];
    for (const p of g.r.seated.slice(1)) D.markSeen(g, p, 1000, (q) => q !== asleep, rng);
    assert.equal(g.phase, "ask");
    assert.ok(!D.isSpy(g, g.r.asker!), "spy isn't asked to go first");
    assert.equal(D.nextAlarm(g), 1000 + 6 * 60_000);
  }
});

test("asking passes the turn; no asking straight back", () => {
  const g = D.newGame(rules(), ids(4), seeded(2));
  toAsk(g);
  const a = g.r.asker!;
  const b = g.r.seated.find((p) => p !== a)!;
  assert.throws(() => D.askWho(g, b, a), /turn/);
  assert.throws(() => D.askWho(g, a, a), /someone else/);
  D.askWho(g, a, b);
  assert.equal(g.r.asker, b);
  assert.throws(() => D.askWho(g, b, a), /straight back/);
  const c = g.r.seated.find((p) => p !== a && p !== b)!;
  D.askWho(g, b, c);
  assert.equal(g.r.asked, 2);
});

test("an accusation that passes on the spy: agents win, the caller gets a bonus", () => {
  const g = D.newGame(rules(), ids(6), seeded(9));
  toAsk(g, 0);
  const spy = g.r.spies[0];
  const [by, ...rest] = agentsOf(g);
  D.accuse(g, by, spy, 30_000);
  assert.equal(g.phase, "accuse");
  assert.equal(D.nextAlarm(g), null, "clock stopped while voting");
  assert.throws(() => D.voteOnAccusation(g, spy, false, 30_000, all), /voting on you/);
  for (const p of rest) D.voteOnAccusation(g, p, true, 30_000, all);
  assert.equal(g.phase, "reveal");
  assert.equal(g.r.outcome?.how, "caught");
  assert.equal(g.scores[by], D.POINTS.agent + D.POINTS.accuser);
  assert.equal(g.scores[rest[0]], D.POINTS.agent);
  assert.equal(g.scores[spy], 0);
});

test("a failed accusation resumes the clock; each player calls one vote a round", () => {
  const g = D.newGame(rules(), ids(5), seeded(4));
  toAsk(g, 0);
  const spy = g.r.spies[0];
  const [by, target, ...rest] = agentsOf(g);
  D.accuse(g, by, target, 60_000);
  D.voteOnAccusation(g, spy, true, 60_000, all); // the spy is happy to frame an agent
  for (const p of rest) D.voteOnAccusation(g, p, false, 70_000, all);
  assert.equal(g.phase, "ask");
  assert.equal(D.nextAlarm(g), 70_000 + (6 * 60_000 - 60_000), "clock picks up where it stopped");
  assert.throws(() => D.accuse(g, by, spy, 80_000), /already/);
});

test("more than half yes on an agent: the spy wins", () => {
  const g = D.newGame(rules(), ids(4), seeded(8));
  toAsk(g, 0);
  const spy = g.r.spies[0];
  const [by, target, other] = agentsOf(g);
  D.accuse(g, spy, target, 0);
  D.voteOnAccusation(g, by, true, 0, all);
  D.voteOnAccusation(g, other, false, 0, all);
  // jurors: spy (caller, yes), by (yes), other (no) → 2 of 3 > half
  assert.equal(g.r.outcome?.how, "wrongPick");
  assert.equal(g.r.outcome?.winner, "spies");
  assert.equal(g.scores[spy], D.POINTS.spy);
  assert.equal(g.scores[by], 0);
});

test("spy guesses: right wins 4, wrong hands the agents the round; only spies may guess", () => {
  const g = D.newGame(rules(), ids(5), seeded(6));
  toAsk(g);
  const spy = g.r.spies[0];
  assert.throws(() => D.spyGuess(g, agentsOf(g)[0], g.r.place), /Only the spy/);
  D.spyGuess(g, spy, g.r.place);
  assert.equal(g.r.outcome?.how, "guessed");
  assert.equal(g.scores[spy], D.POINTS.guess);

  const h = D.newGame(rules(), ids(5), seeded(6));
  toAsk(h);
  const wrong = h.deck.find((i) => i !== h.r.place)!;
  D.spyGuess(h, h.r.spies[0], wrong);
  assert.equal(h.r.outcome?.how, "badGuess");
  for (const a of agentsOf(h)) assert.equal(h.scores[a], D.POINTS.agent);
});

test("time's up: last vote catches a clear leader, a tie lets the spy escape", () => {
  const g = D.newGame(rules({ minutes: 4 }), ids(5), seeded(12));
  toAsk(g, 0);
  D.tick(g, 4 * 60_000);
  assert.equal(g.phase, "lastVote");
  const spy = g.r.spies[0];
  const agents = agentsOf(g);
  for (const a of agents) D.castLastVote(g, a, spy, all);
  D.castLastVote(g, spy, agents[0], all);
  assert.equal(g.r.outcome?.how, "caught");

  const h = D.newGame(rules({ minutes: 4 }), ids(4), seeded(12));
  toAsk(h, 0);
  D.openLastVote(h);
  const [a, b, c] = agentsOf(h);
  const s = h.r.spies[0];
  D.castLastVote(h, a, b, all);
  D.castLastVote(h, b, a, all);
  D.castLastVote(h, c, s, all);
  D.castLastVote(h, s, c, all);
  assert.equal(h.r.outcome?.how, "escaped");
  assert.equal(h.scores[s], D.POINTS.spy);
});

test("the spy leaving calls the round off; the asker leaving hands the turn on", () => {
  const rng = seeded(13);
  const g = D.newGame(rules(), ids(5), rng);
  toAsk(g);
  const asker = g.r.asker!;
  D.removePlayer(g, asker, 0, all, rng);
  assert.ok(g.r.asker && g.r.asker !== asker && g.r.seated.includes(g.r.asker));
  D.removePlayer(g, g.r.spies[0], 0, all, rng);
  assert.equal(g.phase, "reveal");
  assert.equal(g.r.outcome?.winner, "nobody");
});

test("the projection: the TV and spies never see the place; agents see only their own role", () => {
  const g = D.newGame(rules(), ids(6), seeded(21));
  const place = PLACES[g.r.place].name;
  const tv = JSON.stringify(viewFor(g, { kind: "host" }));
  const spy = g.r.spies[0];
  const spyView = viewFor(g, player(spy));
  assert.equal(tv.split(`"name":"${place}"`).length, 2, "the place is only in the public list of places");
  assert.ok(!tv.includes('"kind":"agent"'));
  assert.equal(viewFor(g, { kind: "host" }).me.card, null);
  assert.deepEqual(spyView.me.card, { kind: "spy" });
  assert.equal(spyView.reveal, null);
  for (const p of agentsOf(g)) {
    const v = viewFor(g, player(p));
    assert.equal(v.me.card?.kind, "agent");
    if (v.me.card?.kind === "agent") assert.equal(v.me.card.place.name, place);
    const others = agentsOf(g).filter((q) => q !== p).map((q) => D.roleOf(g, q)!.name);
    const mine = D.roleOf(g, p)!.name;
    const s = JSON.stringify(v);
    for (const o of others) if (o !== mine) assert.ok(!s.includes(o), "no one else's role");
  }
  // nothing but the public list mentions roles or spies on the TV
  for (const r of PLACES[g.r.place].roles) assert.ok(!tv.includes(r.name), "TV has no roles");
  assert.ok(!tv.includes('"spies"'), "TV doesn't know the spy");
});

test("module: only the asker (or helper) moves the turn; waitingOn flags the right players", () => {
  const ctx = fakeRoom({ players: Object.fromEntries(ids(4).map((p) => [p, 0])), vip: null });
  const g = SecretLoc.start(ctx, {}) as D.SecretLocGame;
  assert.deepEqual([...SecretLoc.waitingOn!(ctx, g)].sort(), [...g.r.seated].sort());
  for (const p of g.r.seated) SecretLoc.action(ctx, g, player(p), { a: "slSeen" });
  assert.equal(g.phase, "ask");
  assert.deepEqual(SecretLoc.waitingOn!(ctx, g), [g.r.asker]);
  const notAsker = g.r.seated.find((p) => p !== g.r.asker)!;
  const target = g.r.seated.find((p) => p !== g.r.asker && p !== notAsker)!;
  assert.throws(() => SecretLoc.action(ctx, g, player(notAsker), { a: "slAsk", pid: target }), /turn/);
  SecretLoc.action(ctx, g, { kind: "host" }, { a: "slAsk", pid: target });
  assert.equal(g.r.asker, target);
  assert.throws(() => SecretLoc.action(ctx, g, player(notAsker), { a: "slTimeUp" }), /host or helper/);
});
