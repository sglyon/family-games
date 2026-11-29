// Twenty Questions' slice of the socket protocol: what each screen sees, and what phones send.
import { Schema } from "effect";
import { ClockFields, gameAct } from "../../kit/protocol";

export const TqThing = Schema.Struct({ id: Schema.String, emoji: Schema.String, word: Schema.String, cat: Schema.String });
export type TqThing = typeof TqThing.Type;

export const TqAnswer = Schema.Literals(["yes", "no", "sortof", "right"]);
export type TqAnswer = typeof TqAnswer.Type;

export const TqAsked = Schema.Struct({ n: Schema.Number, team: Schema.Number, answer: TqAnswer, at: Schema.Number });

export const TqOutcome = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("guessed"), team: Schema.Number, n: Schema.Number, points: Schema.Number }),
  Schema.Struct({ kind: Schema.Literal("stumped"), why: Schema.Literals(["questions", "time", "gaveUp"]), points: Schema.Number }),
  Schema.Struct({ kind: Schema.Literal("left") }),
]);

export const TwentyQView = Schema.Struct({
  kind: Schema.Literal("twentyq"),
  phase: Schema.Literals(["pick", "ask", "reveal", "gameOver"]),
  opts: Schema.Struct({
    questions: Schema.Number, minutes: Schema.Number, rounds: Schema.Number, deck: Schema.String,
    hint: Schema.Boolean, ownThings: Schema.Boolean, readAloud: Schema.Boolean,
  }),
  totals: Schema.Array(Schema.Number), // per team in the room
  roundsTaken: Schema.Array(Schema.Number),
  answerTeam: Schema.Number,
  answerer: Schema.NullOr(Schema.String),
  isAnswerer: Schema.Boolean,
  /** The team asking the next question (during "ask"). */
  askingTeam: Schema.NullOr(Schema.Number),
  /** The team to light up on the board: the asking team while asking, else the answering team. */
  teamTurn: Schema.Number,
  asked: Schema.Array(TqAsked),
  /** The category hint ("animal"), when the hint option is on or the secret is out. */
  cat: Schema.NullOr(Schema.String),
  /** The secret: only the answerer's phone sees it until the reveal. */
  secret: Schema.NullOr(TqThing),
  /** The answerer's three cards to pick from (their phone only). */
  choices: Schema.Array(TqThing),
  ...ClockFields,
  nudgeAt: Schema.NullOr(Schema.Number),
  outcome: Schema.NullOr(TqOutcome),
  finalRound: Schema.Boolean,
  winners: Schema.Array(Schema.Number),
});
export type TwentyQView = typeof TwentyQView.Type;

export const TwentyQAct = Schema.Union([
  gameAct("tqChoose", { thing: Schema.String }),
  gameAct("tqWrite", { word: Schema.String, cat: Schema.String }),
  gameAct("swap"),
  gameAct("tqAnswer", { answer: TqAnswer }),
  gameAct("nudge"),
  gameAct("undo"),
  gameAct("pause"),
  gameAct("giveUp"),
  gameAct("next"),
  gameAct("skipAnswerer"),
  gameAct("playAgain"),
]);
export type TwentyQAct = typeof TwentyQAct.Type;
