import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { Trivia, project } from "../../src/games/trivia";
import type { Quiz } from "../../src/games/trivia/domain";
import { decodeClientMsg } from "../../src/protocol";
import { type RoomCtx, type RoomState } from "../../src/types";
import { Refusal } from "../../src/kit";

const ctxFor = (now = 0): RoomCtx => {
  const players: RoomState["players"] = {};
  for (const [id, team] of [["kid", 0], ["mom", 1], ["dad", 0]] as const)
    players[id] = { id, token: id, name: id, avatar: "🐶", team, joinedAt: 0 };
  const state = { code: "ABCD", createdAt: 0, lastActivity: 0, hostToken: "h", players, order: ["kid", "mom", "dad"], vip: "kid", teamCount: 2, gameId: "trivia", game: null, lastGameOpts: {} } as RoomState;
  return { now, state, isController: (a) => a.kind === "host", playersOnTeam: () => [], activeTeams: () => [0, 1], connected: () => true };
};
const act = (a: string, extra: object = {}) => ({ t: "act", scope: "game", a, ...extra }) as never;

describe("Buzzer Trivia in a room", () => {
  it("decodes its actions at the socket boundary", () => {
    expect(Option.isSome(decodeClientMsg(JSON.stringify({ t: "act", scope: "game", a: "lockIn", choice: 2 })))).toBe(true);
    expect(Option.isSome(decodeClientMsg(JSON.stringify({ t: "act", scope: "game", a: "pickLevel", tier: "toddler" })))).toBe(false);
  });

  it("shows phones only their own card, and no answers until the reveal", () => {
    const ctx = ctxFor();
    const s: Quiz = Trivia.start(ctx, Trivia.defaultOpts);
    Trivia.action(ctx, s, { kind: "player", pid: "kid" }, act("pickLevel", { tier: "little" }));
    Trivia.action(ctx, s, { kind: "player", pid: "mom" }, act("pickLevel", { tier: "grown" }));
    Trivia.action(ctx, s, { kind: "player", pid: "dad" }, act("pickLevel", { tier: "grown" }));
    expect(() => Trivia.action(ctx, s, { kind: "player", pid: "kid" }, act("beginQuiz"))).toThrow(Refusal);
    Trivia.action(ctx, s, { kind: "host" }, act("beginQuiz"));

    const tv = project(ctx, s, { kind: "host" });
    expect(tv.slot?.cards.map((c) => c.tiers)).toEqual([["little"], ["grown"]]);
    expect(tv.slot?.cards.every((c) => c.correct === null)).toBe(true);
    const kid = project(ctx, s, { kind: "player", pid: "kid" });
    expect(kid.slot?.cards).toHaveLength(1);
    expect(kid.slot?.cards[0].tiers).toEqual(["little"]);

    Trivia.action(ctx, s, { kind: "player", pid: "mom" }, act("lockIn", { choice: 0 }));
    expect(project(ctx, s, { kind: "host" }).answered).toEqual(["mom"]);
    expect(project(ctx, s, { kind: "player", pid: "dad" }).myAnswer).toBeNull();
    expect(project(ctx, s, { kind: "host" }).outcomes).toEqual({});

    Trivia.action(ctx, s, { kind: "host" }, act("closeQuestion"));
    const after = project(ctx, s, { kind: "host" });
    expect(after.phase).toBe("reveal");
    expect(after.slot?.cards.every((c) => c.correct !== null)).toBe(true);
    expect(Object.keys(after.outcomes).sort()).toEqual(["dad", "kid", "mom"]);
    expect(after.teamTotals).toHaveLength(2);
  });
});
