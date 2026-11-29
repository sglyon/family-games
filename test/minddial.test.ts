import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import * as D from "../src/games/minddial/domain";
import { project } from "../src/games/minddial";
import { ALL_CARDS, cardsIn } from "../src/games/minddial/cards";
import { fakeRoom, fakeRoster } from "../src/kit/testing";

const TEAMS = { a1: 0, a2: 0, a3: 0, b1: 1, b2: 1, c1: 2 };
const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
const env = (now = 0, players: Record<string, number> = TEAMS, asleep: string[] = []): D.Env => ({
  now, roster: fakeRoster({ players, asleep }), random: seq([0.1, 0.7, 0.3, 0.9, 0.5]),
});
const opts = (o: Partial<D.Options> = {}): D.Options => ({ ...D.clampOptions({}), ...o });
const helper: D.Actor = { pid: null, controller: true };
const as = (pid: string): D.Actor => ({ pid, controller: false });
const ok = (r: ReturnType<typeof D.decide>) => {
  if (Result.isFailure(r)) throw new Error("rejected: " + r.failure.message);
  return r.success;
};
const why = (r: ReturnType<typeof D.decide>) => (Result.isFailure(r) ? r.failure.message : "accepted");

/** A game in the dial phase, with the target pinned. */
const dialing = (o: Partial<D.Options> = {}, players = TEAMS, target = 60) => {
  const e = env(0, players);
  const g0 = D.start(opts(o), e);
  const giver = g0.turn.giver!;
  const g = ok(D.decide({ ...g0, target }, { _tag: "Said", text: "  a warm bath " }, as(giver), e));
  return { g, giver, e };
};

