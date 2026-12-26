import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { OPTS, village } from "./fixtures";
import * as V from "../../src/games/moonlight/village";

// fox: F, owl: O, dog: D, villagers: a b c
const SIX = { F: "fox", O: "owl", D: "dog", a: "villager", b: "villager", c: "villager" } as const;

const picks = (v: V.Village, p: Record<string, string>) =>
  Effect.reduce(Object.entries(p), () => v, (acc, [who, target]) => V.pick(acc, who, target));
const votes = (v: V.Village, p: Record<string, string>) =>
  Effect.reduce(Object.entries(p), () => v, (acc, [who, target]) => V.vote(acc, who, target));

const refused = <A>(eff: Effect.Effect<A, V.RuleBroken>) =>
  Effect.exit(eff).pipe(Effect.map((e) => Exit.isFailure(e)));

describe("a night", () => {
  it.effect("the foxes' pick is out in the morning", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* picks(v, { F: "a", O: "b", D: "c", a: "b", b: "c", c: "a" });
      assert.strictEqual(V.nextAlarm(v), V.MIN_NIGHT_MS, "everyone picked: wait for the minimum night");
      assert.strictEqual((yield* V.tick(v, 1000)).phase._tag, "Night", "too early to end");
      v = yield* V.tick(v, V.MIN_NIGHT_MS);
      assert.deepStrictEqual(v.phase, { _tag: "Morning", caught: "a", saved: false, won: null });
      assert.isFalse(V.isIn(v, "a"));
    }));

  it.effect("a dog guarding the target saves them", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* picks(v, { F: "a", D: "a" });
      v = yield* V.endNight(v);
      assert.deepStrictEqual(v.phase, { _tag: "Morning", caught: null, saved: true, won: null });
      assert.isTrue(V.isIn(v, "a"));
    }));

  it.effect("ends at the deadline even if someone never picks", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* picks(v, { F: "b" });
      assert.strictEqual(V.nextAlarm(v), 40_000);
      v = yield* V.tick(v, 40_000);
      assert.strictEqual(v.phase._tag, "Morning");
    }));

  it.effect("the owl learns a card, once per night, and can't peek the same person twice", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.pick(v, "O", "F");
      assert.deepStrictEqual(v.peeks.O, [{ round: 1, target: "F", fox: true }]);
      assert.isTrue(yield* refused(V.pick(v, "O", "a")));
      v = yield* V.endNight(v);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      v = yield* V.closeVote(v);
      v = yield* V.beginNight(v, 0);
      assert.notInclude(V.nightTargets(v, "O"), "F");
    }));

  it.effect("a dog can't guard the same house two nights in a row", () =>
    Effect.gen(function* () {
      const nextNight = Effect.fnUntraced(function* (v: V.Village) {
        v = yield* V.endNight(v);
        v = yield* V.startDay(v, 0);
        v = yield* V.callVote(v, 0);
        v = yield* V.closeVote(v);
        return yield* V.beginNight(v, 0);
      });
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* picks(v, { D: "a" });
      v = yield* picks(v, { D: "D" }); // changed their mind: only the last pick counts
      v = yield* nextNight(v);
      assert.isTrue(yield* refused(V.pick(v, "D", "D")), "their own house counts too");
      v = yield* picks(v, { D: "a" });
      v = yield* nextNight(v);
      assert.notInclude(V.nightTargets(v, "D"), "a");
      assert.include(V.nightTargets(v, "D"), "D", "free again after a night off");
      assert.include(V.nightTargets(v, "b"), "a", "only the dog is limited");
      v = yield* nextNight(v); // the dog guards nobody
      assert.include(V.nightTargets(v, "D"), "a");
    }));

  it.effect("foxes can't pick a fox, and nobody can pick someone who's out", () =>
    Effect.gen(function* () {
      const two = { F: "fox", G: "fox", a: "villager", b: "villager", c: "villager", d: "villager" } as const;
      let v = yield* V.beginNight(village(two), 0);
      assert.isTrue(yield* refused(V.pick(v, "F", "G")));
      v = yield* picks(v, { F: "a", G: "a" });
      v = yield* V.endNight(v);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      assert.isTrue(yield* refused(V.vote(v, "a", "b")), "a is out");
      assert.isTrue(yield* refused(V.vote(v, "b", "a")), "can't vote for someone who's out");
    }));
});

describe("a day", () => {
  it.effect("the vote closes when everyone has voted, and a clear leader is out", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.endNight(v); // nobody picked: nobody out
      v = yield* V.advance(v, 0); // day
      assert.strictEqual(v.phase._tag, "Day");
      v = yield* V.tick(v, 120_000); // talk time up: vote
      assert.strictEqual(v.phase._tag, "Vote");
      v = yield* votes(v, { F: "a", O: "F", D: "F", a: "F", b: "F" });
      assert.strictEqual((yield* V.tick(v, 120_001)).phase._tag, "Vote", "c hasn't voted");
      v = yield* V.vote(v, "c", "skip");
      v = yield* V.tick(v, 120_002);
      assert.strictEqual(v.phase._tag, "Verdict");
      if (v.phase._tag !== "Verdict") return;
      assert.strictEqual(v.phase.chosen, "F");
      assert.strictEqual(v.phase.won, "village");
      v = yield* V.advance(v, 0);
      assert.deepStrictEqual(v.phase, { _tag: "Over", winner: "village" });
    }));

  it.effect("players can change their vote until it closes", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.endNight(v);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      v = yield* votes(v, { a: "b" });
      v = yield* votes(v, { a: "c" });
      assert.deepStrictEqual(v.phase._tag === "Vote" && v.phase.ballots, { a: "c" });
    }));
});

describe("winning and leaving", () => {
  it.effect("foxes win once they match the village", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village({ F: "fox", a: "villager", b: "villager", c: "villager" }), 0);
      v = yield* picks(v, { F: "a" });
      v = yield* V.endNight(v);
      assert.isNull(v.phase._tag === "Morning" && v.phase.won);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      v = yield* votes(v, { F: "b", c: "b" });
      v = yield* V.closeVote(v);
      assert.strictEqual(v.phase._tag === "Verdict" && v.phase.won, "foxes");
      assert.isTrue(yield* refused(V.beginNight(v, 0)), "no more nights after a win");
    }));

  it.effect("a fox leaving mid-night can end the game", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* picks(v, { F: "a" });
      v = yield* V.leave(v, "F");
      assert.deepStrictEqual(v.phase, { _tag: "Over", winner: "village" });
    }));

  it.effect("someone leaving mid-vote drops their ballot", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.endNight(v);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      v = yield* votes(v, { a: "b" });
      v = yield* V.leave(v, "a");
      assert.deepStrictEqual(v.phase._tag === "Vote" && v.phase.ballots, {});
    }));
});

describe("dealing", () => {
  it.effect("needs four players", () =>
    Effect.gen(function* () {
      assert.isTrue(yield* refused(V.create(["a", "b", "c"], OPTS)));
      const v = yield* V.create(["a", "b", "c", "d"], OPTS);
      assert.strictEqual(Object.values(v.seats).filter((s) => s.role === "fox").length, 1);
    }));
  it.effect("players mark themselves ready, once", () =>
    Effect.gen(function* () {
      let v = village(SIX);
      v = yield* V.markReady(v, "a");
      v = yield* V.markReady(v, "a");
      assert.deepStrictEqual(v.phase, { _tag: "Deal", ready: ["a"] });
      assert.isTrue(yield* refused(V.markReady(v, "stranger")));
    }));
});
