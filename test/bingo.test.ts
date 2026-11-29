// Unit tests for Family Bingo: dealing cards, the patterns, daubing only what's been called, the
// server checking a BINGO, sharing a round, auto dots, guests' cards on one phone, and the rounds.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import * as D from "../src/games/bingo/domain";
import { Bingo, act, rulesFrom, viewFor } from "../src/games/bingo/index";
import { ANIMALS, FOOD, STUFF, picturesOf } from "../src/games/bingo/deck";
import { callLine } from "../client/src/games/bingo";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const env = (now: number, rng = seeded()): D.Env => ({ now, rng });
const rules = (o: Record<string, unknown> = {}) => rulesFrom({ pace: "manual", ...o });
const players = ["a", "b", "c"];

/** Past the countdown: the first call is out. */
const begun = (o: Record<string, unknown> = {}, ids = players) => D.tick(D.start(rules(o), ids, env(0)), ids, env(D.READY_MS));
/** Call until `pid`'s card could win. */
const callUntil = (g: D.Bingo, pid: string): D.Bingo => {
  let t = D.READY_MS;
  while (D.needs(g.pattern, g.rules.size, g.cards[pid], new Set(D.calledKeys(g))) > 0) g = D.next(g, players, env((t += 10)));
  return g;
};
/** Daub every called square on a card by hand. */
const daubAll = (g: D.Bingo, pid: string): D.Bingo => {
  const called = new Set(D.calledKeys(g));
  return g.cards[pid].cells.reduce((acc, k, i) => (k !== D.FREE && called.has(k) && !acc.cards[pid].daubs.includes(i) ? D.daub(acc, pid, i) : acc), g);
};

test("picture decks have unique pictures and enough for a 5x5 card", () => {
  for (const deck of [ANIMALS, FOOD, STUFF]) assert.ok(deck.length >= D.PICTURE_BAG[5], `${deck.length} pictures`);
  const all = picturesOf("mix").map((p) => p.emoji);
  assert.equal(new Set(all).size, all.length, "no emoji twice");
  const names = picturesOf("mix").map((p) => p.name);
  assert.equal(new Set(names).size, names.length, "no name twice");
});

test("number cards keep to their B-I-N-G-O columns, with a free middle", () => {
  const rng = seeded(4);
  for (let t = 0; t < 50; t++) {
    const cells = D.dealCard({ deck: "numbers", size: 5 }, [], rng);
    assert.equal(cells[12], D.FREE);
    cells.forEach((n, i) => {
      if (i === 12) return;
      const col = i % 5;
      assert.ok(n >= col * 15 + 1 && n <= col * 15 + 15, `${n} in column ${col}`);
    });
    assert.equal(new Set(cells).size, 25);
  }
  const small = D.dealCard({ deck: "numbers", size: 4 }, [], rng);
  assert.ok(small.every((n) => n >= 1 && n <= 48) && !small.includes(D.FREE), "4x4 has no free square");
});

test("picture cards come from the round's bag; everyone's card is different", () => {
  const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
  const g = D.start(rules({ deck: "animals", size: 3 }), ids, env(0));
  assert.equal(g.order.length, D.PICTURE_BAG[3]);
  const bag = new Set(g.order);
  const keys = new Set<string>();
  for (const pid of ids) {
    const c = g.cards[pid].cells;
    assert.equal(c[4], D.FREE);
    assert.ok(c.every((k) => k === D.FREE || bag.has(k)));
    keys.add([...c].sort().join());
  }
  assert.equal(keys.size, 30);
});

