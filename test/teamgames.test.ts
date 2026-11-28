// The Name Game and Charades as room modules, through the kit's fake room: turns, pause, hand-over.
import { describe, expect, it } from "@effect/vitest";
import { Charades } from "../src/games/charades";
import { NameGame } from "../src/games/namegame";
import { Refusal } from "../src/kit";
import { fakeRoom } from "../src/kit/testing";

const room = (now = 0) => fakeRoom({ players: { a1: 0, b1: 1, a2: 0, b2: 1 }, vip: null, now });
const act = (a: string, extra: object = {}) => ({ t: "act", scope: "game", a, ...extra }) as never;
const host = { kind: "host" } as const;
const as = (pid: string) => ({ kind: "player", pid }) as const;

describe("Charades in a room", () => {
  it("runs a turn on a pausable clock and hands over to the other team", () => {
    const s = Charades.start(room(), { ...Charades.defaultOpts, turnSeconds: 30 });
    expect(s.phase).toBe("ready");
    const giver = s.giver!;
    Charades.action(room(0), s, host, act("startTurn"));
    expect(Charades.nextAlarm(s)).toBe(30_000);
    const card = Charades.view(room(0), s, as(giver)).card!;
    Charades.action(room(1000), s, as(giver), act("got", { card: card.id }));
    expect(Charades.view(room(1000), s, host).totals[s.teamTurn]).toBe(1);

    Charades.action(room(10_000), s, host, act("pause"));
    expect([s.deadline, s.pausedLeft, Charades.nextAlarm(s)]).toEqual([null, 20_000, null]);
    Charades.tick(room(999_999), s);
    expect(s.phase).toBe("turn");
    const next = Charades.view(room(10_000), s, as(giver)).card!;
    expect(() => Charades.action(room(10_000), s, as(giver), act("got", { card: next.id }))).toThrow(Refusal);
    Charades.action(room(50_000), s, host, act("pause"));
    expect(s.deadline).toBe(70_000);

    Charades.tick(room(70_000), s);
    expect([s.phase, s.lastEnd]).toEqual(["turnEnd", "time"]);
    const team = s.teamTurn;
    Charades.action(room(70_000), s, as(giver), act("nextTurn"));
    expect(s.phase).toBe("ready");
    expect(s.teamTurn).not.toBe(team);
    expect(s.giver).not.toBe(giver);
  });

  it("only the giver or the helper can start", () => {
    const s = Charades.start(room(), Charades.defaultOpts);
    const other = ["a1", "b1", "a2", "b2"].find((p) => p !== s.giver)!;
    expect(() => Charades.action(room(), s, as(other), act("startTurn"))).toThrow("It's not your turn");
  });
});

describe("The Name Game in a room", () => {
  it("fills the hat, plays a turn, and carries leftover time into the next round", () => {
    const s = NameGame.start(room(), { ...NameGame.defaultOpts, namesPerPlayer: 1, turnSeconds: 60 });
    expect(s.phase).toBe("submit");
    NameGame.action(room(), s, as("a1"), act("submit", { text: "Grandma" }));
    expect(() => NameGame.action(room(), s, as("b1"), act("submit", { text: "grandma!" }))).toThrow("Someone already put that in the hat!");
    NameGame.action(room(), s, as("b1"), act("submit", { text: "Elsa" }));
    NameGame.action(room(), s, host, act("beginPlay"));
    const giver = s.giver!;
    NameGame.action(room(0), s, host, act("startTurn"));
    NameGame.action(room(5_000), s, host, act("pause"));
    expect(NameGame.view(room(5_000), s, host)).toMatchObject({ deadline: null, pausedLeft: 55_000 });
    NameGame.action(room(9_000), s, host, act("pause"));
    for (let t = 10_000; s.phase === "turn"; t += 1000) {
      const card = NameGame.view(room(t), s, as(giver)).card!;
      NameGame.action(room(t), s, as(giver), act("got", { card: card.id }));
    }
    expect([s.phase, s.lastEnd, s.turnMs]).toEqual(["roundEnd", "hatEmpty", 53_000]); // paused 5s..9s, so the clock ends at 64s; emptied at 11s
    expect(s.turnMs).toBe(53_000);
    NameGame.action(room(), s, host, act("nextRound"));
    expect([s.phase, s.round, s.giver]).toEqual(["ready", 1, giver]);
  });
});
