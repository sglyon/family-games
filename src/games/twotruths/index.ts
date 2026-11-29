// Two Truths and a Lie as a room game: the application layer. It authorizes each act, hands the
// domain its Env (clock, randomness, who's here and awake), and projects the state per viewer so
// the lie and the votes only show up once a set is revealed.
import { Schema } from "effect";
import { askerOf, bool, Clock, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { TwoTruthsAct, type TwoTruthsView } from "./protocol";

/** The room keeps game state as a mutable box; the domain value lives inside it. */
export interface TwoTruthsState {
  game: D.TwoTruths;
}

export const Options = options({
  writeSeconds: oneOf([0, 120, 180, 300], 0),
  voteSeconds: oneOf([0, 20, 30, 45], 30),
  readAloud: bool(true),
});

export const env = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => {
  const roster = rosterOf(ctx);
  return { now: ctx.now, rng, ids: roster.ids(), present: roster.connected };
};

export function viewFor(g: D.TwoTruths, viewer: Viewer, ids: ReadonlyArray<string>): TwoTruthsView {
  const pid = viewerPid(viewer);
  const t = g.current;
  const shown = g.phase === "reveal";
  const timer = g.phase === "write" ? g.writing.timer : g.ballots.timer;
  const mine = pid !== null && g.phase === "write" ? (g.writing.box[pid] ?? null) : null;
  return {
    kind: "twotruths",
    phase: g.phase,
    edition: g.edition,
    rules: g.rules,
    deadline: g.phase === "write" || g.phase === "vote" ? Clock.alarmAt(timer) : null,
    turnMs: (g.phase === "write" ? g.rules.writeSeconds : g.rules.voteSeconds) * 1000,
    writers: g.phase === "write" ? g.writing.seated : [],
    written: g.phase === "write" ? Object.keys(g.writing.box) : [],
    told: g.told,
    total: g.total,
    teller: t?.teller ?? null,
    statements: t && (g.phase === "vote" || shown) ? t.statements : null,
    voters: g.phase === "vote" || shown ? g.ballots.seated : [],
    voted: g.phase === "vote" || shown ? Object.keys(g.ballots.box) : [],
    lie: shown && t ? t.lie : null,
    votes: shown ? g.ballots.box : null,
    deltas: shown ? g.deltas : {},
    scores: g.scores,
    standings: D.standings(g, ids),
    me: {
      entry: mine ? { statements: mine.statements, lie: mine.lie } : null,
      vote: pid !== null && g.phase === "vote" ? (g.ballots.box[pid] ?? null) : pid !== null && shown ? (g.ballots.box[pid] ?? null) : null,
      myLie: t && g.phase === "vote" && D.isTeller(g, pid) ? t.lie : null,
    },
  };
}

export const TwoTruths: GameModule<TwoTruthsState, TwoTruthsAct> = {
  id: "twotruths",
  title: "Two Truths and a Lie",
  emoji: "🤥",
  blurb: "Write three things about you. One is made up. Can everyone spot the lie?",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(TwoTruthsAct),
  start: (ctx, raw) => ({ game: D.start(Options.parse(raw), env(ctx)) }),
  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const e = env(ctx);
    const g = s.game;
    switch (msg.a) {
      case "submitSet": s.game = D.submit(g, who.player(), msg.statements, msg.lie, e); return;
      case "takeBackSet": s.game = D.unsubmit(g, who.player()); return;
      case "voteLie": s.game = D.vote(g, who.player(), msg.choice, e); return;
      case "startTelling": who.controllerOnly(); s.game = D.startTelling(g, e); return;
      case "revealNow": who.controllerOnly(); s.game = D.revealNow(g); return;
      case "next": who.controllerOnly(); s.game = D.next(g, e); return;
      case "playAgain": who.controllerOnly(); s.game = D.playAgain(g, e); return;
    }
  },
  tick: (ctx, s) => void (s.game = D.tick(s.game, env(ctx))),
  waitingOn: (_ctx, s) => (s.game.phase === "write" ? Collect.waiting(s.game.writing) : s.game.phase === "vote" ? Collect.waiting(s.game.ballots) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => void (s.game = D.join(s.game, pid)),
  onLeave: (ctx, s, pid) => void (s.game = D.leave(s.game, pid, env(ctx))),
  view: (ctx, s, viewer) => viewFor(s.game, viewer, rosterOf(ctx).ids()),
};
