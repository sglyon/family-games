// Who Said It? on the wire: what each screen is shown, and what phones and the host can send.
// Shared by the room (which decodes actions with it) and the client.
import { Schema } from "effect";
import { gameAct } from "../../kit/protocol";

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
  opts: Schema.Struct({ readAloud: Schema.Boolean, pictures: Schema.Boolean, deck: Schema.Literals(["categories", "questions", "mix"]) }),
  round: Schema.Number,
  question: Schema.String,
  pics: Schema.Array(Pic), // picture answers for this question (empty if pictures are off)
  answered: Schema.Array(Schema.String), // pids who have answered (not what)
  answerCount: Schema.Number,
  myAnswer: Schema.NullOr(Schema.Struct({ text: Schema.String, emoji: Schema.optional(Schema.String) })),
  /** While reading: every answer, in reading order. While guessing: only the caught ones (the list is
   *  gone, so it's a memory game). Once the round is over: every answer, with who said it. */
  answers: Schema.Array(AnswerCard),
  families: Schema.Array(Schema.Struct({ head: Schema.String, members: Schema.Array(Schema.String) })),
  guesser: Schema.NullOr(Schema.String),
  isGuesser: Schema.Boolean,
  /** the head the guesser is asking right now */
  asking: Schema.NullOr(Schema.String),
  /** On the phone that holds the player being asked: their own answer, to check the guess against. */
  askedAnswer: Schema.NullOr(Schema.Struct({ text: Schema.String, emoji: Schema.optional(Schema.String) })),
  last: Schema.NullOr(
    Schema.Struct({ guesser: Schema.String, target: Schema.String, answer: Schema.NullOr(Schema.String), correct: Schema.Boolean, caught: Schema.Array(Schema.String) }),
  ),
  winner: Schema.NullOr(Schema.String),
  wins: Schema.Record(Schema.String, Schema.Number),
  catches: Schema.Record(Schema.String, Schema.Number),
  turn: Schema.Number,
  readAt: Schema.NullOr(Schema.Number),
  readStepMs: Schema.Number,
  /** how many times the list is read, and the pause between read-throughs */
  readPasses: Schema.Number,
  passGapMs: Schema.Number,
  /** next moment the screen changes on its own (end of reading, end of a reveal) */
  deadline: Schema.NullOr(Schema.Number),
  controller: Schema.Boolean,
});
export type FamilyGameView = typeof FamilyGameView.Type;

const act = gameAct;

export const FamilyGameAct = Schema.Union([
  act("answer", { text: Schema.String, emoji: Schema.optional(Schema.String) }),
  act("unanswer"),
  act("newQuestion"),
  act("startReading"),
  act("startGuessing"),
  act("fgAsk", { target: Schema.NullOr(Schema.String) }),
  act("fgSaid", { said: Schema.Boolean, turn: Schema.Number }),
  act("continueReveal"),
  act("passTurn"),
  act("nextQuestion"),
]);
export type FamilyGameAct = typeof FamilyGameAct.Type;