describe("Mind Dial", () => {
  it("starts with a clue-giver holding a card and a secret spot away from the ends", () => {
    const g = D.start(opts(), env());
    expect(g.phase).toBe("clue");
    expect(g.turnNo).toBe(1);
    expect(TEAMS[g.turn.giver as keyof typeof TEAMS]).toBe(g.turn.teamTurn);
    expect(g.target).toBeGreaterThanOrEqual(D.EDGE);
    expect(g.target).toBeLessThanOrEqual(100 - D.EDGE);
    expect(g.dial).toBe(50);
    expect(g.dialers).not.toContain(g.turn.giver);
    expect(g.dialers.every((p) => TEAMS[p as keyof typeof TEAMS] === g.turn.teamTurn)).toBe(true);
  });

  it("clamps options", () => {
    expect(D.clampOptions({ turns: 9, seconds: 45, deck: "nope", bets: "x" })).toMatchObject({ turns: 4, seconds: 90, deck: "kids", bets: true });
  });

  it("has unique card ids and every deck has cards", () => {
    expect(new Set(ALL_CARDS.map((c) => c.id)).size).toBe(ALL_CARDS.length);
    for (const d of ["kids", "family", "silly", "mix"] as const) expect(cardsIn(d).length).toBeGreaterThan(15);
  });

  it("scores by rings", () => {
    expect(D.score(0)).toEqual({ ring: "bullseye", points: 4 });
    expect(D.score(4)).toEqual({ ring: "bullseye", points: 4 });
    expect(D.score(5).points).toBe(3);
    expect(D.score(10).points).toBe(3);
    expect(D.score(16).points).toBe(2);
    expect(D.score(17)).toEqual({ ring: "miss", points: 0 });
  });

  it("only the clue-giver says the clue; a typed clue is trimmed and the clock starts", () => {
    const e = env(1000);
    const g = D.start(opts(), e);
    const other = Object.keys(TEAMS).find((p) => p !== g.turn.giver)!;
    expect(why(D.decide(g, { _tag: "Said", text: "" }, as(other), e))).toMatch(/clue-giver/);
    const d = ok(D.decide(g, { _tag: "Said", text: "  a warm bath " }, as(g.turn.giver!), e));
    expect(d.phase).toBe("dial");
    expect(d.clue).toBe("a warm bath");
    expect(d.timer.deadline).toBe(1000 + 90_000);
    expect(ok(D.decide(g, { _tag: "Said", text: "" }, as(g.turn.giver!), e)).clue).toBeNull();
  });

  it("swapping deals a new card and a new spot", () => {
    const e = env();
    const g = D.start(opts(), e);
    const s = ok(D.decide(g, { _tag: "Swap" }, as(g.turn.giver!), e));
    expect(s.card.id).not.toBe(g.card.id);
    expect(s.phase).toBe("clue");
  });

  it("teammates turn the dial; the giver and other teams can't", () => {
    const { g, giver, e } = dialing();
    const mate = g.dialers[0];
    const rival = Object.keys(TEAMS).find((p) => TEAMS[p as keyof typeof TEAMS] !== g.turn.teamTurn)!;
    const moved = ok(D.decide(g, { _tag: "Turn", pos: 71.6 }, as(mate), e));
    expect(moved.dial).toBe(72);
    expect(moved.dialBy).toBe(mate);
    expect(ok(D.decide(moved, { _tag: "Turn", pos: 400 }, as(mate), e)).dial).toBe(100);
    expect(why(D.decide(g, { _tag: "Turn", pos: 10 }, as(giver), e))).toMatch(/Just watch/);
    expect(why(D.decide(g, { _tag: "Turn", pos: 10 }, as(rival), e))).toMatch(/not your team/);
    // the same spot again from the same player is no change at all
    expect(ok(D.decide(moved, { _tag: "Turn", pos: 72 }, as(mate), e)).version).toBe(moved.version);
  });

  it("a team of one: everyone else turns the dial, and nobody bets", () => {
    const players = { solo: 0, b1: 1, b2: 1 };
    const e = env(0, players);
    const g0 = D.start(opts(), e);
    const g = { ...g0, turn: { ...g0.turn, teamTurn: 0, giver: "solo" }, dialers: D.dialersFor(e.roster, 0, "solo") };
    expect(g.dialers).toEqual(["b1", "b2"]);
    expect(D.bettingTeams(g, e.roster)).toEqual([]);
  });

  it("locking opens bets for the other teams, and the last bet reveals", () => {
    const { g, e } = dialing({}, TEAMS, 60);
    const mate = g.dialers[0];
    let x = ok(D.decide(g, { _tag: "Turn", pos: 50 }, as(mate), e));
    x = ok(D.decide(x, { _tag: "Lock" }, as(mate), e));
    expect(x.phase).toBe("bet");
    const betting = D.bettingTeams(x, e.roster);
    expect(betting).not.toContain(x.turn.teamTurn);
    expect(betting.length).toBe(2);
    expect(why(D.decide(x, { _tag: "Bet", side: "left" }, as(mate), e))).toMatch(/other teams/);
    const bettors = D.bettors(x, e.roster);
    // secret (60) is right of the needle (50): all but the last bettor say right, the last says left
    for (const p of bettors.slice(0, -1)) x = ok(D.decide(x, { _tag: "Bet", side: "right" }, as(p), e));
    expect(x.phase).toBe("bet");
    expect(D.waitingOn(x, e.roster)).toEqual([bettors[bettors.length - 1]]);
    x = ok(D.decide(x, { _tag: "Bet", side: "left" }, as(bettors[bettors.length - 1]), e));
    expect(x.phase).toBe("reveal");
    expect(x.outcome).toMatchObject({ distance: 10, ring: "close", points: 3, side: "right" });
    expect(x.scores[x.turn.teamTurn]).toBe(3);
    for (const b of x.outcome!.bets) expect(x.scores[b.team]).toBe(b.won ? 1 : 0);
    expect(x.turnsTaken[x.turn.teamTurn]).toBe(1);
  });

  it("a split team vote is no bet", () => {
    const players = { a1: 0, a2: 0, b1: 1, b2: 1 };
    const { g, e } = dialing({}, players, 70);
    let x = ok(D.decide(g, { _tag: "Lock" }, helper, e));
    x = ok(D.decide(x, { _tag: "Bet", side: "left" }, as(x.turn.teamTurn === 0 ? "b1" : "a1"), e));
    x = ok(D.decide(x, { _tag: "Bet", side: "right" }, as(x.turn.teamTurn === 0 ? "b2" : "a2"), e));
    expect(x.phase).toBe("reveal");
    expect(x.outcome!.bets[0]).toMatchObject({ side: null, won: false, left: 1, right: 1 });
  });

  it("bets off: lock goes straight to the reveal", () => {
    const { g, e } = dialing({ bets: false });
    expect(ok(D.decide(g, { _tag: "Lock" }, as(g.dialers[0]), e)).phase).toBe("reveal");
  });

  it("the dial clock locks the needle, the bet clock reveals", () => {
    const { g } = dialing({ seconds: 60 });
    const t1 = D.tick(g, env(60_000));
    expect(t1.phase).toBe("bet");
    expect(D.nextAlarm(t1)).toBe(60_000 + D.BET_SECONDS * 1000);
    expect(D.tick(t1, env(60_000 + D.BET_SECONDS * 1000)).phase).toBe("reveal");
    // no clock: no alarm
    expect(D.nextAlarm(dialing({ seconds: 0 }).g)).toBeNull();
  });

  it("every team gives clues `turns` times, then the game ends", () => {
    let g = D.start(opts({ turns: 1, bets: false }), env());
    const gave = new Set<number>();
    for (let k = 0; k < 3; k++) {
      gave.add(g.turn.teamTurn);
      g = ok(D.decide(g, { _tag: "Said", text: "" }, as(g.turn.giver!), env()));
      g = ok(D.decide(g, { _tag: "Lock" }, helper, env()));
      g = ok(D.decide(g, { _tag: "Next" }, helper, env()));
    }
    expect(gave.size).toBe(3);
    expect(g.phase).toBe("gameOver");
    const again = ok(D.decide(g, { _tag: "PlayAgain" }, helper, env()));
    expect(again.phase).toBe("clue");
    expect(again.scores.every((s) => s === 0)).toBe(true);
  });

  it("the secret spot reaches only the clue-giver until the reveal", () => {
    const ctx = fakeRoom({ players: TEAMS });
    const { g, giver } = dialing();
    const mate = g.dialers[0];
    expect(project(ctx, g, { kind: "player", pid: giver }).target).toBe(60);
    expect(project(ctx, g, { kind: "player", pid: mate }).target).toBeNull();
    expect(project(ctx, g, { kind: "host" }).target).toBeNull();
    expect(project(ctx, g, { kind: "player", pid: mate }).canDial).toBe(true);
    expect(why(D.decide(g, { _tag: "Reveal" }, helper, env()))).toBe("Not now"); // only from bets
    const locked = ok(D.decide(g, { _tag: "Lock" }, helper, env()));
    const shown = ok(D.decide(locked, { _tag: "Reveal" }, helper, env()));
    expect(project(ctx, shown, { kind: "host" }).target).toBe(60);
  });

  it("a clue-giver who leaves before the clue is replaced by a teammate", () => {
    const e = env();
    const g = D.start(opts(), e);
    const out = g.turn.giver!;
    const left = D.playerLeft(g, out, env(0, Object.fromEntries(Object.entries(TEAMS).filter(([p]) => p !== out))));
    expect(left.turn.giver).not.toBe(out);
    expect(left.turn.giver).not.toBeNull();
    expect(left.dialers).not.toContain(left.turn.giver);
  });
});
