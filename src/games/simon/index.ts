// Simon Says plugged into the room: authorizes each act, feeds the domain the clock, randomness and
// who's awake, and projects the per-screen view (phones don't see an open call: they have to listen).
import { Schema } from "effect";
import { askerOf, bool, int, oneOf, options, rosterOf, viewerPid } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { SimonAct, type SimonView } from "./protocol";

export interface SimonState { game: D.Simon }

export const Options = options({
  lives: int(1, 3, 1),
  pace: oneOf(["gentle", "normal", "fast"], "gentle"),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

export const envOf = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => ({
  now: ctx.now,
  rng,
  present: (pid) => ctx.connected(pid),
});

export function act(ctx: RoomCtx, g: D.Simon, actor: Actor, msg: SimonAct): D.Simon {
  const who = askerOf(ctx, actor);
  switch (msg.a) {
    case "simonTap":
      return D.tap(g, who.player(), msg.color, envOf(ctx));
    case "pause":
      who.controllerOnly();
      return D.togglePause(g, ctx.now);
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, rosterOf(ctx).ids(), envOf(ctx));
  }
}

export function viewFor(ctx: RoomCtx, g: D.Simon, viewer: Viewer): SimonView {
  const pid = viewerPid(viewer);
  const c = g.call;
  const showCall = c !== null && (pid === null || g.phase !== "call");
  const seated = pid !== null && g.seated.includes(pid);
  return {
    kind: "simon",
    phase: g.phase,
    rules: g.rules,
    n: c?.n ?? 0,
    call: showCall ? { n: c.n, color: c.color, simon: c.simon } : null,
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: g.phase === "call" && c ? c.windowMs : g.phase === "ready" ? D.READY_MS : Object.keys(g.misses).length ? D.RESULT_MS : D.CLEAN_MS,
    seated: g.seated,
    lives: g.lives,
    tapped: c && g.phase === "call" ? Object.keys(c.taps) : [],
    misses: g.misses,
    standings: D.standings(g),
    winners: g.winners,
    me: {
      seated,
      lives: pid !== null ? (g.lives[pid] ?? 0) : 0,
      tap: pid !== null && c ? (c.taps[pid]?.color ?? null) : null,
    },
  };
}

export const Simon: GameModule<SimonState, SimonAct> = {
  id: "simon",
  title: "Simon Says",
  emoji: "🙋",
  blurb: "Tap the color only when Simon says. Last one standing wins.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(SimonAct),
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
