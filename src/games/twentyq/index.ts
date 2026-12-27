// Twenty Questions plugged into the room: translates the room's mutable GameModule contract to
// the pure domain, and projects each screen's view. Only here does the secret get filtered.
import { Option, Schema } from "effect";
import { seenIn, askerOf, orRefuse, refuse, rosterOf } from "../../kit";
import type { Actor as RoomActor, GameModule, RoomCtx } from "../../types";
import * as D from "./domain";
import { TwentyQAct, type TwentyQView } from "./protocol";

export interface TwentyQState { game: D.TwentyQ }

const env = (ctx: RoomCtx): D.Env => ({ now: ctx.now, roster: rosterOf(ctx), random: Math.random });

const actor = (ctx: RoomCtx, a: RoomActor): D.Actor => {
  const { pid, controller } = askerOf(ctx, a);
  return { pid, controller };
};

const decodeAct = Schema.decodeUnknownOption(TwentyQAct);

const toCommand = (m: TwentyQAct): D.Command => {
  switch (m.a) {
    case "tqChoose": return { _tag: "Choose", thingId: m.thing };
    case "tqWrite": return { _tag: "Write", word: m.word, cat: m.cat };
    case "swap": return { _tag: "Swap" };
    case "tqAnswer": return { _tag: "Answer", answer: m.answer };
    case "nudge": return { _tag: "Nudge" };
    case "undo": return { _tag: "Undo" };
    case "pause": return { _tag: "Pause" };
    case "giveUp": return { _tag: "GiveUp" };
    case "next": return { _tag: "Next" };
    case "skipAnswerer": return { _tag: "SkipAnswerer" };
    case "playAgain": return { _tag: "PlayAgain" };
  }
};

export const project = (ctx: RoomCtx, g: D.TwentyQ, viewer: RoomActor): TwentyQView => {
  const roster = rosterOf(ctx);
  const teams = ctx.state.teamCount;
  const isAnswerer = viewer.kind === "player" && viewer.pid === g.turn.giver;
  const out = g.phase === "reveal" || g.phase === "gameOver";
  const asking = D.askingTeam(g, roster);
  const thing = (t: { id: string; emoji: string; word: string; cat: string }) => ({ id: t.id, emoji: t.emoji, word: t.word, cat: t.cat });
  return {
    kind: "twentyq",
    phase: g.phase,
    opts: g.opts,
    totals: g.scores.slice(0, teams),
    roundsTaken: g.roundsTaken.slice(0, teams),
    answerTeam: g.turn.teamTurn,
    answerer: g.turn.giver,
    isAnswerer,
    askingTeam: asking,
    teamTurn: asking ?? g.turn.teamTurn,
    asked: g.asked.map((a) => ({ n: a.n, team: a.team, answer: a.answer, at: a.at })),
    cat: g.secret && (g.opts.hint || out || isAnswerer) ? g.secret.cat : null,
    secret: g.secret && (out || isAnswerer) ? thing(g.secret) : null,
    choices: isAnswerer && g.phase === "pick" ? g.choices.map(thing) : [],
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: g.opts.minutes * 60_000,
    nudgeAt: g.nudgeAt,
    outcome: g.outcome,
    finalRound: g.phase === "reveal" && D.isFinalRound(g, roster),
    winners: g.phase === "gameOver" ? D.winners(g, roster.activeTeams()) : [],
  };
};

export const TwentyQ: GameModule<TwentyQState> = {
  id: "twentyq",
  title: "Twenty Questions",
  emoji: "❓",
  blurb: "One player picks a secret. The other team asks yes or no questions. Guess it in 20!",
  minPlayers: 2,
  decodeAct,
  defaultOpts: D.defaultOptions,

  start(ctx, raw) {
    return { game: D.start(D.clampOptions(raw), env(ctx), seenIn(ctx, "twentyq")) };
  },

  dealt: (s) => [...s.game.choices.map((t) => t.id), ...(s.game.secret && !s.game.secret.id.startsWith("own-") ? [s.game.secret.id] : [])],

  tick(ctx, s) {
    s.game = D.tick(s.game, env(ctx));
  },

  waitingOn: (_ctx, s) => (s.game.phase === "pick" && s.game.turn.giver ? [s.game.turn.giver] : []),
  nextAlarm(s) {
    return D.nextAlarm(s.game);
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
