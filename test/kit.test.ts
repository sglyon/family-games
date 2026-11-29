// The shared game kit (src/kit): the pieces every game is built from.
import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import { Ballots, Clock, Collect, Refusal, Scores, TeamTurns, askerOf, bool, int, normalize, oneOf, options, orRefuse, refuse, rosterOf, shuffle } from "../src/kit";
import { fakeRoom, fakeRoster } from "../src/kit/testing";

const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

describe("options", () => {
  const O = options({ secs: int(10, 60, 30), on: bool(true), off: bool(false), deck: oneOf(["a", "b"], "a"), n: oneOf([3, 5], 5) });
  it("gives the lobby its defaults", () => {
    expect(O.defaults).toEqual({ secs: 30, on: true, off: false, deck: "a", n: 5 });
  });
  it("clamps whatever the lobby sends", () => {
    expect(O.parse({ secs: 99.6, on: "nope", off: "yes", deck: "z", n: 4 })).toEqual({ secs: 60, on: true, off: false, deck: "a", n: 5 });
    expect(O.parse({ secs: "12", on: false, off: true, deck: "b", n: 3 })).toEqual({ secs: 12, on: false, off: true, deck: "b", n: 3 });
    expect(O.parse({})).toEqual(O.defaults);
  });
});

describe("refusals", () => {
  it("is one error the room shows as a toast", () => {
    expect(() => refuse("Not now")).toThrow(Refusal);
    expect(() => orRefuse(Result.fail({ message: "Nope" }))).toThrow("Nope");
    expect(orRefuse(Result.succeed(3))).toBe(3);
  });
  it("authorizes the asker", () => {
    const ctx = fakeRoom({ players: { mia: 0, leo: 1 }, vip: "mia" });
    expect(askerOf(ctx, { kind: "host" }).controller).toBe(true);
    expect(() => askerOf(ctx, { kind: "host" }).player()).toThrow(Refusal);
    expect(() => askerOf(ctx, { kind: "player", pid: "leo" }).controllerOnly()).toThrow(Refusal);
    expect(askerOf(ctx, { kind: "player", pid: "mia" }).controller).toBe(true);
    expect(askerOf(ctx, { kind: "player", pid: "leo" }).player()).toBe("leo");
  });
});

describe("clock", () => {
  it("pauses and resumes, and only alarms while running", () => {
    const t = Clock.running(1000, 5000);
    expect(Clock.alarmAt(t)).toBe(6000);
    const p = Clock.pause(t, 3000);
    expect(p).toEqual({ deadline: null, pausedLeft: 3000 });
    expect(Clock.alarmAt(p)).toBe(null);
    expect(Clock.expired(p, 99_999)).toBe(false);
    expect(Clock.remaining(p, 99_999)).toBe(3000);
    const r = Clock.togglePause(p, 10_000);
    expect(r).toEqual({ deadline: 13_000, pausedLeft: null });
    expect(Clock.expired(r, 13_000)).toBe(true);
    expect(Clock.earliest(null, 5, undefined, 3)).toBe(3);
  });
});

describe("team turns", () => {
  const roster = fakeRoster({ players: { a1: 0, b1: 1, a2: 0, b2: 1 }, asleep: ["a2"] });
  it("rotates givers within a team, skipping sleeping phones", () => {
    let t = TeamTurns.pickGiver(roster, TeamTurns.noTurnYet, false);
    expect(t.giver).toBe("a1");
    t = TeamTurns.pickGiver(roster, t, true); // a2 is asleep
    expect(t.giver).toBe("a1");
    t = TeamTurns.passToNextTeam(roster, t);
    expect([t.teamTurn, t.giver]).toEqual([1, "b2"]);
    t = TeamTurns.passToNextTeam(roster, t);
    expect([t.teamTurn, t.giver]).toEqual([0, "a1"]);
    expect(TeamTurns.pickGiver(roster, t, false, "a1").giver).toBe("a2"); // a1 leaving
  });
  it("falls back to the first active team", () => {
    const t = TeamTurns.pickGiver(roster, { ...TeamTurns.noTurnYet, teamTurn: 3 }, false);
    expect(t.teamTurn).toBe(0);
    expect(TeamTurns.randomTeam(roster, () => 0.99)).toBe(1);
  });
});