test("ways to win", () => {
  assert.equal(D.waysToWin("line", 5).length, 12);
  assert.deepEqual(D.waysToWin("corners", 5), [[0, 4, 20, 24]]);
  assert.equal(D.waysToWin("x", 5)[0].length, 9);
  assert.equal(D.waysToWin("frame", 5)[0].length, 16);
  assert.equal(D.waysToWin("blackout", 4)[0].length, 16);
  assert.equal(D.patternFor({ pattern: "ladder", rounds: 3 }, 1), "line");
  assert.equal(D.patternFor({ pattern: "ladder", rounds: 3 }, 2), "corners");
  assert.equal(D.patternFor({ pattern: "ladder", rounds: 3 }, 3), "blackout");
  assert.equal(D.patternFor({ pattern: "corners", rounds: 3 }, 3), "corners");
});

test("you can only daub what's been called; tapping again takes the dot off", () => {
  const g = begun();
  const card = g.cards.a;
  const called = new Set(D.calledKeys(g));
  const no = card.cells.findIndex((k) => k !== D.FREE && !called.has(k));
  assert.throws(() => D.daub(g, "a", no), /Not called yet/);
  const g2 = callUntil(g, "a");
  const yes = g2.cards.a.cells.findIndex((k) => k !== D.FREE && new Set(D.calledKeys(g2)).has(k));
  const on = D.daub(g2, "a", yes);
  assert.deepEqual(on.cards.a.daubs, [yes]);
  assert.deepEqual(D.daub(on, "a", yes).cards.a.daubs, []);
  assert.equal(D.daub(g2, "a", 12), g2, "the free square is always on");
});

test("a BINGO only counts with the squares daubed; then others get a moment to share it", () => {
  let g = callUntil(begun(), "a");
  assert.throws(() => D.claim(g, "a", env(1)), /Not yet/, "called but not daubed");
  g = daubAll(g, "a");
  assert.ok(D.bingoOf(g, "a"));
  g = D.claim(g, "a", env(100));
  assert.equal(g.phase, "bingo");
  assert.deepEqual(g.winners, ["a"]);
  assert.throws(() => D.claim(g, "b", env(200)), /Not yet/, "b doesn't have it");
  assert.throws(() => D.next(g, players, env(300)), /Checking/);
  g = D.tick(g, players, env(100 + D.GRACE_MS));
  assert.equal(g.phase, "roundOver");
  assert.deepEqual(g.points, { a: 1 });
  assert.throws(() => D.daub(g, "a", 0), /over/);
});

test("two BINGOs on the same call share the round", () => {
  // Same card for a and b: whoever shouts second still shares it.
  let g = begun();
  g = { ...g, cards: { ...g.cards, b: { cells: g.cards.a.cells, daubs: [] } } };
  g = daubAll(callUntil(g, "a"), "a");
  g = D.setAuto(g, "b", true);
  g = D.claim(D.claim(g, "a", env(10)), "b", env(20));
  g = D.tick(g, players, env(10 + D.GRACE_MS));
  assert.deepEqual(g.points, { a: 1, b: 1 });
  assert.deepEqual(g.history[0].winners, ["a", "b"]);
});

test("auto dots daub every called square (you still tap BINGO)", () => {
  let g = D.setAuto(begun(), "c", true);
  g = callUntil(g, "c");
  assert.ok(D.bingoOf(g, "c"));
  assert.equal(g.phase, "calling", "no auto-claim");
  const view = viewFor(fakeRoom({ players: { a: 0, b: 0, c: 0 } }), g, { kind: "player", pid: "c" });
  assert.equal(view.cards[0].ready, true);
  assert.equal(view.cards[0].auto, true);
  assert.deepEqual(Bingo.waitingOn!(fakeRoom({ players: { a: 0, b: 0, c: 0 } }), { game: g }), ["c"], "a BINGO waiting to be shouted");
});

