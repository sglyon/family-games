// Fictionary as a room game: authorizes each act, hands the domain its Env, and projects the
// per-viewer view. This projection is the only place secrets are filtered.
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Scores, Collect } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { FictionaryAct, type FictionaryView } from "./protocol";

export interface FictionaryState { game: D.Fictionary }

export const Options = options({
  pack: oneOf(["kids", "mix", "grown"], "kids"),
  rounds: oneOf([3, 5, 8], 5),
  writeSeconds: oneOf([60, 90, 120, 0], 90),
  maxFakes: oneOf([6, 8, 10], 8),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

const env = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => ({ now: ctx.now, rng, roster: rosterOf(ctx) });

export function decide(ctx: RoomCtx, g: D.Fictionary, actor: Actor, msg: FictionaryAct): D.Fictionary {
  const who = askerOf(ctx, actor);
  const e = env(ctx);
  switch (msg.a) {
    case "writeFake": return D.submitFake(g, who.player(), msg.text, e);
    case "takeBack": return D.takeBack(g, who.player());
    case "pickMeaning": return D.castVote(g, who.player(), msg.id, e);
    case "closeWrite": who.controllerOnly(); return D.openVote(g, e);
    case "closeVote": who.controllerOnly(); return D.reveal(g);
    case "next": who.controllerOnly(); return D.next(g, e);
    case "playAgain": who.controllerOnly(); return D.playAgain(g, e);
  }
}

export function viewFor(ctx: RoomCtx, g: D.Fictionary, viewer: Viewer): FictionaryView {
  const pid = viewerPid(viewer);
  const r = g.r;
  const over = g.phase === "reveal" || g.phase === "gameOver";
  const t = D.timerOf(g);
  const voters = D.votersOf(g);
  const real = D.realEntry(g);
  const ids = rosterOf(ctx).ids();
  return {
    kind: "fictionary",
    phase: g.phase,
    round: g.round,
    rounds: g.rules.rounds,
    readAloud: g.rules.readAloud,
    word: { word: r.word.word, kind: r.word.kind },
    deadline: t.deadline,
    pausedLeft: t.pausedLeft,
    turnMs: g.phase === "write" ? g.rules.writeSeconds * 1000 : 60_000,
    writers: r.writers,
    wrote: Object.keys(r.write.box),
    ballot: r.ballot.map((e) => ({ id: e.id, text: e.text })),
    voters: r.vote.seated,
    voted: Object.keys(r.vote.box),
    standings: Scores.standings(g.scores, ids.filter((p) => p in g.scores)),
    me: {
      writer: pid !== null && D.isWriter(g, pid),
      fake: pid !== null ? (r.write.box[pid] ?? null) : null,
      boxFakes: pid !== null && g.phase === "write" && D.isWriter(g, pid) ? [...r.word.fakes] : [],
      mine: pid !== null ? D.mine(g, pid) : [],
      vote: pid !== null ? (r.vote.box[pid] ?? null) : null,
      canVote: pid !== null && g.phase === "vote" && r.vote.seated.includes(pid),
    },
    reveal:
      over && real
        ? {
            real: real.id,
            meaning: r.word.real,
            pic: r.word.pic,
            lines: r.ballot.map((e) => ({ id: e.id, text: e.text, source: e.source, authors: [...e.authors], voters: voters[e.id] ?? [] })),
            knew: r.knew,
            deltas: r.deltas,
          }
        : null,
    winners: D.winners(g, ids),
  };
}

export const Fictionary: GameModule<FictionaryState, FictionaryAct> = {
  id: "fictionary",
  title: "Fictionary",
  emoji: "📖",
  blurb: "A real word nobody knows. Everyone makes up what it means, then finds the real one.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(FictionaryAct),
  start: (ctx, opts) => ({ game: D.newGame(rulesFrom(opts), env(ctx), seenIn(ctx, "fictionary")) }),
  dealt: (s) => s.game.used,
  action: (ctx, s, actor, msg) => void (s.game = decide(ctx, s.game, actor, msg)),
  tick: (ctx, s) => void (s.game = D.settle(s.game, env(ctx))),
  waitingOn: (_ctx, s) => (s.game.phase === "write" ? Collect.waiting(s.game.r.write) : s.game.phase === "vote" ? Collect.waiting(s.game.r.vote) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => void (s.game = D.playerJoined(s.game, pid)),
  onLeave: (ctx, s, pid) => void (s.game = D.playerLeft(s.game, pid, env(ctx))),
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
