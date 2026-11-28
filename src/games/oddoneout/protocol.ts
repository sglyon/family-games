// Odd One Out's slice of the socket protocol: the per-viewer view and the acts, as Effect Schemas.
// The view is built per socket on the server, so a field that's secret for this viewer is simply absent.
import { Schema } from "effect";

const Word = Schema.Struct({ word: Schema.String, emoji: Schema.String });

export const OddOneOutPhase = Schema.Literals(["reveal", "clues", "vote", "guess", "result", "gameOver"]);
export type OddOneOutPhase = typeof OddOneOutPhase.Type;

/** This phone's own card. Never sent to the TV or to anyone else. */
export const OddCard = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("word"), word: Word }),
  Schema.Struct({ kind: Schema.Literal("odd"), category: Schema.String }),
]);
export type OddCard = typeof OddCard.Type;

/** Shown to everyone only once the round is over. */
export const OddReveal = Schema.Struct({
  secret: Word,
  category: Schema.String,
  close: Schema.NullOr(Word), // the odd one's word, in close-word mode
  odd: Schema.Array(Schema.String),
  votes: Schema.Record(Schema.String, Schema.String),
  guesses: Schema.Record(Schema.String, Schema.Struct({ word: Word, right: Schema.Boolean })),
  deltas: Schema.Record(Schema.String, Schema.Number),
  voided: Schema.Boolean,
});
export type OddReveal = typeof OddReveal.Type;

export const OddOneOutView = Schema.Struct({
  kind: Schema.Literal("oddoneout"),
  phase: OddOneOutPhase,
  rules: Schema.Struct({ mode: Schema.Literals(["blank", "close"]), clueSeconds: Schema.Number, rounds: Schema.Number }),
  round: Schema.Number,
  oddCount: Schema.Number,
  laps: Schema.Number,
  seated: Schema.Array(Schema.String), // clue order
  seen: Schema.Array(Schema.String),
  turn: Schema.Number,
  speaker: Schema.NullOr(Schema.String),
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  voted: Schema.Array(Schema.String), // who has voted, not for whom
  tally: Schema.NullOr(Schema.Record(Schema.String, Schema.Number)), // after voting closes
  caught: Schema.Array(Schema.String),
  guessers: Schema.Array(Schema.String), // caught players who are odd ones, during "guess"
  scores: Schema.Record(Schema.String, Schema.Number),
  // ---- this viewer only ----
  me: Schema.Struct({
    seated: Schema.Boolean,
    card: Schema.NullOr(OddCard),
    vote: Schema.NullOr(Schema.String),
    choices: Schema.Array(Word), // only for a caught odd one who still has to guess
  }),
  reveal: Schema.NullOr(OddReveal),
});
export type OddOneOutView = typeof OddOneOutView.Type;

const act = <A extends string, F extends Schema.Struct.Fields = {}>(a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal("game"), a: Schema.Literal(a), ...(fields ?? ({} as F)) });

export const OddOneOutAct = Schema.Union([
  act("seen"),
  act("beginClues"),
  act("doneClue"),
  act("skipClue"),
  act("vote", { pid: Schema.String }),
  act("countVotes"),
  act("guess", { choice: Schema.Number }),
  act("endGuessing"),
  act("nextRound"),
  act("playAgain"),
]);
export type OddOneOutAct = typeof OddOneOutAct.Type;
