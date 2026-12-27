// A room remembers the cards it has dealt, so starting a game again doesn't repeat them.
import { describe, expect, it } from "vitest";
import { GAMES } from "../src/games";
import { freshFirst, noteDealt, remember, seenIn } from "../src/kit";
import { fakeRoom } from "../src/kit/testing";
import type { RoomCtx } from "../src/types";

const room = () => fakeRoom({ players: { a: 0, b: 1, c: 0, d: 1, e: 0, f: 1 }, now: 1000 });

describe("the room's memory", () => {
  it("deals new cards first, then the ones dealt longest ago", () => {
    const order = freshFirst(["a", "b", "c", "d", "e"], (x) => x, ["d", "a", "c"]);
    expect(order.slice(0, 2).sort()).toEqual(["b", "e"]);
    expect(order.slice(2)).toEqual(["d", "a", "c"]);
  });

  it("moves a card dealt again to the newest end, once", () => {
    expect(remember(["a", "b", "c"], ["a", "d", "a"])).toEqual(["b", "c", "a", "d"]);
  });
});

/** Start a game and give back the cards on the table, as the room would (it notes them on save). */
const play = (ctx: RoomCtx, id: string, opts = {}) => {
  const g = GAMES[id];
  const before = new Set(seenIn(ctx, id));
  const s = g.start(ctx, { ...g.defaultOpts, ...opts });
  if (id === "charades") g.action(ctx, s, { kind: "host" }, { t: "act", scope: "game", a: "startTurn" });
  if (id === "thinkingcap") g.action(ctx, s, { kind: "host" }, { t: "act", scope: "game", a: "startTurn" });
  if (id === "doodle") g.action(ctx, s, { kind: "host" }, { a: "pickForEveryone" });
  if (id === "trivia") {
    for (const pid of ctx.state.order) g.action(ctx, s, { kind: "player", pid }, { a: "pickLevel", tier: "little" });
    g.action(ctx, s, { kind: "host" }, { a: "beginQuiz" });
  }
  const now = g.dealt!(s);
  noteDealt(ctx.state, id, now);
  return { fresh: now.filter((x) => !before.has(x)), repeats: seenIn(ctx, id).length === before.size };
};

/** Games with no deck to repeat: numbers, songs, colors, roles, or the players' own words. */
const NO_DECK = ["bingo", "freeze", "kitchen", "moonlight", "simon", "twotruths", "wordchain"];

describe("starting a game again in the same room", () => {
  it("every game with a deck says what it dealt", () => {
    expect(Object.values(GAMES).filter((g) => !g.dealt).map((g) => g.id).sort()).toEqual(NO_DECK);
  });

  for (const g of Object.values(GAMES).filter((x) => x.dealt)) {
    it(`${g.id}: new cards each time`, () => {
      const ctx = room();
      const opts = g.id === "namegame" ? { pictureOnly: true } : {};
      const sizes = [1, 2, 3].map(() => play(ctx, g.id, opts).fresh.length);
      expect(sizes[0], "dealt something").toBeGreaterThan(0);
      expect(sizes[1], "second start").toBe(sizes[0]);
      expect(sizes[2], "third start").toBe(sizes[0]);
    });

    it(`${g.id}: keeps dealing once everything has been seen`, () => {
      const ctx = room();
      const opts = g.id === "namegame" ? { pictureOnly: true } : {};
      for (let i = 0; i < 150; i++) play(ctx, g.id, opts);
      const seen = seenIn(ctx, g.id);
      expect(new Set(seen).size).toBe(seen.length);
    });
  }
});
