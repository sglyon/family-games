// Rank It: grading, the crowd's order, closing the round (never before the ranker in guess mode),
// rotating rankers, leavers, and that nobody sees anyone else's order before the reveal.
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/rankit/domain";
import { Options, viewFor } from "../src/games/rankit/index";
import { TOPICS } from "../src/games/rankit/topics";
import { Refusal } from "../src/kit";

const seeded = (seed = 7): (() => number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const rules = (o: Record<string, unknown> = {}) => Options.parse({ seconds: 0, ...o });
const ids = ["mia", "leo", "ava", "sam"];

/** Tap a whole order in and lock it. */
function rank(g: D.RankIt, pid: string, order: number[], present: D.Present = all, now = 0): D.RankIt {
  for (const i of order) g = D.tap(g, pid, i, present, now);
  return D.lock(g, pid, present, now);
}

test("topics: every topic can deal five distinct items, each with a picture", () => {
  for (const t of TOPICS) {
    assert.ok(t.pool.length >= 5, `${t.title} has ${t.pool.length}`);
    assert.equal(new Set(t.pool.map((i) => i.text)).size, t.pool.length, `${t.title} repeats an item`);
    for (const i of t.pool) assert.ok(i.emoji && i.text && !/\s$/.test(i.text), `${t.title}: ${JSON.stringify(i)}`);
  }
});

test("grade: a point per spot, a bonus for all of them", () => {
  assert.deepEqual(D.grade([2, 0, 1, 3], [2, 0, 3, 1]), { order: [2, 0, 3, 1], hits: [true, true, false, false], points: 2 });
  assert.equal(D.grade([2, 0, 1, 3], [2, 0, 1, 3]).points, 4 + D.POINTS.perfect);
  assert.equal(D.grade([2, 0, 1, 3], [3, 1, 0, 2]).points, 0);
});

test("crowdOrder: by average spot; ties go to more #1 votes, then list order", () => {
  assert.deepEqual(D.crowdOrder(3, [[0, 1, 2], [1, 0, 2], [0, 2, 1]]).answer, [0, 1, 2]);
  // 0 and 1 both average 1.5; 1 has the same number of #1 votes, so list order wins
  assert.deepEqual(D.crowdOrder(3, [[0, 1, 2], [1, 0, 2]]).answer, [0, 1, 2]);
  // a perfect three-way tie (each item averages 2, one #1 vote each): list order
  assert.deepEqual(D.crowdOrder(3, [[1, 2, 0], [2, 0, 1], [0, 1, 2]]).answer, [0, 1, 2]);
  const { avg } = D.crowdOrder(4, [[3, 2, 1, 0], [3, 1, 2, 0]]);
  assert.deepEqual(avg, [4, 2.5, 2.5, 1]);
});

test("guess mode: the round waits for the ranker, then scores guessers; ranker earns the best guess", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  assert.equal(g.ranker, "mia");
  assert.equal(g.items.length, 4);
  g = rank(g, "leo", [0, 1, 2, 3]); // all right
  g = rank(g, "ava", [0, 1, 3, 2]); // two right
  g = rank(g, "sam", [3, 2, 1, 0]); // none
  assert.equal(g.phase, "rank", "everyone but the ranker is in: still open");
  g = rank(g, "mia", [0, 1, 2, 3]);
  assert.equal(g.phase, "reveal");
  const r = g.result!;
  assert.deepEqual(r.answer, [0, 1, 2, 3]);
  assert.deepEqual(r.best, ["leo"]);
  assert.deepEqual(r.deltas, { leo: 6, ava: 2, mia: 6 });
  assert.deepEqual(r.rows.ava, { order: [0, 1, 3, 2], hits: [true, true, false, false], points: 2 }, "what they put, spot by spot");
  assert.ok(!("mia" in r.rows), "the ranker isn't graded against themselves");
});

test("guess mode: if the clock runs out before the ranker finishes, nobody scores", () => {
  let g = D.newGame(rules({ seconds: 30 }), ids, 0, seeded());
  g = rank(g, "leo", [0, 1, 2, 3]);
  g = D.tap(g, "mia", 1, all, 0);
  g = D.tick(g, 31_000, all);
  assert.equal(g.phase, "reveal");
  assert.equal(g.result!.answer, null);
  assert.deepEqual(g.result!.deltas, {});
});

test("tapping a placed item takes it back, and unlocks", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  g = rank(g, "leo", [3, 1, 0, 2]);
  assert.ok(D.isLocked(g, "leo"));
  g = D.tap(g, "leo", 1, all, 0);
  assert.deepEqual(D.draftOf(g, "leo"), [3, 0, 2]);
  assert.ok(!D.isLocked(g, "leo"));
  assert.throws(() => D.lock(g, "leo", all, 0), Refusal);
  assert.throws(() => D.tap(g, "leo", 9, all, 0), Refusal);
  g = D.clear(g, "leo", all, 0);
  assert.deepEqual(D.draftOf(g, "leo"), []);
});

test("crowd mode: everyone is graded against the average order", () => {
  let g = D.newGame(rules({ mode: "crowd", items: 5 }), ["a", "b", "c"], 0, seeded());
  assert.equal(g.ranker, null);
  g = rank(g, "a", [0, 1, 2, 3, 4]);
  g = rank(g, "b", [0, 1, 2, 4, 3]);
  g = rank(g, "c", [1, 0, 2, 3, 4]);
  assert.equal(g.phase, "reveal");
  const r = g.result!;
  assert.deepEqual(r.answer, [0, 1, 2, 3, 4]);
  assert.equal(r.deltas.a, 5 + D.POINTS.perfect);
  assert.equal(r.deltas.b, 3);
  assert.equal(r.deltas.c, 3);
  assert.deepEqual(r.best, ["a"]);
});

