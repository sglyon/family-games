// Agent Grid plugged into the room: translates the room's mutable GameModule contract to the pure
// domain, and projects each screen's view. Only here does the secret key get filtered.
import { Option, Schema } from "effect";
import { seenIn, askerOf, orRefuse, refuse, rosterOf } from "../../kit";
import type { Actor as RoomActor, GameModule, RoomCtx } from "../../types";
import * as D from "./domain";
import { AgentGridAct, type AgentGridView } from "./protocol";

export interface AgentGridState { game: D.AgentGrid }

const env = (ctx: RoomCtx): D.Env => ({ now: ctx.now, roster: rosterOf(ctx), random: Math.random });

const actor = (ctx: RoomCtx, a: RoomActor): D.Actor => {
  const { pid, controller } = askerOf(ctx, a);
  return { pid, controller, team: pid === null ? null : rosterOf(ctx).teamOf(pid) };
};

const decodeAct = Schema.decodeUnknownOption(AgentGridAct);

const toCommand = (m: AgentGridAct): D.Command => {
  switch (m.a) {
    case "agClue": return { _tag: "Clue", word: m.word, count: m.count };
    case "agTap": return { _tag: "Tap", card: m.card };
    case "agStop": return { _tag: "Stop" };
    case "pause": return { _tag: "Pause" };
    case "agSkipGiver": return { _tag: "SkipGiver" };
    case "next": return { _tag: "Next" };
    case "playAgain": return { _tag: "PlayAgain" };
  }
};

export const project = (ctx: RoomCtx, g: D.AgentGrid, viewer: RoomActor): AgentGridView => {
  const teams = ctx.state.teamCount;
  const pid = viewer.kind === "player" ? viewer.pid : null;
  const over = g.phase === "roundOver" || g.phase === "gameOver";
  const isGiver = !over && D.isGiver(g, pid);
  return {
    kind: "agentgrid",
    phase: g.phase,
    opts: g.opts,
    round: g.round,
    cols: D.colsOf(g.cards.length),
    cards: g.cards.map((c) => ({
      id: c.id, word: c.word, emoji: c.emoji, openedBy: c.openedBy,
      owner: c.openedBy !== null || over || isGiver ? c.owner : null,
    })),
    teams: [...g.teams],
    turn: D.currentTeam(g),
    givers: g.teams.map((t) => ({ team: t, pid: g.givers[t] ?? null })),
    isGiver,
    clue: g.clue,
    guessesLeft: g.guessesLeft,
    pointed: g.pointed,
    left: Array.from({ length: teams }, (_, t) => D.leftFor(g.cards, t)),
    skipping: [...g.skipping],
    out: [...g.out],
    last: g.last,
    clues: g.clues,
    end: g.end,
    wins: g.wins.slice(0, teams),
    finalRound: g.phase === "roundOver" && D.isFinalRound(g),
    winners: g.phase === "gameOver" ? D.winners(g) : [],
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: g.opts.seconds * 1000,
  };
};

export const AgentGrid: GameModule<AgentGridState> = {
  id: "agentgrid",
  title: "Agent Grid",
  emoji: "🕵️",
  blurb: "Clue givers know the secret cards. One word, one number. Find your team's cards before the Alarm!",
  minPlayers: 2,
  decodeAct,
  defaultOpts: D.defaultOptions,

  start(ctx, raw) {
    return { game: D.start(D.clampOptions(raw), env(ctx), seenIn(ctx, "agentgrid")) };
  },

  dealt: (s) => s.game.cards.map((c) => c.word),

  tick(ctx, s) {
    s.game = D.tick(s.game, env(ctx));
  },

  nextAlarm(s) {
    return D.nextAlarm(s.game);
  },

  waitingOn(ctx, s) {
    const g = s.game;
    const team = D.currentTeam(g);
    if (team === null) return [];
    const giver = D.giverOf(g, team);
    if (g.phase === "clue") return giver ? [giver] : [];
    return rosterOf(ctx).members(team).filter((p) => p !== giver);
  },

  action(ctx, s, a, msg) {
    const decoded = decodeAct(msg);
    if (Option.isNone(decoded)) refuse("That doesn't work in this game");
    s.game = orRefuse(D.decide(s.game, toCommand(decoded.value), actor(ctx, a), env(ctx)));
  },

  onLeave(ctx, s, pid) {
    s.game = D.playerLeft(s.game, pid, env(ctx));
  },

  view(ctx, s, viewer) {
    return project(ctx, s.game, viewer);
  },
};
