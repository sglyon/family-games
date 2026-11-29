// Fictionary's slice of the socket protocol. The view is built per socket: during writing nobody
// sees anyone else's fake, during voting nobody sees who wrote what, and the real meaning only
// arrives with the reveal.
import { Schema } from "effect";
import { ClockFields, Standing, gameAct } from "../../kit/protocol";

export const FictionaryPhase = Schema.Literals(["write", "vote", "reveal", "gameOver"]);
export type FictionaryPhase = typeof FictionaryPhase.Type;

export const BallotLine = Schema.Struct({ id: Schema.String, text: Schema.String });
export type BallotLine = typeof BallotLine.Type;

/** One ballot entry after the reveal: who wrote it and who fell for it. */
export const RevealedLine = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  source: Schema.Literals(["real", "player", "box"]),
  authors: Schema.Array(Schema.String),
  voters: Schema.Array(Schema.String),
});
export type RevealedLine = typeof RevealedLine.Type;

export const FictionaryView = Schema.Struct({
  kind: Schema.Literal("fictionary"),
  phase: FictionaryPhase,
  round: Schema.Number,
  rounds: Schema.Number,
  readAloud: Schema.Boolean,
  word: Schema.Struct({ word: Schema.String, kind: Schema.String }),
  ...ClockFields,
  writers: Schema.Array(Schema.String),
  wrote: Schema.Array(Schema.String), // writers who have handed in, not what
  ballot: Schema.Array(BallotLine), // vote and reveal
  voters: Schema.Array(Schema.String),
  voted: Schema.Array(Schema.String), // who has voted, not for what
  standings: Schema.Array(Standing),
  // ---- this viewer only ----
  me: Schema.Struct({
    writer: Schema.Boolean,
    fake: Schema.NullOr(Schema.String),
    boxFakes: Schema.Array(Schema.String), // tap-to-pick fakes for writers who can't type yet
    mine: Schema.Array(Schema.String), // ballot ids this viewer wrote
    vote: Schema.NullOr(Schema.String),
    canVote: Schema.Boolean,
  }),
  reveal: Schema.NullOr(
    Schema.Struct({
      real: Schema.String, // ballot id
      meaning: Schema.String,
      pic: Schema.String,
      lines: Schema.Array(RevealedLine),
      knew: Schema.Array(Schema.String),
      deltas: Schema.Record(Schema.String, Schema.Number),
    }),
  ),
  winners: Schema.Array(Schema.String),
});
export type FictionaryView = typeof FictionaryView.Type;

export const FictionaryAct = Schema.Union([
  gameAct("writeFake", { text: Schema.String }),
  gameAct("takeBack"),
  gameAct("closeWrite"),
  gameAct("pickMeaning", { id: Schema.String }),
  gameAct("closeVote"),
  gameAct("next"),
  gameAct("playAgain"),
]);
export type FictionaryAct = typeof FictionaryAct.Type;
