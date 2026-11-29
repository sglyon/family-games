import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import * as D from "../src/games/agentgrid/domain";
import { project } from "../src/games/agentgrid";
import { fakeRoom, fakeRoster } from "../src/kit/testing";

const TEAMS = { a1: 0, a2: 0, a3: 0, b1: 1, b2: 1 };
const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
const env = (now = 0, players: Record<string, number> = TEAMS, guests: Record<string, string> = {}, asleep: string[] = []): D.Env => ({
  now, roster: fakeRoster({ players, guests, asleep }), random: seq([0.1, 0.7, 0.3, 0.9, 0.5, 0.2]),
});
const opts = (o: Partial<D.Options> = {}): D.Options => ({ ...D.clampOptions({}), ...o });
const tv: D.Actor = { pid: null, controller: true, team: null };
const as = (pid: string, players: Record<string, number> = TEAMS): D.Actor => ({ pid, controller: false, team: players[pid] ?? null });

const ok = (r: ReturnType<typeof D.decide>) => {
  if (Result.isFailure(r)) throw new Error("rejected: " + r.failure.message);
  return r.success;
};
const why = (r: ReturnType<typeof D.decide>) => (Result.isFailure(r) ? r.failure.message : "accepted");

const clue = (g: D.AgentGrid, word = "zzz", count = 2, players = TEAMS) => {
  const t = D.currentTeam(g)!;
  return ok(D.decide(g, { _tag: "Clue", word, count }, as(g.givers[t]!, players), env(1, players)));
};
const guesserOf = (g: D.AgentGrid, players = TEAMS) => {
  const t = D.currentTeam(g)!;
  return Object.keys(players).find((p) => players[p as keyof typeof players] === t && p !== g.givers[t])!;
};
/** Point and open a card as a guesser on the team that's up. */
const openCard = (g: D.AgentGrid, card: number, who: D.Actor = as(guesserOf(g)), players = TEAMS) => {
  const pointed = ok(D.decide(g, { _tag: "Tap", card }, who, env(2, players)));
  return ok(D.decide(pointed, { _tag: "Tap", card }, who, env(3, players)));
};
const cardOf = (g: D.AgentGrid, owner: D.Owner) => g.cards.find((c) => c.owner === owner && c.openedBy === null)!;

