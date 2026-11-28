import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import { isDeckId } from "../src/games/thinkingcap/deck";
import * as D from "../src/games/thinkingcap/domain";

// A fake room: two teams of two, everyone's phone awake unless we say otherwise.
const room = (teams: Record<string, number> = { a1: 0, a2: 0, b1: 1, b2: 1 }, asleep: string[] = []): D.Roster => ({
  activeTeams: () => [...new Set(Object.values(teams))].sort(),
  members: (t) => Object.keys(teams).filter((p) => teams[p] === t),
  teamOf: (p) => teams[p] ?? null,
  isConnected: (p) => !asleep.includes(p),
});

const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
const env = (now: number, roster = room()): D.Env => ({ now, roster, random: seq([0.1, 0.7, 0.3, 0.9, 0.5]) });

const helper: D.Actor = { pid: null, controller: true };
const as = (pid: string): D.Actor => ({ pid, controller: false });
const opts = (o: Partial<D.Options> = {}): D.Options => ({ turnSeconds: 60, turnsPerTeam: 2, deck: "animals", ...o });

const ok = (r: ReturnType<typeof D.decide>) => {
  if (Result.isFailure(r)) throw new Error("rejected: " + r.failure.reason);
  return r.success;
};
const why = (r: ReturnType<typeof D.decide>) => (Result.isFailure(r) ? r.failure.reason : "accepted");

/** Start a turn and run out the countdown. */
const playing = (g: D.ThinkingCap, t = 0) => {
  const s = ok(D.decide(g, { _tag: "StartTurn" }, helper, env(t)));
  return { g: s, now: t + D.COUNTDOWN_MS };
};

