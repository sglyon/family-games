// Secret Location's slice of the socket protocol: the per-viewer view and the acts, as Effect Schemas.
// The view is built per socket on the server: the place and the roles are simply absent until the
// round is over, except on an agent's own phone. The TV never gets them early.
import { Schema } from "effect";
import { gameAct } from "../../kit/protocol";

const Role = Schema.Struct({ name: Schema.String, emoji: Schema.String });
export const SlPlace = Schema.Struct({ id: Schema.Number, name: Schema.String, emoji: Schema.String });
export type SlPlace = typeof SlPlace.Type;

export const SecretLocPhase = Schema.Literals(["peek", "ask", "accuse", "lastVote", "reveal", "gameOver"]);
export type SecretLocPhase = typeof SecretLocPhase.Type;

/** This phone's own card. Never sent to the TV or to anyone else. */
export const SlCard = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("agent"), place: SlPlace, role: Role }),
  Schema.Struct({ kind: Schema.Literal("spy") }),
]);
export type SlCard = typeof SlCard.Type;

export const SlOutcome = Schema.Struct({
  winner: Schema.Literals(["agents", "spies", "nobody"]),
  how: Schema.Literals(["caught", "wrongPick", "guessed", "badGuess", "escaped", "left"]),
  who: Schema.NullOr(Schema.String),
  by: Schema.NullOr(Schema.String),
  guess: Schema.NullOr(SlPlace),
});
export type SlOutcome = typeof SlOutcome.Type;

/** Shown to everyone once the round is over. */
export const SlReveal = Schema.Struct({
  place: SlPlace,
  spies: Schema.Array(Schema.String),
  roles: Schema.Record(Schema.String, Role),
  outcome: SlOutcome,
  deltas: Schema.Record(Schema.String, Schema.Number),
  lastVotes: Schema.Record(Schema.String, Schema.String),
});
export type SlReveal = typeof SlReveal.Type;

export const SecretLocView = Schema.Struct({
  kind: Schema.Literal("secretloc"),
  phase: SecretLocPhase,
  rules: Schema.Struct({ minutes: Schema.Number, rounds: Schema.Number }),
  round: Schema.Number,
  places: Schema.Array(SlPlace), // every place it could be: public, so the spy has something to go on
  spyCount: Schema.Number,
  seated: Schema.Array(Schema.String),
  seen: Schema.Array(Schema.String),
  asker: Schema.NullOr(Schema.String),
  lastAsker: Schema.NullOr(Schema.String),
  asked: Schema.Number,
  deadline: Schema.NullOr(Schema.Number),
  pausedLeft: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  accusation: Schema.NullOr(Schema.Struct({
    by: Schema.String,
    suspect: Schema.String,
    voted: Schema.Array(Schema.String), // who has voted, not how
    jurors: Schema.Number,
  })),
  accusers: Schema.Array(Schema.String),
  lastVoted: Schema.Array(Schema.String),
  scores: Schema.Record(Schema.String, Schema.Number),
  // ---- this viewer only ----
  me: Schema.Struct({
    seated: Schema.Boolean,
    card: Schema.NullOr(SlCard),
    verdict: Schema.NullOr(Schema.Boolean), // my yes/no on the current accusation
    lastVote: Schema.NullOr(Schema.String),
  }),
  reveal: Schema.NullOr(SlReveal),
});
export type SecretLocView = typeof SecretLocView.Type;

const act = gameAct;

export const SecretLocAct = Schema.Union([
  act("slSeen"),
  act("slBegin"),
  act("slAsk", { pid: Schema.String }),
  act("slNewAsker"),
  act("slPause"),
  act("slAccuse", { pid: Schema.String }),
  act("slVerdict", { yes: Schema.Boolean }),
  act("slCloseVote"),
  act("slGuessPlace", { place: Schema.Number }),
  act("slTimeUp"),
  act("slLastVote", { pid: Schema.String }),
  act("slCountLast"),
  act("slNext"),
  act("slAgain"),
]);
export type SecretLocAct = typeof SecretLocAct.Type;