describe("Agent Grid", () => {
  it("deals each team its cards (starter one more), one Alarm, the rest nobody's", () => {
    expect(D.cardsPerTeam(25, 2)).toEqual([9, 8]);
    expect(D.cardsPerTeam(20, 4)).toEqual([4, 3, 3, 3]);
    expect(D.cardsPerTeam(16, 1)).toEqual([6]);
    const g = D.start(opts({ size: 20 }), env());
    expect(g.cards).toHaveLength(20);
    const starter = g.teams[0];
    expect(g.cards.filter((c) => c.owner === starter)).toHaveLength(7);
    expect(g.cards.filter((c) => c.owner === g.teams[1])).toHaveLength(6);
    expect(g.cards.filter((c) => c.owner === "alarm")).toHaveLength(1);
    expect(new Set(g.cards.map((c) => c.word)).size).toBe(20);
    expect(g.phase).toBe("clue");
    expect(D.currentTeam(g)).toBe(starter);
  });

  it("clamps options", () => {
    expect(D.clampOptions({ size: 7, deck: "x", rounds: 99, seconds: 5, alarm: "boom" })).toMatchObject({ size: 20, deck: "pictures", rounds: 5, seconds: 0, alarm: "skip" });
  });

  it("each team has a clue giver; givers prefer a phone of their own", () => {
    const players = { a1: 0, kid: 0, a2: 0, b1: 1, b2: 1 };
    const g = D.start(opts(), env(0, players, { kid: "a1" }));
    expect(g.givers[0]).toBe("a2"); // a1's phone carries kid, kid has no phone
    expect(g.givers[1]).toMatch(/^b/);
  });

  it("only the clue giver gives the clue; no words from the board", () => {
    const g = D.start(opts({ deck: "words" }), env());
    const t = D.currentTeam(g)!;
    const giver = g.givers[t]!;
    expect(why(D.decide(g, { _tag: "Clue", word: "ocean", count: 2 }, as(guesserOf(g)), env()))).toBe("Only the clue giver can do that");
    const board = g.cards[3].word;
    expect(why(D.decide(g, { _tag: "Clue", word: board.toUpperCase(), count: 2 }, as(giver), env()))).toMatch(/on the board/);
    expect(why(D.decide(g, { _tag: "Clue", word: board + "s", count: 2 }, as(giver), env()))).toMatch(/on the board/);
    expect(why(D.decide(g, { _tag: "Clue", word: "two words", count: 2 }, as(giver), env()))).toBe("Just one word!");
    expect(why(D.decide(g, { _tag: "Clue", word: "", count: 2 }, as(giver), env()))).toBe("Type your clue word first");
    expect(why(D.decide(g, { _tag: "Clue", word: "zzz", count: 0 }, as(giver), env()))).toBe("Pick a number");
    const said = D.start(opts({ typed: false }), env());
    expect(ok(D.decide(said, { _tag: "Clue", word: "", count: 2 }, as(said.givers[D.currentTeam(said)!]!), env())).phase).toBe("guess");
  });

  it("a guess takes two taps: point, then open; clue givers can't tap", () => {
    let g = clue(D.start(opts(), env()));
    expect(g.guessesLeft).toBe(3);
    const mine = cardOf(g, D.currentTeam(g)!);
    const giver = g.givers[D.currentTeam(g)!]!;
    expect(why(D.decide(g, { _tag: "Tap", card: mine.id }, as(giver), env()))).toMatch(/Clue givers can't pick/);
    const other = Object.keys(TEAMS).find((p) => TEAMS[p as keyof typeof TEAMS] !== D.currentTeam(g) && !D.isGiver(g, p))!;
    expect(why(D.decide(g, { _tag: "Tap", card: mine.id }, as(other), env()))).toBe("It's not your team's turn");
    g = ok(D.decide(g, { _tag: "Tap", card: mine.id }, tv, env()));
    expect(g.pointed).toBe(mine.id);
    expect(g.cards[mine.id].openedBy).toBeNull();
    g = ok(D.decide(g, { _tag: "Tap", card: mine.id }, as(guesserOf(g)), env()));
    expect(g.cards[mine.id].openedBy).toBe(D.currentTeam(g));
    expect(g.last?.hit).toBe("mine");
    expect(g.guessesLeft).toBe(2);
    expect(g.phase).toBe("guess");
  });

  it("nobody's card or another team's card ends the turn", () => {
    let g = clue(D.start(opts(), env()));
    const [first, second] = g.teams;
    g = openCard(g, cardOf(g, "none").id);
    expect(g.phase).toBe("clue");
    expect(D.currentTeam(g)).toBe(second);
    g = clue(g);
    g = openCard(g, cardOf(g, first).id);
    expect(g.last?.hit).toBe("theirs");
    expect(D.currentTeam(g)).toBe(first);
  });

  it("guesses run out at the number plus one", () => {
    let g = clue(D.start(opts(), env()), "zzz", 1);
    const t = D.currentTeam(g)!;
    g = openCard(g, cardOf(g, t).id);
    expect(g.phase).toBe("guess");
    g = openCard(g, cardOf(g, t).id);
    expect(g.phase).toBe("clue");
    expect(D.currentTeam(g)).not.toBe(t);
  });

  it("the Alarm makes a team miss its next turn (skip rule)", () => {
    const players = { a1: 0, a2: 0, b1: 1, b2: 1, c1: 2, c2: 2 };
    let g = D.start(opts(), env(0, players));
    const [x, y, z] = g.teams;
    g = clue(g, "zzz", 2, players);
    g = openCard(g, cardOf(g, "alarm").id, as(guesserOf(g, players), players), players);
    expect(g.skipping).toEqual([x]);
    expect(D.currentTeam(g)).toBe(y);
    g = clue(g, "zzz", 1, players);
    g = ok(D.decide(g, { _tag: "Stop" }, tv, env(5, players)));
    expect(D.currentTeam(g)).toBe(z);
    g = clue(g, "zzz", 1, players);
    g = ok(D.decide(g, { _tag: "Stop" }, tv, env(5, players)));
    expect(D.currentTeam(g)).toBe(y); // x skipped
    expect(g.skipping).toEqual([]);
  });

  it("the Alarm knocks a team out (out rule); last team standing wins the round", () => {
    let g = clue(D.start(opts({ alarm: "out" }), env()));
    const [x, y] = g.teams;
    g = openCard(g, cardOf(g, "alarm").id);
    expect(g.phase).toBe("roundOver");
    expect(g.end).toEqual({ kind: "alarm", team: x, winner: y });
    expect(g.wins[y]).toBe(1);
  });

  it("finding all your cards wins the round, even when another team opens your last one", () => {
    let g = D.start(opts({ size: 16, rounds: 2 }), env());
    const [x, y] = g.teams;
    // open all but one of y's cards by cheating the state
    const ys = g.cards.filter((c) => c.owner === y);
    g = { ...g, cards: g.cards.map((c) => (ys.slice(1).some((k) => k.id === c.id) ? { ...c, openedBy: y } : c)) };
    g = clue(g);
    expect(D.currentTeam(g)).toBe(x);
    g = openCard(g, ys[0].id);
    expect(g.phase).toBe("roundOver");
    expect(g.end).toEqual({ kind: "found", team: y, by: x });
    expect(g.wins[y]).toBe(1);
    g = ok(D.decide(g, { _tag: "Next" }, tv, env(9)));
    expect(g.round).toBe(2);
    expect(g.phase).toBe("clue");
    expect(g.teams[0]).toBe(y); // the other team starts round 2
    expect(g.cards.every((c) => c.openedBy === null)).toBe(true);
    g = { ...g, phase: "roundOver" };
    g = ok(D.decide(g, { _tag: "Next" }, tv, env(10)));
    expect(g.phase).toBe("gameOver");
    expect(D.winners(g)).toEqual([y]);
    g = ok(D.decide(g, { _tag: "PlayAgain" }, tv, env(11)));
    expect(g.round).toBe(1);
    expect(g.wins.every((w) => w === 0)).toBe(true);
  });

  it("one team on its own plays together; the Alarm ends the round", () => {
    const players = { a: 0, b: 0, c: 0 };
    let g = D.start(opts(), env(0, players));
    expect(g.teams).toEqual([0]);
    expect(g.cards.filter((c) => c.owner === 0)).toHaveLength(8);
    g = clue(g, "zzz", 2, players);
    g = openCard(g, cardOf(g, "none").id, as(guesserOf(g, players), players), players);
    expect(D.currentTeam(g)).toBe(0);
    g = clue(g, "zzz", 2, players);
    g = openCard(g, cardOf(g, "alarm").id, as(guesserOf(g, players), players), players);
    expect(g.end).toEqual({ kind: "alarm", team: 0, winner: null });
  });

  it("the guess clock ends the turn", () => {
    let g = D.start(opts({ seconds: 60 }), env());
    g = clue(g);
    expect(D.nextAlarm(g)).toBe(1 + 60_000);
    const t = D.currentTeam(g);
    g = D.tick(g, env(60_001));
    expect(g.phase).toBe("clue");
    expect(D.currentTeam(g)).not.toBe(t);
  });

  it("a leaving clue giver is replaced", () => {
    const g = D.start(opts(), env());
    const t = D.currentTeam(g)!;
    const giver = g.givers[t]!;
    const after = D.playerLeft(g, giver, env());
    expect(after.givers[t]).not.toBe(giver);
    expect(after.givers[t]).not.toBeNull();
  });

  it("only clue givers' screens see the key, until the round is over", () => {
    const ctx = fakeRoom({ players: TEAMS });
    const g = D.start(opts(), { ...env(), roster: fakeRoster({ players: TEAMS }) });
    const giver = g.givers[g.teams[0]]!;
    const hidden = (v: ReturnType<typeof project>) => v.cards.every((c) => c.owner === null);
    expect(hidden(project(ctx, g, { kind: "host" }))).toBe(true);
    expect(hidden(project(ctx, g, { kind: "player", pid: guesserOf(g) }))).toBe(true);
    const key = project(ctx, g, { kind: "player", pid: giver });
    expect(key.isGiver).toBe(true);
    expect(key.cards.every((c) => c.owner !== null)).toBe(true);
    const opened = openCard(clue(g), cardOf(clue(g), "none").id);
    const tvView = project(ctx, opened, { kind: "host" });
    expect(tvView.cards.filter((c) => c.owner !== null)).toHaveLength(1);
    expect(hidden(project(ctx, { ...g, phase: "roundOver" }, { kind: "host" }))).toBe(false);
  });

  it("refuses clue words hidden in a board word", () => {
    const cards = [{ id: 0, word: "Fire truck", emoji: "🚒", owner: "none" as const, openedBy: null }];
    expect(D.clueProblem("truck", cards)).toMatch(/on the board/);
    expect(D.clueProblem("firetruck", cards)).toMatch(/too close/);
    expect(D.clueProblem("ocean", cards)).toBeNull();
  });
});
