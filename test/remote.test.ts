import { describe, expect, it } from "vitest";
import { nextBox, type Box } from "../client/src/remote";

const box = (left: number, top: number, w = 100, h = 50): Box => ({ left, top, right: left + w, bottom: top + h });

describe("the Apple TV remote's next button", () => {
  //  0 1
  //  2 3
  const grid = [box(0, 0), box(120, 0), box(0, 70), box(120, 70)];
  const from = (i: number, dir: "up" | "down" | "left" | "right") => {
    const rest = grid.filter((_, j) => j !== i);
    const n = nextBox(grid[i], dir, rest);
    return n < 0 ? -1 : grid.indexOf(rest[n]);
  };
  it("moves one step in each direction", () => {
    expect([from(0, "right"), from(0, "down"), from(3, "left"), from(3, "up")]).toEqual([1, 2, 2, 1]);
  });
  it("stays put at the edges", () => {
    expect([from(0, "left"), from(0, "up"), from(3, "right"), from(3, "down")]).toEqual([-1, -1, -1, -1]);
  });
  it("prefers a button straight ahead over a nearer one off to the side", () => {
    expect(nextBox(box(0, 0), "down", [box(300, 60), box(0, 200)])).toBe(1);
  });
  it("still gets to a button that is only off to the side", () => {
    expect(nextBox(box(0, 0), "down", [box(900, 400)])).toBe(0);
  });
});
