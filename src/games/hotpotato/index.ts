// Hot Potato plugged into the room: authorizes each act, feeds the domain the clock, randomness,
// who's awake and which phone carries whom, and projects the per-screen view (the fuse never
// leaves the server; the tiles go to the TV and the holder's phone).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import { pictureById, sayById, sayLine, tapLine } from "./deck";
import * as D from "./domain";
import { HotPotatoAct, type HotPotatoView, type PotatoRound } from "./protocol";

export interface HotPotatoState { game: D.Potato }

export const Options = options({
  mode: oneOf(["rounds", "out"], "rounds"),
  rounds: oneOf([3, 5, 8], 5),
  fuse: oneOf(["short", "medium", "long"], "medium"),
  tasks: oneOf(["mix", "pictures", "say"], "mix"),
  pass: oneOf(["anyone", "next"], "anyone"),
  hard: bool(false),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

export const envOf = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => {
  const roster = rosterOf(ctx);
  return { now: ctx.now, rng, present: (pid) => ctx.connected(pid), deviceOf: roster.deviceOf };
};

export function act(ctx: RoomCtx, g: D.Potato, actor: Actor, msg: HotPotatoAct): D.Potato {
  const who = askerOf(ctx, actor);
  const env = envOf(ctx);
  switch (msg.a) {
    case "potatoTap":
      return D.tapTile(g, who.player(), msg.i, env);
    case "potatoSaid":
      return D.said(g, who.player(), env);
    case "potatoThrow":
      return D.throwPotato(g, who.player(), msg.to, env);
    case "pause":
      who.controllerOnly();
      return D.togglePause(g, ctx.now);
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, rosterOf(ctx).ids(), env);
  }
}

export const roundView = (r: D.Round): PotatoRound => {
  if (r.kind === "tap") {
    const c = pictureById(r.cat)!;
    return { n: r.n, kind: "tap", emoji: c.emoji, label: c.label, line: tapLine(c.a) };
  }
  const p = sayById(r.cat)!;
  return { n: r.n, kind: "say", emoji: p.emoji, label: p.a, line: sayLine(p.a) };
};

export function viewFor(ctx: RoomCtx, g: D.Potato, viewer: Viewer): HotPotatoView {
  const pid = viewerPid(viewer);
  const env = envOf(ctx);
  const hot = pid !== null && g.phase === "live" && D.handles(g, pid, env);
  const t = g.task;
  const task = (pid === null || hot) && t
    ? t.kind === "tap"
      ? { kind: "tap" as const, tiles: t.tiles.map((x, i) => ({ text: x.text, emoji: x.emoji, wrong: t.wrong.includes(i) })) }
      : { kind: "say" as const, ready: t.ready }
    : null;
  return {
    kind: "hotpotato",
    phase: g.phase,
    rules: g.rules,
    round: g.round ? roundView(g.round) : null,
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: g.phase === "ready" ? D.READY_MS : g.phase === "boom" ? D.POP_MS : 0,
    paused: D.isPaused(g),
    heat: g.heat,
    holder: g.holder,
    from: g.from,
    task,
    armed: g.armed,
    locked: g.lockedUntil !== null && ctx.now < g.lockedUntil,
    throws: g.throws,
    seated: g.seated,
    out: g.out,
    burns: g.burns,
    passes: g.passes,
    popped: g.popped,
    standings: D.standings(g),
    winners: g.winners,
    me: {
      seated: pid !== null && g.seated.includes(pid),
      out: pid !== null && g.out.includes(pid),
      hot,
      targets: hot && g.armed && g.rules.pass === "anyone" ? D.targets(g, env) : [],
    },
  };
}

export const HotPotato: GameModule<HotPotatoState, HotPotatoAct> = {
  id: "hotpotato",
  title: "Hot Potato",
  emoji: "🥔",
  blurb: "Do a tiny task to pass the sizzling potato before it pops.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(HotPotatoAct),
  start: (ctx, raw) => ({ game: D.start(rulesFrom(raw), rosterOf(ctx).ids(), envOf(ctx), seenIn(ctx, "hotpotato")) }),
  dealt: (s) => s.game.used,
  action: (ctx, s, actor, msg) => {
    s.game = act(ctx, s.game, actor, msg);
  },
  tick: (ctx, s) => {
    s.game = D.tick(s.game, envOf(ctx));
  },
  nextAlarm: (s) => D.nextAlarm(s.game),
  waitingOn: (_ctx, s) => (s.game.phase === "live" && s.game.holder ? [s.game.holder] : []),
  onLeave: (ctx, s, pid) => {
    s.game = D.playerLeft(s.game, pid, envOf(ctx));
  },
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
