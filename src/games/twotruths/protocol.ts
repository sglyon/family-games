// Two Truths and a Lie's slice of the socket protocol, as Effect Schemas. The view is built per
// socket on the server: which statement is the lie, and who voted for what, are only present
// once the set is revealed (or, for the lie, on the teller's own phone).
import { Schema } from "effect";
import { gameAct, Standing } from "../../kit/protocol";

export const TwoTruthsPhase = Schema.Literals(["write", "vote", "reveal", "gameOver"]);
export type TwoTruthsPhase = typeof TwoTruthsPhase.Type;

const Statements = Schema.Array(Schema.String);

export const TwoTruthsView = Schema.Struct({
  kind: Schema.Literal("twotruths"),
  phase: TwoTruthsPhase,
  edition: Schema.Number, // 1 for the first game, +1 on each "play again"
  rules: Schema.Struct({ writeSeconds: Schema.Number, voteSeconds: Schema.Number, readAloud: Schema.Boolean }),
  /** The clock of whatever window is open (writing or this set's vote). */
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  // writing
  writers: Schema.Array(Schema.String),
  written: Schema.Array(Schema.String), // who has handed in, not what
  // telling
  told: Schema.Number,
  total: Schema.Number,
  teller: Schema.NullOr(Schema.String),
  statements: Schema.NullOr(Statements), // the set on screen, in its shuffled order
  voters: Schema.Array(Schema.String),
  voted: Schema.Array(Schema.String), // who has voted, not for what
  // after the reveal
  lie: Schema.NullOr(Schema.Number),
  votes: Schema.NullOr(Schema.Record(Schema.String, Schema.Number)),
  deltas: Schema.Record(Schema.String, Schema.Number),
  scores: Schema.Record(Schema.String, Schema.Number),
  standings: Schema.Array(Standing),
  // ---- this viewer only ----
  me: Schema.Struct({
    /** Your own set while writing, once handed in. */
    entry: Schema.NullOr(Schema.Struct({ statements: Statements, lie: Schema.Number })),
    vote: Schema.NullOr(Schema.Number),
    /** On the teller's phone only: which of the statements on screen is the lie. */
    myLie: Schema.NullOr(Schema.Number),
  }),
});
export type TwoTruthsView = typeof TwoTruthsView.Type;

export const TwoTruthsAct = Schema.Union([
  gameAct("submitSet", { statements: Schema.Array(Schema.String), lie: Schema.Number }),
  gameAct("takeBackSet"),
  gameAct("startTelling"),
  gameAct("voteLie", { choice: Schema.Number }),
  gameAct("revealNow"),
  gameAct("next"),
  gameAct("playAgain"),
]);
export type TwoTruthsAct = typeof TwoTruthsAct.Type;
