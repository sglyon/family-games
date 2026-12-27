import { assert, describe, it } from "@effect/vitest";
import { Effect, Random } from "effect";
import { deal, deckFor, foxChoice, foxCount, tally, winner } from "../../src/games/moonlight/rules";

const all = { foxes: 0, owl: true, dog: true };

describe("dealing", () => {
  it("gives about one fox per four players, always outnumbered", () => {
    assert.strictEqual(foxCount(4, 0), 1);
    assert.strictEqual(foxCount(8, 0), 2);
    assert.strictEqual(foxCount(12, 0), 3);
    assert.strictEqual(foxCount(30, 0), 7);
    for (let n = 4; n <= 40; n++)
      for (let ask = 0; ask <= 10; ask++) assert.isBelow(foxCount(n, ask) * 2, n, `n=${n} ask=${ask}`);
  });

  it("deals the owl and dog whenever they're on, even with four players", () => {
    assert.deepStrictEqual(deckFor(4, all).sort(), ["dog", "fox", "owl", "villager"]);
    assert.deepStrictEqual(deckFor(4, { ...all, owl: false, dog: false }).sort(), ["fox", "villager", "villager", "villager"]);
    for (let n = 4; n <= 40; n++) for (let foxes = 0; foxes <= 4; foxes++) {
      const deck = deckFor(n, { ...all, foxes });
      assert.isTrue(deck.length === n && deck.includes("owl") && deck.includes("dog"), `n=${n} foxes=${foxes}`);
    }
    assert.isFalse(deckFor(6, { ...all, owl: false }).includes("owl"));
    assert.strictEqual(deckFor(30, all).length, 30);
  });

  it.effect("deals one card per player, repeatably for a seed", () =>
    Effect.gen(function* () {
      const ids = ["a", "b", "c", "d", "e", "f"];
      const one = yield* deal(ids, all).pipe(Random.withSeed("x"));
      const two = yield* deal(ids, all).pipe(Random.withSeed("x"));
      assert.deepStrictEqual(one, two);
      assert.deepStrictEqual(Object.keys(one).sort(), ids);
      assert.deepStrictEqual(Object.values(one).sort(), deckFor(6, all).sort());
    }));
});

describe("voting", () => {
  it("picks a single clear leader", () => {
    assert.strictEqual(tally({ a: "x", b: "x", c: "y" }).chosen, "x");
  });
  it("picks nobody on a tie", () => {
    assert.isNull(tally({ a: "x", b: "y" }).chosen);
  });
  it("picks nobody when skip leads", () => {
    assert.isNull(tally({ a: "skip", b: "skip", c: "x" }).chosen);
  });
  it("picks nobody with no votes", () => {
    assert.isNull(tally({}).chosen);
  });
});

describe("the foxes' choice", () => {
  it.effect("follows the most-picked target", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* foxChoice(["x", "y", "x"]), "x");
      assert.isNull(yield* foxChoice([]));
    }));
  it.effect("breaks ties among the tied targets only", () =>
    Effect.gen(function* () {
      for (let i = 0; i < 20; i++) {
        const c = yield* foxChoice(["x", "y"]).pipe(Random.withSeed(i));
        assert.include(["x", "y"], c);
      }
    }));
});

describe("winning", () => {
  it("village wins with no foxes left", () => assert.strictEqual(winner(["villager", "owl"]), "village"));
  it("foxes win once they match everyone else", () => assert.strictEqual(winner(["fox", "villager"]), "foxes"));
  it("nobody yet", () => assert.isNull(winner(["fox", "villager", "dog"])));
});
