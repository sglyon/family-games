// Hot or Cold plugged into the room: authorizes each act, feeds the domain the clock, randomness
// and who's here, and projects the per-screen view (other people's guesses stay hidden until the
// answer is out).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, Scores, viewerPid, Collect } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { HotColdAct, type HotColdView } from "./protocol";

export interface HotColdState { game: D.HotCold }

export const Options = options({
  rounds: oneOf([5, 8, 12], 8),
  seconds: oneOf([0, 20, 30, 45, 60], 45),
  scoring: oneOf(["closest", "under"], "closest"),
  hints: bool(true),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

const present = (ctx: RoomCtx) => (pid: string) => ctx.connected(pid);

export const envOf = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => {
  const roster = rosterOf(ctx);
  const seated = roster.ids();
  return { now: ctx.now, rng, seated, facts: { names: seated.map(roster.name) }, present: present(ctx) };
};

export function act(ctx: RoomCtx, g: D.HotCold, actor: Actor, msg: HotColdAct): D.HotCold {
  const who = askerOf(ctx, actor);
  switch (msg.a) {
    case "hcGuess":
      return D.guess(g, who.player(), msg.n, { now: ctx.now, present: present(ctx) });
    case "reveal":
      who.controllerOnly();
      return D.revealNow(g);
    case "next":
      who.controllerOnly();
      return D.next(g, envOf(ctx));
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, envOf(ctx));
  }
}

export function viewFor(ctx: RoomCtx, g: D.HotCold, viewer: Viewer): HotColdView {
  const pid = viewerPid(viewer);
  const r = g.round;
  const out = r.rows !== null;
  const ids = rosterOf(ctx).ids();
  return {
    kind: "hotcold",
    phase: g.phase,
    rules: g.rules,
    round: r.n,
    question: { id: r.question.id, text: r.question.text, emoji: r.question.emoji },
    top: r.top,
    seated: r.window.seated,
    guessed: Object.keys(r.window.box),
    deadline: r.window.timer.deadline,
    pausedLeft: r.window.timer.pausedLeft,
    turnMs: g.rules.seconds * 1000,
    scores: g.scores,
    standings: Scores.standings(g.scores, ids),
    winners: g.phase === "gameOver" ? D.winners(g, ids) : [],
    me: { seated: pid !== null && r.window.seated.includes(pid), guess: pid !== null ? (r.window.box[pid] ?? null) : null },
    result: out ? { answer: r.question.answer, fact: r.question.fact ?? null, rows: r.rows! } : null,
  };
}

export const HotCold: GameModule<HotColdState, HotColdAct> = {
  id: "hotcold",
  title: "Hot or Cold",
  emoji: "🌡️",
  blurb: "Everyone guesses a number. The closer you get, the hotter you are.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(HotColdAct),
  start: (ctx, raw) => ({ game: D.start(rulesFrom(raw), envOf(ctx), seenIn(ctx, "hotcold")) }),
  dealt: (s) => D.dealt(s.game),
  action: (ctx, s, actor, msg) => {
    s.game = act(ctx, s.game, actor, msg);
  },
  tick: (ctx, s) => {
    s.game = D.tick(s.game, ctx.now, present(ctx));
  },
  waitingOn: (_ctx, s) => (s.game.phase === "guess" ? Collect.waiting(s.game.round.window) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onLeave: (ctx, s, pid) => {
    s.game = D.playerLeft(s.game, pid, ctx.now, present(ctx));
  },
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