test("rankers rotate in join order; late joiners join the back; 0 rounds = everyone once", () => {
  let g = D.newGame(rules(), ["mia", "leo", "ava"], 0, seeded());
  assert.equal(g.totalRounds, 3);
  g = D.addPlayer(g, "kai");
  const seen: (string | null)[] = [];
  for (let i = 0; i < 3; i++) {
    seen.push(g.ranker);
    g = D.next(D.reveal(g), ["mia", "leo", "ava", "kai"], 0, seeded(i + 2));
  }
  assert.deepEqual(seen, ["mia", "leo", "ava"]);
  assert.equal(g.phase, "gameOver");
  g = D.playAgain(g, ["mia", "leo", "ava", "kai"], 0, seeded());
  assert.equal(g.ranker, "kai");
  assert.equal(g.totalRounds, 4);
});

test("the ranker leaving hands the round to the next in the rota; a guesser leaving can close it", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  g = rank(g, "leo", [0, 1, 2, 3]);
  g = D.removePlayer(g, "mia", ["leo", "ava", "sam"], 0, all, seeded(3));
  assert.equal(g.ranker, "leo");
  assert.equal(g.phase, "rank");
  assert.deepEqual(D.draftOf(g, "leo"), [], "a fresh round");
  g = rank(g, "leo", [0, 1, 2, 3]);
  g = rank(g, "ava", [0, 1, 2, 3]);
  g = D.removePlayer(g, "sam", ["leo", "ava"], 0, all, seeded());
  assert.equal(g.phase, "reveal");
  g = D.next(g, ["leo", "ava"], 0, seeded());
  assert.equal(g.ranker, "ava");
});

test("a sleeping guesser isn't waited for; a sleeping ranker is", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  const awake = (p: string) => p !== "sam";
  g = rank(g, "leo", [0, 1, 2, 3], awake);
  g = rank(g, "ava", [0, 1, 2, 3], awake);
  g = rank(g, "mia", [0, 1, 2, 3], awake);
  assert.equal(g.phase, "reveal");
  let h = D.newGame(rules(), ids, 0, seeded());
  const miaAsleep = (p: string) => p !== "mia";
  for (const p of ["leo", "ava", "sam"]) h = rank(h, p, [0, 1, 2, 3], miaAsleep);
  h = D.tick(h, 1, miaAsleep);
  assert.equal(h.phase, "rank");
  h = D.passRanker(h, ids, 0, seeded());
  assert.equal(h.ranker, "leo");
});

test("swap keeps the ranker; swap and pass only work while ranking", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  const t0 = g.topic;
  g = D.swapTopic(g, ids, 0, seeded(5));
  assert.notEqual(g.topic, t0);
  assert.equal(g.ranker, "mia");
  g = D.reveal(g);
  assert.throws(() => D.swapTopic(g, ids, 0, seeded()), Refusal);
  assert.throws(() => D.passRanker(g, ids, 0, seeded()), Refusal);
  const c = D.newGame(rules({ mode: "crowd" }), ids, 0, seeded());
  assert.throws(() => D.passRanker(c, ids, 0, seeded()), Refusal);
});

test("view: while ranking nobody sees another order; after, a guesser's phone sees only its own row", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  g = rank(g, "mia", [3, 2, 1, 0]);
  g = rank(g, "leo", [0, 1, 2, 3]);
  const tv = viewFor(g, { kind: "host" }, ids);
  assert.deepEqual(tv.me.draft, []);
  assert.equal(tv.result, null);
  assert.deepEqual(tv.done, ["mia", "leo"]);
  const leo = viewFor(g, { kind: "player", pid: "leo" }, ids);
  assert.deepEqual(leo.me.draft, [0, 1, 2, 3]);
  assert.ok(!JSON.stringify(leo).includes("[3,2,1,0]"), "the ranker's order doesn't reach a guesser");
  g = rank(rank(g, "ava", [3, 2, 1, 0]), "sam", [0, 2, 1, 3]);
  assert.equal(g.phase, "reveal");
  const ava = viewFor(g, { kind: "player", pid: "ava" }, ids);
  assert.deepEqual(Object.keys(ava.result!.rows), ["ava"]);
  assert.deepEqual(ava.result!.rows.ava.order, [3, 2, 1, 0]);
  assert.deepEqual(Object.keys(viewFor(g, { kind: "player", pid: "mia" }, ids).result!.rows).sort(), ["ava", "leo", "sam"], "the ranker sees every guess");
  assert.deepEqual(Object.keys(viewFor(g, { kind: "host" }, ids).result!.rows).sort(), ["ava", "leo", "sam"]);
});

test("options clamp: mode, items and rounds", () => {
  const o = Options.parse({ mode: "nope", items: 9, rounds: 3 });
  assert.equal(o.mode, "guess");
  assert.equal(o.items, 4);
  assert.equal(o.rounds, 0);
});

test("a tray tap only adds and a spot tap only takes off, so a doubled tap on a slow network is harmless", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  g = D.tap(g, "leo", 2, all, 0, true);
  g = D.tap(g, "leo", 2, all, 0, true); // the same tap again, before the phone heard back
  assert.deepEqual(D.draftOf(g, "leo"), [2]);
  g = D.tap(g, "leo", 0, all, 0, false); // taking off something that isn't placed
  assert.deepEqual(D.draftOf(g, "leo"), [2]);
  for (const i of [0, 3, 1]) g = D.tap(g, "leo", i, all, 0, true);
  assert.deepEqual(D.draftOf(g, "leo"), [2, 0, 3, 1]);
  g = D.tap(g, "leo", 3, all, 0, false);
  g = D.tap(g, "leo", 3, all, 0, false);
  assert.deepEqual(D.draftOf(g, "leo"), [2, 0, 1]);
});
