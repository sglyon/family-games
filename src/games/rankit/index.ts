// Rank It plugged into the room: authorizes each act, hands the domain the clock, randomness and
// who's awake, and projects the per-viewer view (the only place orders are hidden).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { RankItAct, type RankItView } from "./protocol";

/** The room keeps game state as a mutable box; the domain value lives inside it. */
export interface RankItState { game: D.RankIt }

export const Options = options({
  mode: oneOf(["guess", "crowd"], "guess"),
  items: oneOf([4, 5], 4),
  rounds: oneOf([0, 5, 8, 12], 0),
  seconds: oneOf([0, 30, 45, 60], 45),
  readAloud: bool(true),
});

const rng = Math.random;
const ids = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export function viewFor(g: D.RankIt, viewer: Viewer, players: ReadonlyArray<string>): RankItView {
  const pid = viewerPid(viewer);
  const t = D.topicOf(g);
  const r = g.phase === "rank" ? null : g.result;
  return {
    kind: "rankit",
    mode: g.rules.mode,
    phase: g.phase,
    round: g.round,
    rounds: g.totalRounds,
    readAloud: g.rules.readAloud,
    topic: { emoji: t.emoji, title: t.title, hi: t.hi, lo: t.lo },
    items: g.items.map((i) => ({ text: i.text, emoji: i.emoji })),
    ranker: g.ranker,
    deadline: g.phase === "rank" ? g.window.timer.deadline : null,
    turnMs: g.rules.seconds * 1000,
    seated: g.window.seated,
    done: D.lockedNow(g),
    me: { seated: pid !== null && D.isSeated(g, pid), draft: pid !== null ? D.draftOf(g, pid) : [], locked: pid !== null && D.isLocked(g, pid) },
    result: r && {
      ...r,
      rows: pid === null || pid === g.ranker ? r.rows : pid in r.rows ? { [pid]: r.rows[pid] } : {},
    },
    standings: D.standings(g, players.filter((p) => p in g.scores)),
  };
}

export const RankIt: GameModule<RankItState, RankItAct> = {
  id: "rankit",
  title: "Rank It",
  emoji: "🪜",
  blurb: "One player secretly ranks a few things, best to worst. Everyone else guesses their order.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(RankItAct),
  start: (ctx, raw) => ({ game: D.newGame(Options.parse(raw), ids(ctx), ctx.now, rng, seenIn(ctx, "rankit")) }),
  dealt: (s) => [String(s.game.topic)],
  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const g = s.game;
    switch (msg.a) {
      case "rkTap": s.game = D.tap(g, who.player(), msg.item, present(ctx), ctx.now, msg.put); return;
      case "rkClear": s.game = D.clear(g, who.player(), present(ctx), ctx.now); return;
      case "rkLock": s.game = D.lock(g, who.player(), present(ctx), ctx.now); return;
      case "rkShow": who.controllerOnly(); s.game = D.reveal(g); return;
      case "rkSwap":
        // the ranker may ask for another topic too, before anyone has locked in
        if (!(who.is(g.ranker) && D.lockedNow(g).length === 0)) who.controllerOnly();
        s.game = D.swapTopic(g, ids(ctx), ctx.now, rng);
        return;
      case "rkPass": who.controllerOnly(); s.game = D.passRanker(g, ids(ctx), ctx.now, rng); return;
      case "rkNext": who.controllerOnly(); s.game = D.next(g, ids(ctx), ctx.now, rng); return;
      case "rkAgain": who.controllerOnly(); s.game = D.playAgain(g, ids(ctx), ctx.now, rng); return;
    }
  },
  tick: (ctx, s) => { s.game = D.tick(s.game, ctx.now, present(ctx)); },
  waitingOn: (_ctx, s) => (s.game.phase === "rank" ? Collect.waiting(s.game.window) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => { s.game = D.addPlayer(s.game, pid); },
  onLeave: (ctx, s, pid) => { s.game = D.removePlayer(s.game, pid, ids(ctx), ctx.now, present(ctx), rng); },
  view: (ctx, s, viewer) => viewFor(s.game, viewer, ids(ctx)),
};
