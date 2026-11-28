// Thinking Cap plugged into the room: translates between the room's mutable GameModule
// contract and the pure domain model, and projects the per-screen view.
import { Option, Result, Schema } from "effect";
import { ActionError, type Actor as RoomActor, type GameModule, type RoomCtx } from "../../types";
import { deckById, isDeckId } from "./deck";
import * as D from "./domain";
import { ThinkingCapAct, type ThinkingCapView } from "./protocol";

/** The room keeps game state as a mutable box; the domain value lives inside it. */
export interface ThinkingCapState { game: D.ThinkingCap }

const roster = (ctx: RoomCtx): D.Roster => ({
  activeTeams: () => ctx.activeTeams(),
  members: (team) => ctx.playersOnTeam(team).map((p) => p.id),
  teamOf: (pid) => ctx.state.players[pid]?.team ?? null,
  isConnected: (pid) => ctx.connected(pid),
});

const env = (ctx: RoomCtx): D.Env => ({ now: ctx.now, roster: roster(ctx), random: Math.random });

const actor = (ctx: RoomCtx, a: RoomActor): D.Actor => ({
  pid: a.kind === "player" ? a.pid : null,
  controller: ctx.isController(a),
});

const decodeAct = Schema.decodeUnknownOption(ThinkingCapAct);

const toCommand = (m: ThinkingCapAct): D.Command => {
  switch (m.a) {
    case "startTurn": return { _tag: "StartTurn" };
    case "mark": return { _tag: "Mark", cardId: m.card, verdict: m.verdict };
    case "undo": return { _tag: "Undo" };
    case "pause": return { _tag: "Pause" };
    case "endTurn": return { _tag: "EndTurn" };
    case "nextTurn": return { _tag: "NextTurn" };
    case "skipGuesser": return { _tag: "SkipGuesser" };
    case "playAgain": return { _tag: "PlayAgain" };
  }
};

export const project = (ctx: RoomCtx, g: D.ThinkingCap, viewer: RoomActor): ThinkingCapView => {
  const e = env(ctx);
  const who = actor(ctx, viewer);
  const teams = ctx.state.teamCount;
  const deck = deckById(g.opts.deck);
  const onPhone = viewer.kind === "player";
  return {
    kind: "thinkingcap",
    phase: g.phase,
    opts: g.opts,
    deck: { name: deck.name, emoji: deck.emoji },
    totals: g.scores.slice(0, teams),
    turnsTaken: g.turnsTaken.slice(0, teams),
    teamTurn: g.teamTurn,
    guesser: g.guesser,
    isGuesser: who.pid !== null && who.pid === g.guesser,
    canJudge: g.phase === "turn" && (who.controller || (who.pid !== null && (who.pid === g.guesser || e.roster.teamOf(who.pid) === g.teamTurn))),
    startsAt: g.startsAt,
    deadline: g.deadline,
    pausedLeft: g.pausedLeft,
    turnMs: g.opts.turnSeconds * 1000,
    card: onPhone && g.card ? { id: g.card.id, emoji: g.card.emoji, word: g.card.word } : null,
    marks: g.marks.map((m) => ({ emoji: m.card.emoji, word: m.card.word, verdict: m.verdict, at: m.at })),
    lastEnd: g.lastEnd,
    finalTurn: g.phase === "turnEnd" && D.isFinalTurn(g, e),
    winners: g.phase === "gameOver" ? D.winners(g, e.roster.activeTeams()) : [],
  };
};

export const ThinkingCap: GameModule<ThinkingCapState> = {
  id: "thinkingcap",
  title: "Thinking Cap",
  emoji: "🧢",
  blurb: "Phone on your forehead. Your team gives clues. Tip down if you got it, up to pass.",
  minPlayers: 2,
  decodeAct,
  defaultOpts: { turnSeconds: 60, turnsPerTeam: 3, deck: "mix" },

  start(ctx, raw) {
    return { game: D.start(D.clampOptions(raw, isDeckId), env(ctx)) };
  },

  tick(ctx, s) {
    s.game = D.tick(s.game, ctx.now);
  },

  nextAlarm(s) {
    return D.nextAlarm(s.game);
  },

  action(ctx, s, a, msg) {
    const decoded = decodeAct(msg);
    if (Option.isNone(decoded)) throw new ActionError("That doesn't work in this game");
    const result = D.decide(s.game, toCommand(decoded.value), actor(ctx, a), env(ctx));
    if (Result.isFailure(result)) throw new ActionError(result.failure.reason);
    s.game = result.success;
  },

  onLeave(ctx, s, pid) {
    s.game = D.playerLeft(s.game, pid, env(ctx));
  },

  view(ctx, s, viewer) {
    return project(ctx, s.game, viewer);
  },
};
