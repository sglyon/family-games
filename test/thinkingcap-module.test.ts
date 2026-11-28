import { describe, expect, it } from "@effect/vitest";
import { ThinkingCap } from "../src/games/thinkingcap";
import { decodeClientMsg } from "../src/protocol";
import { Option } from "effect";
import { type Player, type RoomCtx, type RoomState } from "../src/types";
import { Refusal } from "../src/kit";

const player = (id: string, team: number): Player => ({ id, token: id, name: id, avatar: "🦊", team, joinedAt: 0 });

const ctxAt = (now: number): RoomCtx => {
  const players = { a: player("a", 0), b: player("b", 1), c: player("c", 0) };
  const state = { code: "TEST", teamCount: 2, players, order: ["a", "b", "c"], vip: "a" } as unknown as RoomState;
  return {
    now, state,
    isController: (x) => x.kind === "host" || (x.kind === "player" && x.pid === "a"),
    playersOnTeam: (t) => state.order.map((id) => players[id as keyof typeof players]).filter((p) => p.team === t),
    activeTeams: () => [0, 1],
    connected: () => true,
  };
};

const wire = (a: string, extra: object = {}) => {
  const m = decodeClientMsg(JSON.stringify({ t: "act", scope: "game", a, ...extra }));
  if (Option.isNone(m) || m.value.scope !== "game") throw new Error("did not decode: " + a);
  return m.value;
};

describe("Thinking Cap in the room", () => {
  it("plays a card end to end through the wire protocol, and never shows the card on the TV", () => {
    const s = ThinkingCap.start(ctxAt(0), ThinkingCap.defaultOpts);
    ThinkingCap.action(ctxAt(0), s, { kind: "host" }, wire("startTurn"));
    const tv = ThinkingCap.view(ctxAt(0), s, { kind: "host" }) as any;
    const phone = ThinkingCap.view(ctxAt(0), s, { kind: "player", pid: "b" }) as any;
    expect(tv.kind).toBe("thinkingcap");
    expect(tv.card).toBeNull();
    expect(phone.card).not.toBeNull();
    ThinkingCap.action(ctxAt(5000), s, { kind: "host" }, wire("mark", { card: phone.card.id, verdict: "got" }));
    const after = ThinkingCap.view(ctxAt(5000), s, { kind: "host" }) as any;
    expect(after.marks).toHaveLength(1);
    expect(after.totals[after.teamTurn]).toBe(1);
  });

  it("turns domain refusals into messages for the player", () => {
    const s = ThinkingCap.start(ctxAt(0), ThinkingCap.defaultOpts);
    expect(() => ThinkingCap.action(ctxAt(0), s, { kind: "host" }, wire("nextTurn"))).toThrow(Refusal);
  });

  it("refuses another game's actions", () => {
    const s = ThinkingCap.start(ctxAt(0), ThinkingCap.defaultOpts);
    expect(() => ThinkingCap.action(ctxAt(0), s, { kind: "host" }, wire("fillRandom"))).toThrow("That doesn't work in this game");
  });
});
