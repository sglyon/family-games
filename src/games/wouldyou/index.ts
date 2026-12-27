// Would You Rather plugged into the room: authorizes each act, hands the domain the clock,
// randomness and who's awake, and projects the per-viewer view (the only place answers are hidden).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { WouldYouAct, type WouldYouView } from "./protocol";

/** The room keeps game state as a mutable box; the domain value lives inside it. */
export interface WouldYouState { game: D.WouldYou }

export const Options = options({
  rounds: oneOf([5, 8, 12, 20], 8),
  seconds: oneOf([0, 20, 30, 45], 30),
  readAloud: bool(true),
});

const rng = Math.random;
const ids = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export function viewFor(g: D.WouldYou, viewer: Viewer, players: ReadonlyArray<string>): WouldYouView {
  const pid = viewerPid(viewer);
  const dl = D.dilemmaOf(g);
  const mine = pid !== null ? D.answerOf(g, pid) : null;
  return {
    kind: "wouldyou",
    phase: g.phase,
    round: g.round,
    rounds: g.rules.rounds,
    readAloud: g.rules.readAloud,
    a: dl.a,
    b: dl.b,
    deadline: g.phase === "pick" ? g.window.timer.deadline : null,
    turnMs: g.rules.seconds * 1000,
    seated: g.window.seated,
    done: D.inNow(g),
    me: { seated: pid !== null && D.isSeated(g, pid), pick: mine?.pick ?? null, call: mine?.call ?? null },
    result: g.phase === "pick" ? null : g.result,
    standings: D.standings(g, players.filter((p) => p in g.scores)),
  };
}

export const WouldYouRather: GameModule<WouldYouState, WouldYouAct> = {
  id: "wouldyou",
  title: "Would You Rather",
  emoji: "⚖️",
  blurb: "Pick a side, then guess what most people picked. Right guesses score.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(WouldYouAct),
  start: (ctx, raw) => ({ game: D.newGame(Options.parse(raw), ids(ctx), ctx.now, rng, seenIn(ctx, "wouldyou")) }),
  dealt: (s) => [String(s.game.dilemma)],
  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const g = s.game;
    switch (msg.a) {
      case "wyrPick": s.game = D.pick(g, who.player(), msg.side, present(ctx), ctx.now); return;
      case "wyrCall": s.game = D.call(g, who.player(), msg.side, present(ctx), ctx.now); return;
      case "wyrReveal": who.controllerOnly(); s.game = D.reveal(g); return;
      case "wyrSkip": who.controllerOnly(); s.game = D.skip(g, ids(ctx), ctx.now, rng); return;
      case "wyrNext": who.controllerOnly(); s.game = D.next(g, ids(ctx), ctx.now, rng); return;
      case "wyrAgain": who.controllerOnly(); s.game = D.playAgain(g, ids(ctx), ctx.now, rng); return;
    }
  },
  tick: (ctx, s) => { s.game = D.tick(s.game, ctx.now, present(ctx)); },
  waitingOn: (_ctx, s) => (s.game.phase === "pick" ? Collect.waiting(s.game.window) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => { s.game = D.addPlayer(s.game, pid); },
  onLeave: (ctx, s, pid) => { s.game = D.removePlayer(s.game, pid, ctx.now, present(ctx)); },
  view: (ctx, s, viewer) => viewFor(s.game, viewer, ids(ctx)),
};
