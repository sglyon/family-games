// Every game has a how-to-play sheet, it matches the game, and its screenshots exist.
import { existsSync } from "node:fs";
import { describe, expect, it } from "@effect/vitest";
import { GAMES } from "../src/games";
import { RULES, ruleIds } from "../src/games/howto";
import { shotsOf, teachScript } from "../src/kit/howto";

describe("how to play", () => {
  it("has a sheet for every game in the lobby, and none for games that don't exist", () => {
    expect([...ruleIds].sort()).toEqual(Object.keys(GAMES).sort());
  });
  for (const id of ruleIds) {
    const r = RULES[id];
    describe(id, () => {
      it("uses the game's own title and emoji", () => {
        expect(r.title).toBe(GAMES[id].title);
        expect(r.emoji).toBe(GAMES[id].emoji);
      });
      it("stays short enough to read aloud to a 6-year-old", () => {
        expect(r.steps.length).toBeGreaterThanOrEqual(3);
        expect(r.steps.length).toBeLessThanOrEqual(7);
        for (const s of r.steps) expect(s.text.length, s.text).toBeLessThanOrEqual(200);
        expect(r.goal.length).toBeLessThanOrEqual(120);
      });
      it("has every screenshot it shows (npm run shots)", () => {
        for (const shot of shotsOf(r)) expect(existsSync(`public/rules/${id}/${shot}.jpg`), `${id}/${shot}.jpg`).toBe(true);
      });
      it("teaches every step, in order, with stable keys", () => {
        const script = teachScript(r);
        expect(script[0].show.kind).toBe("intro");
        expect(script.filter((l) => l.show.kind === "step").length).toBe(r.steps.length);
        expect(new Set(script.map((l) => l.key)).size).toBe(script.length);
      });
    });
  }
});
