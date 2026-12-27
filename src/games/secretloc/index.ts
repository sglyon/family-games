// Secret Location as a room game: the application layer between the room and the domain.
// It authorizes each act, feeds the domain the clock, randomness and who's awake, and projects the
// state per viewer so the place and the roles only ever reach an agent's own phone.
import { Schema } from "effect";
import { seenIn, askerOf, oneOf, options, refuseUnless, rosterOf, viewerPid } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { PLACES } from "./places";
import { SecretLocAct, type SecretLocView, type SlPlace } from "./protocol";

const rng: D.Rng = Math.random;
const players = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export const Options = options({
  deck: oneOf(["town", "adventure", "all"], "town"),
  minutes: oneOf([4, 6, 8], 6),
  spies: oneOf([0, 1, 2, 3], 0),
  rounds: oneOf([3, 5, 8], 5),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

const placeView = (i: number): SlPlace => ({ id: i, name: PLACES[i].name, emoji: PLACES[i].emoji });

function act(ctx: RoomCtx, g: D.SecretLocGame, actor: Actor, msg: SecretLocAct): void {
  const who = askerOf(ctx, actor);
  const ctl = () => who.controllerOnly();
  const now = ctx.now;
  switch (msg.a) {
    case "slSeen": return D.markSeen(g, who.player(), now, present(ctx), rng);
    case "slBegin": ctl(); return D.beginAsking(g, now, present(ctx), rng);
    case "slAsk": {
      // The asker taps who they asked. The helper may also do it for a sleepy phone.
      const pid = who.pid;
      if (pid !== null && pid === g.r.asker) return D.askWho(g, pid, msg.pid);
      refuseUnless(who.controller, "It's not your turn to ask");
      return D.askWho(g, g.r.asker ?? "", msg.pid);
    }
    case "slNewAsker": ctl(); return D.newAsker(g, present(ctx), rng);
    case "slPause": ctl(); return D.togglePause(g, now);
    case "slAccuse": return D.accuse(g, who.player(), msg.pid, now);
    case "slVerdict": return D.voteOnAccusation(g, who.player(), msg.yes, now, present(ctx));
    case "slCloseVote": ctl(); return D.closeAccusation(g, now);
    case "slGuessPlace": return D.spyGuess(g, who.player(), msg.place);
    case "slTimeUp": ctl(); return D.openLastVote(g);
    case "slLastVote": return D.castLastVote(g, who.player(), msg.pid, present(ctx));
    case "slCountLast": ctl(); return D.countLastVote(g);
    case "slNext": ctl(); return D.nextRound(g, players(ctx), rng);
    case "slAgain": ctl(); return D.playAgain(g, players(ctx), rng);
  }
}

/** The projection. Everything secret is gated on the round being over, or on the viewer's own id. */
export function viewFor(g: D.SecretLocGame, viewer: Viewer): SecretLocView {
  const pid = viewerPid(viewer);
  const r = g.r;
  const over = g.phase === "reveal" || g.phase === "gameOver";
  const seated = pid !== null && D.isSeated(g, pid);
  const card = pid !== null && !over ? D.cardFor(g, pid) : null;
  const a = r.accusation;
  return {
    kind: "secretloc",
    phase: g.phase,
    rules: { minutes: g.rules.minutes, rounds: g.rules.rounds },
    round: g.round,
    places: g.deck.map(placeView),
    spyCount: r.spies.length,
    seated: r.seated,
    seen: r.seen,
    asker: g.phase === "ask" || g.phase === "accuse" ? r.asker : null,
    lastAsker: g.phase === "ask" ? r.lastAsker : null,
    asked: r.asked,
    deadline: r.timer.deadline,
    pausedLeft: r.timer.pausedLeft,
    turnMs: D.roundMs(g),
    accusation: a ? { by: a.by, suspect: a.suspect, voted: Object.keys(a.votes), jurors: D.jurors(g, a).length } : null,
    accusers: r.accusers,
    lastVoted: Object.keys(r.lastVotes),
    scores: g.scores,
    me: {
      seated,
      card: card?.kind === "agent" ? { kind: "agent", place: placeView(card.place), role: card.role } : card,
      verdict: a && pid !== null && pid in a.votes ? a.votes[pid] : null,
      lastVote: pid !== null ? (r.lastVotes[pid] ?? null) : null,
    },
    reveal:
      over && r.outcome
        ? {
            place: placeView(r.place),
            spies: r.spies,
            roles: Object.fromEntries(Object.keys(r.roles).map((p) => [p, D.roleOf(g, p)!])),
            outcome: { ...r.outcome, guess: r.outcome.guess === null ? null : placeView(r.outcome.guess) },
            deltas: r.deltas,
            lastVotes: r.lastVotes,
          }
        : null,
  };
}

export const SecretLoc: GameModule<D.SecretLocGame, SecretLocAct> = {
  id: "secretloc",
  title: "Secret Location",
  emoji: "🗺️",
  blurb: "Everyone knows where we are except the spy. Ask questions, find the spy, or guess the place.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(SecretLocAct),
  start: (ctx, opts) => D.newGame(rulesFrom(opts), players(ctx), rng, seenIn(ctx, "secretloc")),
  dealt: (g) => g.used.map(String),
  action: (ctx, g, actor, msg) => act(ctx, g, actor, msg),
  tick: (ctx, g) => D.tick(g, ctx.now),
  nextAlarm: (g) => D.nextAlarm(g),
  waitingOn: (ctx, g) => D.waitingOn(g, present(ctx)),
  onJoin: (_ctx, g, pid) => D.addPlayer(g, pid),
  onLeave: (ctx, g, pid) => D.removePlayer(g, pid, ctx.now, present(ctx), rng),
  view: (_ctx, g, viewer) => viewFor(g, viewer),
};
