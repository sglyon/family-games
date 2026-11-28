// Moonlight Village on the wire: what one screen is allowed to see, and what a phone can ask for.
// Shared by the room (which builds a view per viewer) and the client (which decodes it).
import { Schema } from "effect";

export const RoleLit = Schema.Literals(["fox", "owl", "dog", "villager"]);
export const SideLit = Schema.Literals(["foxes", "village"]);
export const OutLit = Schema.Literals(["caught", "voted", "left"]);
export const MoonPhase = Schema.Literals(["deal", "night", "morning", "day", "vote", "verdict", "over"]);
export type MoonPhase = typeof MoonPhase.Type;

export const MoonSeat = Schema.Struct({
  id: Schema.String,
  out: Schema.NullOr(OutLit),
  outRound: Schema.NullOr(Schema.Number),
  /** Only present when this viewer is allowed to know it. */
  role: Schema.NullOr(RoleLit),
});
export type MoonSeat = typeof MoonSeat.Type;

const Count = Schema.Struct({ target: Schema.String, votes: Schema.Number });

/** Everything private to one phone. Never sent to the TV or to anyone else. */
export const MoonMe = Schema.Struct({
  role: RoleLit,
  in: Schema.Boolean,
  ready: Schema.Boolean,
  /** Other foxes (foxes only). */
  foxMates: Schema.Array(Schema.String),
  /** Who this phone may tap right now (night or vote). */
  targets: Schema.Array(Schema.String),
  myPick: Schema.NullOr(Schema.String),
  /** What each fox picked tonight (foxes only). */
  foxPicks: Schema.Record(Schema.String, Schema.String),
  /** The owl's notebook (owl only). */
  peeks: Schema.Array(Schema.Struct({ round: Schema.Number, target: Schema.String, fox: Schema.Boolean })),
  myBallot: Schema.NullOr(Schema.String),
});
export type MoonMe = typeof MoonMe.Type;

export const MoonlightView = Schema.Struct({
  kind: Schema.Literal("moonlight"),
  phase: MoonPhase,
  round: Schema.Number,
  opts: Schema.Struct({
    reveal: Schema.Boolean,
    nightSeconds: Schema.Number,
    daySeconds: Schema.Number,
    voteSeconds: Schema.Number,
    narrator: Schema.Boolean,
  }),
  /** What's in the deck, which everyone may know. */
  deck: Schema.Struct({ foxes: Schema.Number, owl: Schema.Boolean, dog: Schema.Boolean }),
  deadline: Schema.NullOr(Schema.Number),
  phaseMs: Schema.Number,
  seats: Schema.Array(MoonSeat),
  ready: Schema.Array(Schema.String),
  /** How many players are done tonight. A count only, never who. */
  nightDone: Schema.Number,
  /** Who has voted (not for whom) while the vote is open. */
  voted: Schema.Array(Schema.String),
  morning: Schema.NullOr(Schema.Struct({ caught: Schema.NullOr(Schema.String), saved: Schema.Boolean })),
  verdict: Schema.NullOr(
    Schema.Struct({ chosen: Schema.NullOr(Schema.String), counts: Schema.Array(Count), ballots: Schema.Record(Schema.String, Schema.String) }),
  ),
  /** Set once a side has won (shown after the last morning or verdict). */
  won: Schema.NullOr(SideLit),
  controller: Schema.Boolean,
  me: Schema.NullOr(MoonMe),
});
export type MoonlightView = typeof MoonlightView.Type;

const act = <A extends string, F extends Schema.Struct.Fields = {}>(a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal("game"), a: Schema.Literal(a), ...(fields ?? ({} as F)) });

export const MoonlightAct = Schema.Union([
  act("moonReady"),
  act("moonPick", { target: Schema.String }),
  act("moonVote", { target: Schema.String }),
  act("moonNext"),
  act("moonAgain"),
]);
export type MoonlightAct = typeof MoonlightAct.Type;
