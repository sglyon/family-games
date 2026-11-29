import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import * as D from "../src/games/twentyq/domain";
import { project } from "../src/games/twentyq";
import { fakeRoom, fakeRoster } from "../src/kit/testing";

const TEAMS = { a1: 0, a2: 0, b1: 1, b2: 1, c1: 2 };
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

const begin = (o: Partial<D.Options> = {}, players = TEAMS) => {
  const g = D.start(opts(o), env(0, players));
  const answerer = as(g.turn.giver!);
  return { g: ok(D.decide(g, { _tag: "Choose", thingId: g.choices[0].id }, answerer, env(0, players))), answerer };
};
const answer = (g: D.TwentyQ, who: D.Actor, a: D.Answer, now = 1, players = TEAMS) => ok(D.decide(g, { _tag: "Answer", answer: a }, who, env(now, players)));

describe("Twenty Questions", () => {
  it("starts with an answerer picking from three things", () => {
    const g = D.start(opts(), env());
    expect(g.phase).toBe("pick");
    expect(g.turn.giver).not.toBeNull();
    expect(TEAMS[g.turn.giver as keyof typeof TEAMS]).toBe(g.turn.teamTurn);
    expect(g.choices).toHaveLength(3);
  });

  it("clamps options", () => {
    expect(D.clampOptions({ questions: 7, minutes: 99, rounds: 9, deck: "nope" })).toMatchObject({ questions: 20, minutes: 0, rounds: 5, deck: "mix" });
  });

  it("only the answerer picks; swapping deals new cards", () => {
    const g = D.start(opts(), env());
    const other = Object.keys(TEAMS).find((p) => p !== g.turn.giver)!;
    expect(why(D.decide(g, { _tag: "Choose", thingId: g.choices[0].id }, as(other), env()))).toBe("Only the answerer picks");
    const s = ok(D.decide(g, { _tag: "Swap" }, as(g.turn.giver!), env()));
    expect(s.choices.map((c) => c.id)).not.toEqual(g.choices.map((c) => c.id));
  });

  it("other teams take turns asking; the answerer's team never asks", () => {
    let { g, answerer } = begin();
    const askers: number[] = [];
    for (let i = 0; i < 6; i++) {
      askers.push(D.askingTeam(g, env().roster)!);
      g = answer(g, answerer, i % 2 ? "no" : "yes");
    }
    expect(askers).not.toContain(g.turn.teamTurn);
    expect(new Set(askers).size).toBe(2);
    expect(askers[0]).not.toBe(askers[1]);
    expect(g.asked.map((a) => a.answer)).toEqual(["yes", "no", "yes", "no", "yes", "no"]);
  });

  it("a right guess scores for the asking team, with a bonus inside the first half", () => {
    const { g, answerer } = begin();
    const team = D.askingTeam(g, env().roster)!;
    const r = answer(g, answerer, "right");
    expect(r.phase).toBe("reveal");
    expect(r.outcome).toEqual({ kind: "guessed", team, n: 1, points: 2 });
    expect(r.scores[team]).toBe(2);
    expect(D.guessPoints(11, 20)).toBe(1);
  });

  it("running out of questions scores for the answerer's team", () => {
    let { g, answerer } = begin({ questions: 10 });
    for (let i = 0; i < 10; i++) g = answer(g, answerer, "no");
    expect(g.phase).toBe("reveal");
    expect(g.outcome).toEqual({ kind: "stumped", why: "questions", points: 1 });
    expect(g.scores[g.turn.teamTurn]).toBe(1);
  });

  it("undo takes back the last answer and gives that team the question again", () => {
    const { g, answerer } = begin();
    const first = D.askingTeam(g, env().roster);
    const u = ok(D.decide(answer(g, answerer, "yes"), { _tag: "Undo" }, answerer, env(2)));
    expect(u.asked).toHaveLength(0);
    expect(D.askingTeam(u, env().roster)).toBe(first);
  });

  it("a nudge doesn't use up a question", () => {
    const { g, answerer } = begin();
    const n = ok(D.decide(g, { _tag: "Nudge" }, answerer, env(5)));
    expect(n.asked).toHaveLength(0);
    expect(n.nudgeAt).toBe(5);
    expect(D.askingTeam(n, env().roster)).toBe(D.askingTeam(g, env().roster));
  });

  it("only the answerer answers", () => {
    const { g } = begin();
    expect(why(D.decide(g, { _tag: "Answer", answer: "yes" }, helper, env()))).toBe("Only the answerer can answer");
  });

  it("the clock runs out into a stump, and pauses", () => {
    const { g } = begin({ minutes: 3 });
    expect(D.nextAlarm(g)).toBe(180_000);
    const p = ok(D.decide(g, { _tag: "Pause" }, helper, env(60_000)));
    expect(D.nextAlarm(p)).toBeNull();
    expect(D.tick(p, env(500_000)).phase).toBe("ask");
    const r = ok(D.decide(p, { _tag: "Pause" }, helper, env(100_000)));
    expect(D.tick(r, env(220_000)).outcome).toMatchObject({ kind: "stumped", why: "time" });
  });

  it("with one team, everyone else asks and a stump scores nothing", () => {
    const one = { a1: 0, a2: 0, a3: 0 };
    let { g, answerer } = begin({ questions: 10 }, one);
    expect(D.askingTeam(g, env(0, one).roster)).toBe(0);
    for (let i = 0; i < 10; i++) g = answer(g, answerer, "no", 1, one);
    expect(g.outcome).toMatchObject({ kind: "stumped", points: 0 });
  });

  it("rotates the answering team each round and ends after every team has answered", () => {
    let { g, answerer } = begin({ rounds: 1 });
    const seen = new Set<number>();
    for (let round = 0; round < 3; round++) {
      seen.add(g.turn.teamTurn);
      g = answer(g, answerer, "right");
      g = ok(D.decide(g, { _tag: "Next" }, helper, env()));
      if (round < 2) {
        expect(g.phase).toBe("pick");
        answerer = as(g.turn.giver!);
        g = ok(D.decide(g, { _tag: "Choose", thingId: g.choices[0].id }, answerer, env()));
      }
    }
    expect(seen.size).toBe(3);
    expect(g.phase).toBe("gameOver");
    const again = ok(D.decide(g, { _tag: "PlayAgain" }, helper, env()));
    expect(again.phase).toBe("pick");
    expect(again.scores.every((s) => s === 0)).toBe(true);
  });

  it("writing your own secret needs a word and a category", () => {
    const g = D.start(opts(), env());
    const me = as(g.turn.giver!);
    expect(why(D.decide(g, { _tag: "Write", word: "  ", cat: "animal" }, me, env()))).toBe("Write something first");
    expect(why(D.decide(g, { _tag: "Write", word: "Grandma's car", cat: "spaceship" }, me, env()))).toContain("animal");
    const w = ok(D.decide(g, { _tag: "Write", word: "Grandma's car", cat: "thing" }, me, env()));
    expect(w.secret).toMatchObject({ word: "Grandma's car", cat: "thing" });
    expect(why(D.decide(D.start(opts({ ownThings: false }), env()), { _tag: "Write", word: "x", cat: "thing" }, me, env()))).toBe("Pick one of the cards");
  });

  it("the answerer leaving mid-round ends it with no points and picks a new answerer", () => {
    const { g, answerer } = begin();
    const players = Object.fromEntries(Object.entries(TEAMS).filter(([p]) => p !== answerer.pid));
    const l = D.playerLeft(g, answerer.pid!, env(0, players));
    expect(l.outcome).toEqual({ kind: "left" });
    expect(l.turn.giver).not.toBe(answerer.pid);
  });

  it("only the answerer's phone sees the secret until the reveal", () => {
    const ctx = fakeRoom({ players: TEAMS });
    const { g, answerer } = begin();
    const others = Object.keys(TEAMS).filter((p) => p !== answerer.pid);
    expect(project(ctx, g, { kind: "player", pid: answerer.pid! }).secret).not.toBeNull();
    expect(project(ctx, g, { kind: "host" }).secret).toBeNull();
    for (const p of others) {
      const v = project(ctx, g, { kind: "player", pid: p });
      expect(v.secret).toBeNull();
      expect(v.choices).toHaveLength(0);
      expect(v.cat).toBe(g.secret!.cat); // the hint is on by default
    }
    const hidden = { ...g, opts: { ...g.opts, hint: false } };
    expect(project(ctx, hidden, { kind: "host" }).cat).toBeNull();
    const r = answer(g, answerer, "right");
    expect(project(ctx, r, { kind: "host" }).secret?.id).toBe(g.secret!.id);
  });
});