test("automatic calls on a clock; when everything's called nobody wins and the round ends", () => {
  let g = D.start(rules({ pace: "quick", size: 3, deck: "food" }), players, env(0));
  g = D.tick(g, players, env(D.READY_MS));
  assert.equal(g.called, 1);
  assert.equal(g.timer.deadline, D.READY_MS + D.PACE_MS.quick);
  let t = D.READY_MS;
  while (g.called < g.order.length) g = D.tick(g, players, env((t += D.PACE_MS.quick)));
  assert.equal(g.timer.deadline, t + D.LAST_CHANCE_MS);
  g = D.tick(g, players, env(t + D.LAST_CHANCE_MS));
  assert.equal(g.phase, "roundOver");
  assert.deepEqual(g.history[0].winners, []);
});

test("rounds: new cards each round, then game over with the standings", () => {
  let g = begun({ rounds: 2, pattern: "ladder" });
  const first = g.cards.a.cells;
  g = D.claim(daubAll(callUntil(g, "a"), "a"), "a", env(1));
  g = D.tick(D.tick(g, players, env(1 + D.GRACE_MS)), [...players, "d"], env(2 + D.GRACE_MS + D.ROUND_MS, seeded(99)));
  assert.equal(g.round, 2);
  assert.equal(g.phase, "ready");
  assert.equal(g.pattern, "blackout");
  assert.notDeepEqual(g.cards.a.cells, first);
  assert.ok(g.cards.d, "someone who joined between rounds gets a card");
  g = D.tick(g, players, env(10 + 2 * D.GRACE_MS + D.ROUND_MS + D.READY_MS));
  g = D.claim(daubAll(callUntil(g, "b"), "b"), "b", env(20_000));
  g = D.tick(g, players, env(20_000 + D.GRACE_MS));
  assert.equal(g.phase, "gameOver");
  assert.deepEqual(D.standings(g).slice(0, 2).map((r) => r.score), [1, 1]);
  assert.equal(D.nextAlarm(g), null);
});

test("a late joiner gets a card mid-round", () => {
  const g = D.join(begun(), "z", env(1));
  assert.ok(g.cards.z);
  assert.ok(g.ids.includes("z"));
});

test("a phone daubs its guests' cards, but nobody else's", () => {
  const ctx = fakeRoom({ players: { mom: 0, kid: 0, dad: 0 }, guests: { kid: "mom" } });
  let s = Bingo.start(ctx, { pace: "manual" });
  ctx.now = D.READY_MS;
  Bingo.tick(ctx, s);
  const mom = { kind: "player", pid: "mom" } as const;
  const dad = { kind: "player", pid: "dad" } as const;
  const msg = (a: object) => ({ t: "act", scope: "game", ...a }) as never;
  s.game = act(ctx, s.game, mom, msg({ a: "bingoAuto", pid: "kid", on: true }));
  assert.equal(s.game.auto.kid, true);
  assert.throws(() => act(ctx, s.game, dad, msg({ a: "bingoAuto", pid: "kid", on: true })), /someone else's/);
  const v = viewFor(ctx, s.game, mom);
  assert.deepEqual(v.cards.map((c) => c.pid), ["mom", "kid"]);
  assert.deepEqual(viewFor(ctx, s.game, { kind: "player", pid: "kid" }).cards.map((c) => c.pid), ["mom", "kid"]);
  assert.deepEqual(viewFor(ctx, s.game, dad).cards.map((c) => c.pid), ["dad"]);
  assert.deepEqual(viewFor(ctx, s.game, { kind: "host" }).cards, []);
  assert.throws(() => act(ctx, s.game, dad, msg({ a: "bingoNext" })), /host or helper/);
  s.game = act(ctx, s.game, { kind: "host" }, msg({ a: "bingoNext" }));
  assert.equal(s.game.called, 2);
});

test("what the caller says", () => {
  assert.equal(callLine("numbers", 5, 7), "B 7!");
  assert.equal(callLine("numbers", 5, 75), "O 75!");
  assert.equal(callLine("numbers", 5, 46), "G 46!");
  assert.equal(callLine("numbers", 3, 9), "Number 9!");
  assert.equal(callLine("animals", 5, 0), "Find the dog!");
});
