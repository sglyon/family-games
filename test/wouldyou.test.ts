// Would You Rather: scoring, closing the round, late joiners, and that nobody sees anyone else's
// answer before the reveal.
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/wouldyou/domain";
import { Options, viewFor, WouldYouRather, type WouldYouState } from "../src/games/wouldyou/index";
import { DILEMMAS } from "../src/games/wouldyou/dilemmas";
import { fakeRoom } from "../src/kit/testing";
import { Refusal } from "../src/kit";

const seeded = (seed = 7): D.Rng => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const rules = (o: Record<string, unknown> = {}) => Options.parse(o);
const ids = ["mia", "leo", "ava", "sam", "kai"];

function answer(g: D.WouldYou, pid: string, pick: D.Side, call: D.Side, now = 0) {
  return D.call(D.pick(g, pid, pick, all, now), pid, call, all, now);
}

test("score: a right call on the majority scores, the minority's calls can still be right", () => {
  const r = D.score(["a1", "a2", "a3", "b1"], {
    a1: { pick: "a", call: "a" }, a2: { pick: "a", call: "b" }, a3: { pick: "a", call: null }, b1: { pick: "b", call: "a" },
  });
  assert.equal(r.most, "a");
  assert.deepEqual(r.a, ["a1", "a2", "a3"]);
  assert.deepEqual(r.b, ["b1"]);
  assert.deepEqual(r.right, ["a1", "b1"]);
  assert.deepEqual(r.deltas, { a1: 1, b1: 1 });
});

test("score: on a tie every call counts; with no picks nobody scores", () => {
  const t = D.score(["x", "y", "z"], { x: { pick: "a", call: "b" }, y: { pick: "b", call: "a" }, z: { pick: null, call: null } });
  assert.equal(t.most, null);
  assert.deepEqual(t.right, ["x", "y"]);
  assert.deepEqual(D.score(["x"], { x: { pick: null, call: "a" } }).right, []);
});

test("round closes once everyone is in (both pick and call) and scores", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  g = answer(g, "mia", "a", "a");
  g = answer(g, "leo", "a", "b");
  g = answer(g, "ava", "b", "a");
  g = answer(g, "sam", "a", "a");
  g = D.pick(g, "kai", "b", all, 0);
  assert.equal(g.phase, "pick", "kai has picked but not called");
  assert.deepEqual(D.inNow(g).length, 4);
  g = D.call(g, "kai", "b", all, 0);
  assert.equal(g.phase, "reveal");
  assert.equal(g.result!.most, "a");
  assert.deepEqual([...g.result!.right].sort(), ["ava", "mia", "sam"]);
  assert.equal(g.scores.mia, 1);
  assert.equal(g.scores.leo, 0);
});

test("answers can change until the round closes; after that they're refused", () => {
  let g = D.newGame(rules(), ["mia", "leo", "ava"], 0, seeded());
  g = answer(g, "mia", "a", "a");
  g = D.pick(g, "mia", "b", all, 0);
  assert.deepEqual(D.answerOf(g, "mia"), { pick: "b", call: "a" });
  g = D.reveal(g);
  assert.throws(() => D.pick(g, "mia", "a", all, 0), Refusal);
});

test("the clock closes the round; asleep phones aren't waited for; no clock never times out", () => {
  let g = D.newGame(rules({ seconds: 20 }), ["mia", "leo", "ava"], 1000, seeded());
  assert.equal(D.nextAlarm(g), 21_000);
  g = answer(g, "mia", "a", "a", 2000);
  assert.equal(D.tick(g, 20_000, all).phase, "pick");
  assert.equal(D.tick(g, 21_000, all).phase, "reveal");
  const asleep: D.Present = (p) => p === "mia";
  assert.equal(D.tick(g, 5000, asleep).phase, "reveal", "only awake phone is in");
  let n = D.newGame(rules({ seconds: 0 }), ["mia", "leo", "ava"], 0, seeded());
  assert.equal(D.nextAlarm(n), null);
  assert.equal(D.tick(n, 1e12, () => false).phase, "pick", "nobody in and everyone asleep: keep waiting");
});

test("late joiners sit out the current question and play the next; leavers stop being waited for", () => {
  let g = D.newGame(rules(), ["mia", "leo", "ava"], 0, seeded());
  g = D.addPlayer(g, "zed");
  assert.throws(() => D.pick(g, "zed", "a", all, 0), Refusal);
  g = answer(g, "mia", "a", "a");
  g = answer(g, "leo", "b", "a");
  g = D.removePlayer(g, "ava", 0, all);
  assert.equal(g.phase, "reveal");
  g = D.next(g, ["mia", "leo", "zed"], 0, seeded());
  assert.equal(g.round, 2);
  assert.ok(D.isSeated(g, "zed"));
});

test("rounds run to game over without repeating a dilemma; skip swaps the question", () => {
  const rng = seeded(3);
  let g = D.newGame(rules({ rounds: 20 }), ["mia", "leo", "ava"], 0, rng);
  const seen = new Set([g.dilemma]);
  for (let i = 1; i < 20; i++) { g = D.next(D.reveal(g), ["mia", "leo", "ava"], 0, rng); seen.add(g.dilemma); }
  assert.equal(seen.size, 20);
  g = D.next(D.reveal(g), ["mia", "leo", "ava"], 0, rng);
  assert.equal(g.phase, "gameOver");
  g = D.playAgain(g, ["mia", "leo", "ava"], 0, rng);
  assert.equal(g.round, 1);
  const before = g.dilemma;
  g = answer(g, "mia", "a", "a");
  g = D.skip(g, ["mia", "leo", "ava"], 0, rng);
  assert.notEqual(g.dilemma, before);
  assert.deepEqual(g.answers, {});
  assert.ok(DILEMMAS.length >= 60);
});

test("module: only the host or helper can reveal, and nobody sees another's answer before the reveal", () => {
  const ctx = fakeRoom({ players: { mia: 0, leo: 0, ava: 0 }, vip: "mia" });
  const s: WouldYouState = WouldYouRather.start(ctx, {});
  const act = (pid: string | null, a: object) =>
    WouldYouRather.action(ctx, s, pid ? { kind: "player", pid } : { kind: "host" }, { t: "act", scope: "game", ...a } as never);
  act("leo", { a: "wyrPick", side: "b" });
  act("leo", { a: "wyrCall", side: "b" });
  assert.throws(() => act("leo", { a: "wyrReveal" }), Refusal);
  assert.throws(() => act(null, { a: "wyrPick", side: "a" }), Refusal);
  const tv = WouldYouRather.view(ctx, s, { kind: "host" });
  const mia = WouldYouRather.view(ctx, s, { kind: "player", pid: "mia" });
  const leo = WouldYouRather.view(ctx, s, { kind: "player", pid: "leo" });
  for (const v of [tv, mia]) {
    assert.equal(v.result, null);
    assert.deepEqual(v.me, v === tv ? { seated: false, pick: null, call: null } : { seated: true, pick: null, call: null });
    assert.deepEqual(v.done, ["leo"]);
  }
  assert.deepEqual(leo.me, { seated: true, pick: "b", call: "b" });
  act("mia", { a: "wyrReveal" });
  const after = viewFor(s.game, { kind: "host" }, ["mia", "leo", "ava"]);
  assert.equal(after.phase, "reveal");
  assert.deepEqual(after.result!.b, ["leo"]);
  assert.equal(after.standings[0].pid, "leo");
});
