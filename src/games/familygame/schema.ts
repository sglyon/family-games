// Who Said It? on the wire: what each screen is shown, and what phones and the host can send.
// Shared by the room (which decodes actions with it) and the client.
import { Schema } from "effect";

const Pic = Schema.Struct({ emoji: Schema.String, word: Schema.String });

const AnswerCard = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  emoji: Schema.optional(Schema.String),
  /** who wrote it: only filled in once it has been guessed */
  by: Schema.NullOr(Schema.String),
});

export const FamilyGameView = Schema.Struct({
  kind: Schema.Literal("familygame"),
  phase: Schema.Literals(["write", "read", "guess", "reveal", "roundOver"]),
  opts: Schema.Struct({ readAloud: Schema.Boolean, pictures: Schema.Boolean }),
  round: Schema.Number,
  question: Schema.String,
  pics: Schema.Array(Pic), // picture answers for this question (empty if pictures are off)
  answered: Schema.Array(Schema.String), // pids who have answered (not what)
  answerCount: Schema.Number,
  myAnswer: Schema.NullOr(Schema.Struct({ text: Schema.String, emoji: Schema.optional(Schema.String) })),
  answers: Schema.Array(AnswerCard), // reading order; empty while writing
  families: Schema.Array(Schema.Struct({ head: Schema.String, members: Schema.Array(Schema.String) })),
  guesser: Schema.NullOr(Schema.String),
  isGuesser: Schema.Boolean,
  pick: Schema.NullOr(Schema.String),
  last: Schema.NullOr(
    Schema.Struct({ guesser: Schema.String, target: Schema.String, answer: Schema.String, correct: Schema.Boolean, caught: Schema.Array(Schema.String) }),
  ),
  winner: Schema.NullOr(Schema.String),
  wins: Schema.Record(Schema.String, Schema.Number),
  catches: Schema.Record(Schema.String, Schema.Number),
  turn: Schema.Number,
  readAt: Schema.NullOr(Schema.Number),
  readStepMs: Schema.Number,
  /** next moment the screen changes on its own (end of reading, end of a reveal) */
  deadline: Schema.NullOr(Schema.Number),
  controller: Schema.Boolean,
});
export type FamilyGameView = typeof FamilyGameView.Type;

const act = <A extends string, F extends Schema.Struct.Fields = {}>(a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal("game"), a: Schema.Literal(a), ...(fields ?? ({} as F)) });

export const FamilyGameAct = Schema.Union([
  act("answer", { text: Schema.String, emoji: Schema.optional(Schema.String) }),
  act("unanswer"),
  act("newQuestion"),
  act("startReading"),
  act("readAgain"),
  act("startGuessing"),
  act("pickAnswer", { answer: Schema.NullOr(Schema.String) }),
  act("askPlayer", { target: Schema.String, answer: Schema.String, turn: Schema.Number }),
  act("continueReveal"),
  act("passTurn"),
  act("nextQuestion"),
]);
export type FamilyGameAct = typeof FamilyGameAct.Type;
