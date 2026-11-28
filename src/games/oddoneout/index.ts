// Odd One Out as a room game: the application layer between the room and the domain.
// It authorizes each act (who may do what), feeds the domain the clock, randomness and who's awake,
// and projects the state into a per-viewer view so a secret only ever reaches its own phone.
import { Schema } from "effect";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { OddOneOutAct, type OddOneOutView } from "./protocol";

const rng: D.Rng = Math.random;
const players = (ctx: RoomCtx) => ctx.state.order.filter((id) => ctx.state.players[id]);
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

function pick<T>(v: unknown, allowed: readonly T[], d: T): T {
  return allowed.includes(v as T) ? (v as T) : d;
}

export function rulesFrom(raw: Record<string, unknown>): D.Rules {
  return {
    mode: pick(raw.mode, ["blank", "close"] as const, "blank"),
    clueSeconds: pick(raw.clueSeconds, [10, 15, 20, 30], 20),
    clueLaps: pick(raw.clueLaps, [0, 1, 2, 3], 0),
    oddCount: pick(raw.oddCount, [0, 1, 2, 3], 0),
    rounds: pick(raw.rounds, [3, 5, 8], 5),
  };
}

function act(ctx: RoomCtx, g: D.OddOneOutGame, actor: Actor, msg: OddOneOutAct): void {
  const ctl = ctx.isController(actor);
  const pid = actor.kind === "player" ? actor.pid : null;
  const only = (ok: boolean) => { if (!ok) throw new D.Refusal("Not allowed"); };
  switch (msg.a) {
    case "seen":
      only(pid !== null);
      return D.markSeen(g, pid!, ctx.now, present(ctx));
    case "beginClues":
      only(ctl);
      return D.beginClues(g, ctx.now, present(ctx));
    case "doneClue":
      only(pid !== null && pid === D.speaker(g));
      return D.nextClue(g, ctx.now, present(ctx));
    case "skipClue":
      only(ctl);
      return D.nextClue(g, ctx.now, present(ctx));
    case "vote":
      only(pid !== null);
      return D.castVote(g, pid!, msg.pid, present(ctx), rng);
    case "countVotes":
      only(ctl);
      return D.countVotes(g, rng);
    case "guess":
      only(pid !== null);
      return D.guessWord(g, pid!, msg.choice);
    case "endGuessing":
      only(ctl);
      return D.endGuessing(g);
    case "nextRound":
      only(ctl);
      return D.nextRound(g, players(ctx), rng);
    case "playAgain":
      only(ctl);
      return D.playAgain(g, players(ctx), rng);
  }
}

/** The projection. Everything secret is gated on `over` (round finished) or on the viewer's own id. */
export function viewFor(g: D.OddOneOutGame, viewer: Viewer): OddOneOutView {
  const pid = viewer.kind === "player" ? viewer.pid : null;
  const r = g.r;
  const over = g.phase === "result" || g.phase === "gameOver";
  const counted = g.phase === "guess" || over;
  const pair = D.pairOf(g);
  const seated = pid !== null && D.isSeated(g, pid);
  const mustGuess = g.phase === "guess" && pid !== null && D.caughtOdd(g).includes(pid) && !(pid in r.guesses);
  return {
    kind: "oddoneout",
    phase: g.phase,
    rules: { mode: g.rules.mode, clueSeconds: g.rules.clueSeconds, rounds: g.rules.rounds },
    round: g.round,
    oddCount: r.odd.length,
    laps: D.lapsFor(r.seated.length, g.rules.clueLaps),
    seated: r.seated,
    seen: r.seen,
    turn: r.turn,
    speaker: D.speaker(g),
    deadline: r.deadline,
    turnMs: g.rules.clueSeconds * 1000,
    voted: Object.keys(r.votes),
    tally: counted ? D.tally(r.votes) : null,
    caught: counted ? r.caught : [],
    guessers: counted ? D.caughtOdd(g) : [],
    scores: g.scores,
    me: {
      seated,
      card: pid !== null && !over ? D.cardFor(g, pid) : null,
      vote: pid !== null ? (r.votes[pid] ?? null) : null,
      choices: mustGuess ? r.choices : [],
    },
    reveal: over
      ? {
          secret: pair.main,
          category: pair.category,
          close: g.rules.mode === "close" ? pair.close : null,
          odd: r.odd,
          votes: r.votes,
          guesses: Object.fromEntries(Object.entries(r.guesses).map(([p, i]) => [p, { word: r.choices[i], right: D.guessedRight(g, p) }])),
          deltas: r.deltas,
          voided: r.voided,
        }
      : null,
  };
}

export const OddOneOut: GameModule<D.OddOneOutGame, OddOneOutAct> = {
  id: "oddoneout",
  title: "Odd One Out",
  emoji: "🕵️",
  blurb: "Everyone shares a secret word except one. Give a clue, then find the odd one out.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: { mode: "blank", clueSeconds: 20, clueLaps: 0, oddCount: 0, rounds: 5 },
  decodeAct: Schema.decodeUnknownOption(OddOneOutAct),
  start: (ctx, opts) => D.newGame(rulesFrom(opts), players(ctx), rng),
  action: (ctx, g, actor, msg) => act(ctx, g, actor, msg),
  tick: (ctx, g) => D.tick(g, ctx.now, present(ctx)),
  nextAlarm: (g) => D.nextAlarm(g),
  onJoin: (_ctx, g, pid) => D.addPlayer(g, pid),
  onLeave: (ctx, g, pid) => D.removePlayer(g, pid, ctx.now, present(ctx), rng),
  view: (_ctx, g, viewer) => viewFor(g, viewer),
};