describe("Thinking Cap", () => {
  it("starts ready, with a guesser from the starting team and a full shuffled pile", () => {
    const g = D.start(opts(), env(0));
    expect(g.phase).toBe("ready");
    expect(g.guesser).not.toBeNull();
    expect(room().teamOf(g.guesser!)).toBe(g.teamTurn);
    expect(g.pile.length).toBeGreaterThan(30);
  });

  it("clamps options and falls back to the mixed deck", () => {
    expect(D.clampOptions({ turnSeconds: 5, turnsPerTeam: 99, deck: "nope" }, isDeckId)).toEqual({ turnSeconds: 15, turnsPerTeam: 10, deck: "mix" });
  });

  it("prefers a guesser whose phone is awake", () => {
    const g = D.start(opts(), env(0, room({ a1: 0, a2: 0 }, ["a1"])));
    expect(g.guesser).toBe("a2");
  });

  it("only the guesser or the helper can start the turn", () => {
    const g = D.start(opts(), env(0));
    const other = ["a1", "a2", "b1", "b2"].find((p) => p !== g.guesser)!;
    expect(why(D.decide(g, { _tag: "StartTurn" }, as(other), env(0)))).toBe("It's not your turn");
    expect(ok(D.decide(g, { _tag: "StartTurn" }, as(g.guesser!), env(0))).phase).toBe("turn");
  });

  it("ignores tilts during the countdown, then scores a got and skips a pass", () => {
    const { g, now } = playing(D.start(opts(), env(0)));
    const first = g.card!;
    expect(D.decide(g, { _tag: "Mark", cardId: first.id, verdict: "got" }, as(g.guesser!), env(now - 1))).toEqual(Result.succeed(g));
    const g1 = ok(D.decide(g, { _tag: "Mark", cardId: first.id, verdict: "got" }, as(g.guesser!), env(now)));
    expect(g1.scores[g.teamTurn]).toBe(1);
    expect(g1.card!.id).not.toBe(first.id);
    const g2 = ok(D.decide(g1, { _tag: "Mark", cardId: g1.card!.id, verdict: "pass" }, as(g.guesser!), env(now + 1)));
    expect(g2.scores[g.teamTurn]).toBe(1);
    expect(g2.marks.map((m) => m.verdict)).toEqual(["got", "pass"]);
  });

  it("drops a stale mark for a card that is no longer up (double tilt)", () => {
    const { g, now } = playing(D.start(opts(), env(0)));
    const g1 = ok(D.decide(g, { _tag: "Mark", cardId: g.card!.id, verdict: "got" }, as(g.guesser!), env(now)));
    const again = ok(D.decide(g1, { _tag: "Mark", cardId: g.card!.id, verdict: "got" }, as(g.guesser!), env(now)));
    expect(again).toBe(g1);
  });

  it("lets teammates judge but not the other team", () => {
    const { g, now } = playing(D.start(opts(), env(0)));
    const mate = room().members(g.teamTurn).find((p) => p !== g.guesser)!;
    const rival = room().members(1 - g.teamTurn)[0];
    expect(why(D.decide(g, { _tag: "Mark", cardId: g.card!.id, verdict: "got" }, as(rival), env(now)))).toBe("Only the guessing team can do that");
    expect(ok(D.decide(g, { _tag: "Mark", cardId: g.card!.id, verdict: "got" }, as(mate), env(now))).scores[g.teamTurn]).toBe(1);
  });

  it("undo puts the last card back up and takes the point away", () => {
    const { g, now } = playing(D.start(opts(), env(0)));
    const first = g.card!;
    const g1 = ok(D.decide(g, { _tag: "Mark", cardId: first.id, verdict: "got" }, helper, env(now)));
    const g2 = ok(D.decide(g1, { _tag: "Undo" }, helper, env(now)));
    expect(g2.card).toEqual(first);
    expect(g2.scores[g.teamTurn]).toBe(0);
    expect(g2.pile[0]).toEqual(g1.card);
  });

  it("time running out ends the turn and returns the unfinished card to the pile", () => {
    const { g, now } = playing(D.start(opts({ turnSeconds: 20 }), env(0)), 1000);
    const up = g.card!;
    expect(D.tick(g, now + 19_999)).toBe(g);
    const done = D.tick(g, now + 20_000);
    expect(done.phase).toBe("turnEnd");
    expect(done.lastEnd).toBe("time");
    expect(done.pile[done.pile.length - 1]).toEqual(up);
    expect(done.turnsTaken[g.teamTurn]).toBe(1);
    expect(D.nextAlarm(done)).toBeNull();
  });

  it("pause stops the clock and resume gives the same time back", () => {
    const { g, now } = playing(D.start(opts({ turnSeconds: 30 }), env(0)));
    expect(why(D.decide(g, { _tag: "Pause" }, helper, env(now - 500)))).toBe("Wait for the countdown");
    const p = ok(D.decide(g, { _tag: "Pause" }, helper, env(now + 10_000)));
    expect(p.pausedLeft).toBe(20_000);
    expect(D.nextAlarm(p)).toBeNull();
    expect(D.tick(p, now + 999_999).phase).toBe("turn");
    const r = ok(D.decide(p, { _tag: "Pause" }, helper, env(now + 50_000)));
    expect(r.deadline).toBe(now + 70_000);
  });

  it("alternates teams, rotates guessers, and ends after every team's turns", () => {
    let g = D.start(opts({ turnsPerTeam: 2 }), env(0));
    const guessers: string[] = [];
    for (let turn = 0; turn < 4; turn++) {
      expect(g.phase).toBe("ready");
      guessers.push(g.guesser!);
      g = ok(D.decide(g, { _tag: "StartTurn" }, helper, env(0)));
      g = ok(D.decide(g, { _tag: "EndTurn" }, helper, env(10)));
      g = ok(D.decide(g, { _tag: "NextTurn" }, helper, env(20)));
    }
    expect(g.phase).toBe("gameOver");
    expect(new Set(guessers).size).toBe(4); // two turns each team, both members guessed
    expect(guessers.map((p) => room().teamOf(p))).toEqual([guessers[0], guessers[1], guessers[0], guessers[1]].map((p) => room().teamOf(p)));
    expect(room().teamOf(guessers[0])).not.toBe(room().teamOf(guessers[1]));
  });

  it("reshuffles the deck when the pile runs out", () => {
    const { g, now } = playing(D.start(opts(), env(0)));
    let s = { ...g, pile: [] };
    s = ok(D.decide(s, { _tag: "Mark", cardId: s.card!.id, verdict: "pass" }, helper, env(now)));
    expect(s.card).not.toBeNull();
    expect(s.card!.id).not.toBe(g.card!.id);
    expect(s.pile.length).toBeGreaterThan(30);
  });

  it("picks a new guesser when the guesser is removed mid-turn", () => {
    const r = room();
    const { g } = playing(D.start(opts(), env(0, r)));
    const gone = g.guesser!;
    const after = D.playerLeft(g, gone, env(100, r));
    expect(after.phase).toBe("turnEnd");
    expect(after.guesser).not.toBe(gone);
    expect(r.teamOf(after.guesser!)).toBe(g.teamTurn);
  });

  it("reports winners and ties", () => {
    const g = { ...D.start(opts(), env(0)), scores: [3, 3, 0, 0] };
    expect(D.winners(g, [0, 1])).toEqual([0, 1]);
    expect(D.winners({ ...g, scores: [1, 4, 0, 0] }, [0, 1])).toEqual([1]);
  });

  it("bumps the version on every accepted change", () => {
    const g = D.start(opts(), env(0));
    expect(ok(D.decide(g, { _tag: "StartTurn" }, helper, env(0))).version).toBe(g.version + 1);
  });
});
