import { describe, expect, it } from "vitest";
import { uiForId } from "../client/src/games";
import { spyCountFor } from "../src/games/secretloc/domain";
import { foxCount } from "../src/games/moonlight/rules";
import { oddCountFor } from "../src/games/oddoneout/domain";

const note = (id: string, o: Record<string, unknown>, n: number) => uiForId(id)!.lobbyNote!(o as never, n);

describe("the lobby says what the options will really do", () => {
  it("names the number a hidden side gets, only when it isn't the number asked for", () => {
    for (const [id, key, count, min] of [["moonlight", "foxes", foxCount, 4], ["secretloc", "spies", spyCountFor, 3], ["oddoneout", "oddCount", oddCountFor, 3]] as const)
      for (let n = min; n <= 30; n++) for (let asked = 0; asked <= 3; asked++) {
        const said = note(id, { [key]: asked }, n), got = count(n, asked);
        if (asked === 0 || got === asked) expect(said).toBeNull();
        else expect(said).toMatch(new RegExp(`^With ${n} players: ${got} `));
      }
    expect(note("moonlight", { foxes: 4 }, 5)).toBe("With 5 players: 2 foxes");
    expect(note("secretloc", { spies: 2 }, 4)).toBe("With 4 players: 1 spy");
  });

  it("says when a vote or a timed hint can't happen", () => {
    expect(note("storychain", { vote: true, perStory: 4 }, 4)).toContain("no vote");
    expect(note("storychain", { vote: true, perStory: 4 }, 5)).toBeNull();
    expect(note("storychain", { vote: false, perStory: 4 }, 4)).toBeNull();
    expect(note("emoji", { hints: "auto", seconds: 0 }, 4)).toContain("tap");
    expect(note("emoji", { hints: "auto", seconds: 60 }, 4)).toBeNull();
  });

  it("shows teams for Trivia only with Teams on", () => {
    const { teamless } = uiForId("trivia")!;
    expect(typeof teamless === "function" && [teamless({ teams: true }), teamless({ teams: false })]).toEqual([false, true]);
  });
});
