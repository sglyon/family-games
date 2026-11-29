import { describe, expect, it } from "vitest";
import { bedFor, stingFor } from "../client/src/music/moods";

describe("TV music moods", () => {
  const now = 1_000_000;
  it("thinks while a long clock has time left, and builds over its last 15 seconds", () => {
    expect(bedFor({ phase: "write", deadline: now + 60_000, turnMs: 90_000 }, now)).toEqual({ bed: "think", intensity: 0 });
    expect(bedFor({ phase: "write", deadline: now + 15_000, turnMs: 90_000 }, now)).toEqual({ bed: "tense", intensity: 0 });
    expect(bedFor({ phase: "write", deadline: now + 3_000, turnMs: 90_000 }, now).intensity).toBeCloseTo(0.8);
    expect(bedFor({ phase: "write", deadline: now - 1, turnMs: 90_000 }, now).bed).toBe("think");
  });
  it("keeps short clocks calm (Word Chain turns, Simon's calls)", () => {
    expect(bedFor({ phase: "turn", deadline: now + 5_000, turnMs: 20_000 }, now).bed).toBe("think");
  });
  it("never counts down on a reveal, and paused clocks stay calm", () => {
    expect(bedFor({ phase: "reveal", deadline: now + 5_000 }, now).bed).toBe("think");
    expect(bedFor({ phase: "turn", deadline: null, turnMs: 60_000 }, now).bed).toBe("think");
  });
  it("plays the night bed at night and the lobby bed once the game is over", () => {
    expect(bedFor({ phase: "night", deadline: now + 5_000 }, now).bed).toBe("night");
    expect(bedFor({ phase: "gameOver" }, now).bed).toBe("lobby");
  });
  it("stings on reveals and at game over, only when the phase changes", () => {
    expect(stingFor({ phase: "vote" }, { phase: "reveal" })).toBe("reveal");
    expect(stingFor({ phase: "reveal" }, { phase: "reveal" })).toBe(null);
    expect(stingFor({ phase: "reveal" }, { phase: "gameOver" })).toBe("fanfare");
    expect(stingFor(null, { phase: "gameOver" })).toBe(null);
    expect(stingFor({ phase: "write" }, { phase: "vote" })).toBe(null);
  });
});

describe("TV music pools", async () => {
  const { POOLS } = await import("../client/src/music/index");
  const { TRACKS, STINGS } = await import("../client/src/music/tracks");
  it("names only tracks and stings that exist, each in its own slot", () => {
    for (const [slot, ids] of Object.entries(POOLS)) {
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        const x = [...TRACKS, ...STINGS].find((t) => t.id === id);
        expect(x?.slot, `${slot}: ${id}`).toBe(slot);
      }
    }
  });
});