describe("ballots and scores", () => {
  it("waits only for awake seated players", () => {
    const box = { a: 1 };
    expect(Ballots.waitingOn(["a", "b", "c"], Ballots.inBox(box), (p) => p !== "c")).toEqual(["b"]);
    expect(Ballots.allIn(["a", "c"], Ballots.inBox(box), (p) => p !== "c")).toBe(true);
  });
  it("counts votes", () => {
    const t = Ballots.tally(["x", "y", "x", "z", "y"]);
    expect(t).toEqual([{ target: "x", votes: 2 }, { target: "y", votes: 2 }, { target: "z", votes: 1 }]);
    expect(Ballots.clearLeader(t)).toBe(null);
    expect(Ballots.mostVoted(t)).toEqual(["x", "y"]);
    expect(Ballots.topK(t, 3)).toEqual(["x", "y", "z"]);
    expect(Ballots.clearLeader(Ballots.tally(["x", "x", "y"]))).toBe("x");
    expect(Ballots.tallyRecord(["x", "y", "x"])).toEqual({ x: 2, y: 1 });
  });
  it("ranks players with shared places", () => {
    expect(Scores.standings({ a: 5, b: 9, c: 5 }, ["a", "b", "c", "d"])).toEqual([
      { pid: "b", score: 9, place: 1 }, { pid: "a", score: 5, place: 2 }, { pid: "c", score: 5, place: 2 }, { pid: "d", score: 0, place: 4 },
    ]);
    expect(Scores.leaders([0, 1, 2], (t) => [3, 5, 5][t])).toEqual([1, 2]);
    expect(Scores.teamTotals({ a: 1, b: 2, c: 4 }, ["a", "b", "c"], (p) => (p === "b" ? 1 : 0), 3)).toEqual([5, 2, 0]);
    expect(Scores.addPoints({ a: 1 }, "a", 2)).toEqual({ a: 3 });
  });
});

describe("submission windows", () => {
  it("closes when everyone awake is in, or at the deadline", () => {
    let w = Collect.open<string>(["a", "b", "c"], 0, 10_000);
    w = Collect.put(w, "a", "cat");
    expect(() => Collect.put(w, "zed", "dog")).toThrow(Refusal);
    expect(Collect.isClosed(w, 5_000)).toBe(false);
    expect(Collect.isClosed(w, 5_000, (p) => p === "a")).toBe(true); // b and c asleep
    expect(Collect.isClosed(w, 10_000)).toBe(true);
    w = Collect.unseat(Collect.put(w, "b", "cow"), "c");
    expect(Collect.isClosed(w, 0)).toBe(true);
    expect(Collect.entries(w)).toEqual([["a", "cat"], ["b", "cow"]]);
    expect(Collect.waiting(Collect.take(w, "a"))).toEqual(["a"]);
    expect(Collect.alarmAt(Collect.open(["a"], 0, null))).toBe(null);
  });
});

describe("small pieces", () => {
  it("shuffles the same way everywhere (seeded)", () => {
    expect(shuffle([1, 2, 3, 4], seq([0.1, 0.7, 0.3]))).toEqual([2, 4, 3, 1]);
  });
  it("compares typed answers loosely", () => {
    expect(normalize("  Grandma's  HOUSE! ")).toBe("grandma s house");
  });
  it("builds a roster from the room", () => {
    const r = rosterOf(fakeRoom({ players: { mia: 0, leo: 1 }, asleep: ["leo"] }));
    expect([r.ids(), r.connected("leo"), r.teamOf("leo"), r.members(0), r.activeTeams()]).toEqual([["mia", "leo"], false, 1, ["mia"], [0, 1]]);
  });
});

describe("players without a phone", () => {
  const ctx = fakeRoom({ players: { mom: 0, ava: 1, dad: 0 }, vip: "mom", asleep: ["dad"], guests: { ava: "mom" } });
  const roster = fakeRoster({ players: { mom: 0, ava: 1, dad: 0 }, vip: "mom", asleep: ["mom"], guests: { ava: "mom" } });
  it("knows which phone a player uses", () => {
    expect(roster.deviceOf("ava")).toBe("mom");
    expect(roster.deviceOf("mom")).toBe("mom");
  });
  it("wakes and sleeps with the phone carrying them, and shares its helper powers", () => {
    expect(roster.connected("ava")).toBe(false);
    expect(ctx.connected("ava")).toBe(true);
    expect(ctx.isController({ kind: "player", pid: "ava" })).toBe(true);
    expect(ctx.isController({ kind: "player", pid: "dad" })).toBe(false);
  });
});
