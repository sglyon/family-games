import { describe, expect, it } from "vitest";
import { rosterGrid } from "../client/src/view";

describe("the lobby's roster grid", () => {
  it("has a place for everyone, whatever the teams", () => {
    for (const sheets of [1, 2, 3, 4]) for (let most = 0; most <= 40; most++) {
      const { cols, rows } = rosterGrid(sheets, most);
      expect(cols * rows).toBeGreaterThanOrEqual(most);
      expect(rows).toBeGreaterThanOrEqual(1);
    }
  });
});
