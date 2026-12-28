// Mind Dial plugged into the room: translates the room's mutable GameModule contract to the pure
// domain, and projects each screen's view. Only here does the secret spot get filtered.
import { Option, Schema } from "effect";
import { seenIn, askerOf, orRefuse, refuse, rosterOf } from "../../kit";
import type { Actor as RoomActor, GameModule, RoomCtx } from "../../types";
import * as D from "./domain";
import { MindDialAct, type MindDialView } from "./protocol";

export interface MindDialState { game: D.MindDial }

const env = (ctx: RoomCtx): D.Env => ({ now: ctx.now, roster: rosterOf(ctx), random: Math.random });

const actor = (ctx: RoomCtx, a: RoomActor): D.Actor => {
  const { pid, controller } = askerOf(ctx, a);
  return { pid, controller };
};

const decodeAct = Schema.decodeUnknownOption(MindDialAct);

const toCommand = (m: MindDialAct): D.Command => {
  switch (m.a) {
    case "mdSaid": return { _tag: "Said", text: m.text };
    case "mdSwap": return { _tag: "Swap" };
    case "mdTurn": return { _tag: "Turn", pos: m.pos };
    case "mdLock": return { _tag: "Lock" };
    case "mdBet": return { _tag: "Bet", side: m.side };
    case "mdReveal": return { _tag: "Reveal" };
    case "pause": return { _tag: "Pause" };
    case "next": return { _tag: "Next" };
    case "mdSkip": return { _tag: "Skip" };
    case "playAgain": return { _tag: "PlayAgain" };
  }
};

export const project = (ctx: RoomCtx, g: D.MindDial, viewer: RoomActor): MindDialView => {
  const roster = rosterOf(ctx);
  const pid = viewer.kind === "player" ? viewer.pid : null;
  const isGiver = pid !== null && pid === g.turn.giver;
  const out = g.phase === "reveal" || g.phase === "gameOver";
  const bettors = D.bettors(g, roster);
  const c = g.card;
  return {
    kind: "minddial",
    phase: g.phase,
    opts: g.opts,
    totals: g.scores.slice(0, ctx.state.teamCount),
    turnsTaken: g.turnsTaken.slice(0, ctx.state.teamCount),
    turnNo: g.turnNo,
    team: g.turn.teamTurn,
    giver: g.turn.giver,
    isGiver,
    canDial: pid !== null && g.phase === "dial" && g.dialers.includes(pid),
    dialers: [...g.dialers],
    canBet: pid !== null && g.phase === "bet" && bettors.includes(pid),
    myBet: pid !== null ? (g.bets[pid] ?? null) : null,
    bettingTeams: D.bettingTeams(g, roster),
    betsIn: bettors.filter((p) => g.bets[p] !== undefined).length,
    betsNeeded: bettors.filter((p) => roster.connected(p)).length,
    card: { left: c.left, leftEmoji: c.leftEmoji, right: c.right, rightEmoji: c.rightEmoji },
    target: isGiver || out ? g.target : null,
    dial: g.dial,
    dialBy: g.dialBy,
    clue: g.clue,
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: (g.phase === "bet" ? D.BET_SECONDS : g.opts.seconds) * 1000,
    outcome: g.outcome && out ? { ...g.outcome, bets: g.outcome.bets.map((b) => ({ ...b })) } : null,
    finalTurn: g.phase === "reveal" && D.isFinalTurn(g, roster),
    winners: g.phase === "gameOver" ? D.winners(g, roster.activeTeams()) : [],
  };
};

export const MindDial: GameModule<MindDialState> = {
  id: "minddial",
  title: "Mind Dial",
  emoji: "🎛️",
  blurb: "Give a clue, then your team turns the dial to find the secret spot. The closer, the more points!",
  minPlayers: 2,
  decodeAct,
  defaultOpts: D.defaultOptions,

  start(ctx, raw) {
    return { game: D.start(D.clampOptions(raw), env(ctx), seenIn(ctx, "minddial")) };
  },

  dealt: (s) => [s.game.card.id],

  tick(ctx, s) {
    s.game = D.tick(s.game, env(ctx));
  },

  nextAlarm(s) {
    return D.nextAlarm(s.game);
  },

  waitingOn(ctx, s) {
    return D.waitingOn(s.game, rosterOf(ctx));
  },

  action(ctx, s, a, msg) {
    const decoded = decodeAct(msg);
    if (Option.isNone(decoded)) refuse("That doesn't work in this game");
    s.game = orRefuse(D.decide(s.game, toCommand(decoded.value), actor(ctx, a), env(ctx)));
  },

  onJoin(ctx, s) {
    s.game = D.playerJoined(s.game, env(ctx));
  },

  onLeave(ctx, s, pid) {
    s.game = D.playerLeft(s.game, pid, env(ctx));
  },

  view(ctx, s, viewer) {
    return project(ctx, s.game, viewer);
  },
};
