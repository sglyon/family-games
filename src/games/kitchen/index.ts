// The Royal Kitchen as a room game: the application layer between the room and the domain.
// It authorizes each act, feeds the domain the clock, randomness and who's awake, and projects
// the state per viewer. The projection is the secrecy boundary: a seat's card, its hand and its
// notes reach only that seat; the goblins' names reach only the goblins (and a small kitchen's King).
import { Schema } from "effect";
import { askerOf, bool, options, refuse, rosterOf, viewerPid } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { KitchenAct, type KitchenView } from "./protocol";

const rng: D.Rng = Math.random;
const players = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export const Options = options({ powers: bool(true) });

export interface KitchenState {
  g: D.KitchenGame;
}

function act(ctx: RoomCtx, s: KitchenState, actor: Actor, msg: KitchenAct): void {
  const who = askerOf(ctx, actor);
  const g = s.g;
  const now = ctx.now;
  switch (msg.a) {
    case "rkSeen": return D.markSeen(g, who.player(), present(ctx));
    case "rkNominate": return D.nominate(g, who.player(), msg.pid);
    case "rkVote": return D.vote(g, who.player(), msg.yes, now, present(ctx));
    case "rkChefToss": return D.chefDiscard(g, who.player(), msg.card);
    case "rkSousToss": return D.sousDiscard(g, who.player(), msg.card, now, rng);
    case "rkPower": return D.usePower(g, who.player(), msg.pid, now);
    case "rkPowerDone": return D.powerDone(g, who.pid);
    case "rkNext": who.controllerOnly(); return D.advance(g, now, rng);
    case "rkAgain": who.controllerOnly(); s.g = D.playAgain(g, players(ctx), now, rng); return;
    default: refuse("That's not part of this game");
  }
}

/** What `viewer` may see. Secrets are gated on the viewer's own seat, or on the game being over. */
export function viewFor(g: D.KitchenGame, viewer: Viewer): KitchenView {
  const pid = viewerPid(viewer);
  const over = g.phase === "over";
  const seated = pid !== null && g.seated.includes(pid);
  const role = seated ? g.roles[pid] : null;
  const holding = pid !== null && ((g.phase === "chefDraw" && pid === g.head) || (g.phase === "sousPick" && pid === g.sous));
  const choices =
    pid === null ? []
    : g.phase === "nominate" && pid === g.head ? D.sousChoices(g)
    : g.phase === "power" && pid === g.head ? D.powerChoices(g)
    : [];
  return {
    kind: "kitchen",
    phase: g.phase,
    round: g.round,
    powersOn: g.rules.powers,
    seated: g.seated,
    out: g.out,
    seen: g.seen,
    goblins: D.goblinCount(g.seated.length),
    kingKnows: D.kingKnows(g.seated.length),
    head: g.head,
    sous: g.phase === "nominate" ? null : g.sous,
    lastHead: g.lastHead,
    lastSous: g.lastSous,
    nextHead: g.specialNext,
    voted: g.phase === "vote" ? Object.keys(g.ballots) : [],
    lastVote: g.lastVote ? { ...g.lastVote, ballots: { ...g.lastVote.ballots } } : null,
    chaos: g.chaos,
    yummy: g.yummy,
    yucky: g.yucky,
    pantry: g.pantry.length,
    bin: g.bin.length,
    board: g.rules.powers ? D.powerBoard(g.seated.length) : D.powerBoard(g.seated.length).map(() => null),
    served: g.served && (g.phase === "served" || g.phase === "power" || over) ? g.served : null,
    power: g.phase === "power" ? g.power : null,
    notKing: g.notKing,
    autoAt: g.autoAt,
    winner: over ? g.winner : null,
    reveal: over ? { ...g.roles } : null,
    me: {
      seated,
      in: pid !== null && D.isIn(g, pid),
      role,
      mates: seated ? D.teammates(g, pid).map((p) => ({ pid: p, role: g.roles[p] })) : [],
      hand: holding ? [...g.hand] : [],
      notes: pid !== null ? [...(g.notes[pid] ?? [])] : [],
      myVote: pid !== null && g.phase === "vote" ? (g.ballots[pid] ?? null) : null,
      choices,
    },
  };
}

export const Kitchen: GameModule<KitchenState, KitchenAct> = {
  id: "kitchen",
  title: "The Royal Kitchen",
  emoji: "🥧",
  blurb: "Good cooks bake yummy dishes. Sneaky goblins slip in yucky ones. Who's a goblin in disguise?",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(KitchenAct),
  start: (ctx, raw) => ({ g: D.newGame(Options.parse(raw), players(ctx), ctx.now, rng) }),
  action: (ctx, s, actor, msg) => act(ctx, s, actor, msg),
  tick: (ctx, s) => D.tick(s.g, ctx.now, rng),
  nextAlarm: (s) => D.nextAlarm(s.g),
  waitingOn: (ctx, s) => D.waitingOn(s.g, present(ctx)),
  onLeave: (ctx, s, pid) => D.removePlayer(s.g, pid, ctx.now, present(ctx), rng),
  view: (_ctx, s, viewer) => viewFor(s.g, viewer),
};
