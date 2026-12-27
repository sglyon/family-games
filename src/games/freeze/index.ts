// Freeze Dance plugged into the room: authorizes each act, feeds the domain the clock, randomness
// and who has a phone, and projects the per-screen view (only the TV learns when the music stops).
import { Schema } from "effect";
import { askerOf, bool, int, oneOf, options, rosterOf, viewerPid } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { FreezeAct, type FreezeView } from "./protocol";

export interface FreezeState { game: D.Freeze }

export const Options = options({
  mode: oneOf(["phones", "judge"], "phones"),
  pace: oneOf(["gentle", "normal", "fast"], "gentle"),
  cut: oneOf(["auto", "one", "few"], "auto"),
  lives: int(1, 3, 1),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

export const envOf = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => ({
  now: ctx.now,
  rng,
  present: (pid) => ctx.connected(pid),
  guest: (pid) => !!ctx.state.players[pid]?.hostedBy,
});

export function act(ctx: RoomCtx, g: D.Freeze, actor: Actor, msg: FreezeAct): D.Freeze {
  const who = askerOf(ctx, actor);
  switch (msg.a) {
    case "freezeTap":
      return D.freeze(g, who.player(), msg.sentAt, envOf(ctx));
    case "freezeMark":
      who.controllerOnly();
      return D.mark(g, msg.pid, envOf(ctx));
    case "freezeNext":
      who.controllerOnly();
      return D.next(g, envOf(ctx));
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, rosterOf(ctx).ids(), envOf(ctx));
  }
}

export function viewFor(ctx: RoomCtx, g: D.Freeze, viewer: Viewer): FreezeView {
  const pid = viewerPid(viewer);
  const env = envOf(ctx);
  const tv = pid === null;
  const s = g.song;
  const judgedNow = g.phase !== "gameOver";
  const dancing = g.seated.filter((id) => (g.before[id] ?? 0) > 0);
  // Phones learn nothing about the stop until it's judged: no clock, no taps, no misses.
  const open = g.phase === "dance";
  return {
    kind: "freeze",
    phase: g.phase,
    rules: g.rules,
    n: s?.n ?? 0,
    song: tv && s ? { n: s.n, track: s.track, tempo: s.tempo, startAt: s.startAt, stopAt: s.stopAt, windowMs: s.windowMs } : null,
    deadline: open ? (tv ? D.endOf(g) : null) : g.deadline,
    turnMs: g.phase === "ready" ? D.READY_MS : g.phase === "result" ? (Object.keys(g.misses).length ? D.RESULT_MS : D.CLEAN_MS) : 0,
    seated: g.seated,
    lives: open && !tv ? g.before : g.lives,
    dancing,
    judged: judgedNow ? D.judged(g, env.guest) : [],
    frozen: tv && s ? Object.keys(s.taps) : [],
    misses: open ? {} : g.misses,
    reactions: open ? [] : D.reactions(g),
    redo: g.redo,
    waitingOnJudge: g.phase === "result" && g.deadline === null,
    standings: D.standings(g),
    winners: g.winners,
    me: {
      seated: pid !== null && g.seated.includes(pid),
      lives: pid !== null ? ((open ? g.before : g.lives)[pid] ?? 0) : 0,
      judged: pid !== null && (g.rules.mode === "judge" || env.guest(pid)),
      frozen: pid !== null && !!s && pid in s.taps,
    },
  };
}

export const Freeze: GameModule<FreezeState, FreezeAct> = {
  id: "freeze",
  title: "Freeze Dance",
  emoji: "🕺",
  blurb: "Dance while the music plays. When it stops, FREEZE! Slowest statue is out.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(FreezeAct),
  start: (ctx, raw) => ({ game: D.start(rulesFrom(raw), rosterOf(ctx).ids(), envOf(ctx)) }),
  action: (ctx, s, actor, msg) => {
    s.game = act(ctx, s.game, actor, msg);
  },
  tick: (ctx, s) => {
    s.game = D.tick(s.game, envOf(ctx));
  },
  nextAlarm: (s) => D.nextAlarm(s.game),
  onLeave: (ctx, s, pid) => {
    s.game = D.playerLeft(s.game, pid, envOf(ctx));
  },
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
