// The secrecy boundary: nothing hidden may reach the TV or the wrong phone.
import { assert, describe, it } from "@effect/vitest";
import { Effect, Random, Schema } from "effect";
import { project, type Viewer } from "../../src/games/moonlight/projection";
import { MoonlightView } from "../../src/games/moonlight/protocol";
import * as V from "../../src/games/moonlight/village";
import { OPTS, village } from "./fixtures";

const SIX = { F: "fox", G: "fox", O: "owl", D: "dog", a: "villager", b: "villager" } as const;
const TV: Viewer = { kind: "host" };
const as = (pid: string): Viewer => ({ kind: "player", pid });

const rolesShown = (view: ReturnType<typeof project>) => view.seats.filter((s) => s.role !== null).map((s) => s.id);

describe("who sees which cards", () => {
  it.effect("the TV sees no cards while everyone is in", () =>
    Effect.gen(function* () {
      const v = yield* V.beginNight(village(SIX), 0);
      assert.deepStrictEqual(rolesShown(project(v, TV, true)), []);
      assert.isNull(project(v, TV, true).me);
    }));

  it.effect("a villager sees only their own card; foxes see each other", () =>
    Effect.gen(function* () {
      const v = yield* V.beginNight(village(SIX), 0);
      assert.deepStrictEqual(rolesShown(project(v, as("a"), false)), ["a"]);
      assert.deepStrictEqual(rolesShown(project(v, as("O"), false)), ["O"]);
      assert.deepStrictEqual(rolesShown(project(v, as("F"), false)), ["F", "G"]);
      assert.deepStrictEqual(project(v, as("F"), false).me?.foxMates, ["G"]);
      assert.deepStrictEqual(project(v, as("a"), false).me?.foxMates, []);
    }));

  it.effect("cards show when someone is out (if the option is on), and all at the end", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.pick(v, "F", "a");
      v = yield* V.endNight(v);
      assert.deepStrictEqual(rolesShown(project(v, TV, true)), ["a"]);
      const hidden = { ...v, opts: { ...v.opts, reveal: false } };
      assert.deepStrictEqual(rolesShown(project(hidden, TV, true)), []);
      const over: V.Village = { ...v, phase: { _tag: "Over", winner: "foxes" } };
      assert.strictEqual(rolesShown(project(over, TV, true)).length, 6);
    }));
});

describe("night secrets", () => {
  it.effect("only foxes see the foxes' picks; everyone else sees a count", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.pick(v, "F", "a");
      v = yield* V.pick(v, "D", "b");
      v = yield* V.pick(v, "a", "F");
      assert.deepStrictEqual(project(v, as("G"), false).me?.foxPicks, { F: "a" });
      for (const who of ["O", "D", "a", "b"]) assert.deepStrictEqual(project(v, as(who), false).me?.foxPicks, {});
      assert.strictEqual(project(v, TV, true).nightDone, 3);
      assert.strictEqual(project(v, as("D"), false).me?.myPick, "b");
      assert.isNull(project(v, as("b"), false).me?.myPick);
    }));

  it.effect("only the dog sees who it guarded last night", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.pick(v, "D", "b");
      v = yield* V.endNight(v);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      v = yield* V.closeVote(v);
      v = yield* V.beginNight(v, 0);
      assert.strictEqual(project(v, as("D"), false).me?.lastGuarded, "b");
      for (const who of ["F", "G", "O", "a", "b"]) assert.isNull(project(v, as(who), false).me?.lastGuarded);
    }));

  it.effect("only the owl sees the owl's notebook", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.pick(v, "O", "G");
      assert.deepStrictEqual(project(v, as("O"), false).me?.peeks, [{ round: 1, target: "G", fox: true }]);
      for (const who of ["F", "G", "D", "a"]) assert.deepStrictEqual(project(v, as(who), false).me?.peeks, []);
    }));

  it.effect("the vote shows who voted, not for whom, until it closes", () =>
    Effect.gen(function* () {
      let v = yield* V.beginNight(village(SIX), 0);
      v = yield* V.endNight(v);
      v = yield* V.startDay(v, 0);
      v = yield* V.callVote(v, 0);
      v = yield* V.vote(v, "a", "F");
      const tv = project(v, TV, true);
      assert.deepStrictEqual(tv.voted, ["a"]);
      assert.isNull(tv.verdict);
      assert.notInclude(JSON.stringify(tv), '"a":"F"', "the ballot appears nowhere in the TV view");
      assert.isNull(project(v, as("b"), false).me?.myBallot);
    }));
});

// Play many random games of every size and check, at every step, that no screen learns
// a card it shouldn't, and that every view decodes with the wire schema.
const decode = Schema.decodeUnknownSync(MoonlightView);

const randomGame = (n: number) =>
  Effect.gen(function* () {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    let v = yield* V.create(ids, { ...OPTS, reveal: (yield* Random.nextBoolean) });
    let now = 0;
    const check = () => {
      const living = new Set(V.stillIn(v));
      if (v.phase._tag === "Over") return;
      for (const viewer of [TV, ...ids.map(as)]) {
        const view = project(v, viewer, viewer.kind === "host");
        decode(view);
        const me = viewer.kind === "player" ? viewer.pid : null;
        const fox = me !== null && v.seats[me].role === "fox";
        for (const s of view.seats) {
          if (s.role === null || !living.has(s.id)) continue;
          const allowed = s.id === me || (fox && v.seats[s.id].role === "fox");
          assert.isTrue(allowed, `${me ?? "TV"} saw ${s.id}'s card during ${v.phase._tag}`);
        }
        if (!fox) assert.deepStrictEqual(view.me?.foxPicks ?? {}, {});
        if (me === null || v.seats[me].role !== "owl") assert.deepStrictEqual(view.me?.peeks ?? [], []);
      }
    };
    for (const id of ids) v = yield* V.markReady(v, id);
    for (let step = 0; step < 400 && v.phase._tag !== "Over"; step++) {
      check();
      const ph = v.phase;
      if (ph._tag === "Night") {
        for (const id of V.stillIn(v)) {
          const t = V.nightTargets(v, id);
          if (t.length && (yield* Random.nextBoolean)) v = yield* V.pick(v, id, t[yield* Random.nextIntBetween(0, t.length, { halfOpen: true })]).pipe(Effect.orElseSucceed(() => v));
        }
        check();
        now = ph.deadline;
        v = yield* V.tick(v, now);
      } else if (ph._tag === "Vote") {
        const alive = V.stillIn(v);
        const suspect = alive[yield* Random.nextIntBetween(0, alive.length, { halfOpen: true })];
        for (const id of alive) if (id !== suspect) v = yield* V.vote(v, id, suspect);
        check();
        v = yield* V.closeVote(v);
      } else {
        v = yield* V.advance(v, now);
      }
    }
    return v;
  });

describe("random games", () => {
  it.effect("never leak a card and always end", () =>
    Effect.gen(function* () {
      for (let seed = 0; seed < 60; seed++) {
        const n = 4 + (seed % 27);
        const end = yield* randomGame(n).pipe(Random.withSeed(seed));
        assert.strictEqual(end.phase._tag, "Over", `seed ${seed}, ${n} players`);
      }
    }));
});
