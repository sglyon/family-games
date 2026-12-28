// The lobby's shared controls (src/lobby.ts): the pick, its options, and commands for the TV.
import { describe, expect, it } from "@effect/vitest";
import { NO_TV, firstPick, pickGame, setOpt, startOpts, tvCommand } from "../src/lobby";
import { Refusal } from "../src/kit";

const GAMES = {
  namegame: { id: "namegame", defaultOpts: { rounds: 3, seconds: 60, kids: false } },
  bingo: { id: "bingo", defaultOpts: { deck: "numbers", size: 5 } },
};

describe("the pick", () => {
  it("starts on the first game, with no changes", () => {
    expect(firstPick(Object.values(GAMES))).toEqual({ game: "namegame", opts: {} });
  });
  it("picks a known game and starts its changes over", () => {
    expect(pickGame(GAMES, "bingo")).toEqual({ game: "bingo", opts: {} });
    expect(() => pickGame(GAMES, "nope")).toThrow(Refusal);
  });
  it("changes only the picked game's own options, with a value of the same kind", () => {
    const p = setOpt(GAMES, { game: "namegame", opts: {} }, "seconds", 30);
    expect(setOpt(GAMES, p, "kids", true)).toEqual({ game: "namegame", opts: { seconds: 30, kids: true } });
    expect(() => setOpt(GAMES, p, "deck", "words")).toThrow("no such option");
    expect(() => setOpt(GAMES, p, "seconds", "lots")).toThrow(Refusal);
    expect(() => setOpt(GAMES, p, "toString", 1)).toThrow(Refusal);
  });
  it("starts a game with its defaults, last run, the lobby's changes, then what was sent", () => {
    const g = GAMES.namegame;
    expect(startOpts(g, { rounds: 2 }, { game: "namegame", opts: { seconds: 30 } }, {})).toEqual({ rounds: 2, seconds: 30, kids: false });
    expect(startOpts(g, { rounds: 2 }, { game: "namegame", opts: { seconds: 30 } }, { seconds: 90 })).toEqual({ rounds: 2, seconds: 90, kids: false });
    // another game's changes don't leak in
    expect(startOpts(g, undefined, { game: "bingo", opts: { size: 3 } }, {})).toEqual(g.defaultOpts);
  });
});

describe("commands for the TV", () => {
  it("counts every command, and tracks what the TV shows", () => {
    const a = tvCommand(NO_TV, "teach", "bingo", GAMES);
    expect(a).toMatchObject({ seq: 1, cmd: "teach", from: "phone", show: "teach", showGame: "bingo" });
    const b = tvCommand(a, "next", null, GAMES);
    expect(b).toMatchObject({ seq: 2, cmd: "next", show: "teach", showGame: "bingo", game: "bingo" });
    const c = tvCommand(b, "rules", "namegame", GAMES);
    expect(c).toMatchObject({ seq: 3, show: "rules", showGame: "namegame" });
    const d = tvCommand(c, "close", null, GAMES);
    expect(d).toMatchObject({ seq: 4, show: null, showGame: null });
  });
  it("only steps through a lesson that is playing, and only teaches known games", () => {
    expect(() => tvCommand(NO_TV, "next", null, GAMES)).toThrow(Refusal);
    expect(() => tvCommand(NO_TV, "teach", "nope", GAMES)).toThrow(Refusal);
    expect(() => tvCommand(NO_TV, "rules", null, GAMES)).toThrow(Refusal);
  });
  it("hears from the TV alone whether it can play sound", () => {
    expect(NO_TV.audio).toBe(false);
    expect(tvCommand(NO_TV, "audioOn", null, GAMES, "tv")).toMatchObject({ audio: true, show: null });
    expect(() => tvCommand(NO_TV, "audioOn", null, GAMES, "phone")).toThrow("Only the TV");
  });
  it("turns the TV's sound off and on without changing what it shows", () => {
    const t = tvCommand(tvCommand(NO_TV, "rules", "bingo", GAMES), "mute", null, GAMES);
    expect(t).toMatchObject({ muted: true, show: "rules", showGame: "bingo" });
    expect(tvCommand(t, "unmute", null, GAMES).muted).toBe(false);
  });
});
