// Categories' slice of the socket protocol. Built per socket on the server: while writing, a
// phone only ever receives its own sheet; everyone's answers appear once review starts.
import { Schema } from "effect";
import { gameAct } from "../../kit/protocol";

export const CategoriesPhase = Schema.Literals(["roll", "write", "review", "result", "gameOver"]);
export type CategoriesPhase = typeof CategoriesPhase.Type;

const Category = Schema.Struct({ text: Schema.String, emoji: Schema.String });

/** One answer to the category on screen, matches merged. */
export const AnswerGroup = Schema.Struct({
  key: Schema.String,
  text: Schema.String,
  authors: Schema.Array(Schema.String),
  letterOk: Schema.Boolean,
  vetoes: Schema.Number,
  needed: Schema.Number, // vetoes that strike it
  ruling: Schema.NullOr(Schema.Boolean), // the host's call, if they made one
  valid: Schema.Boolean,
  points: Schema.Number,
});
export type AnswerGroup = typeof AnswerGroup.Type;

export const CategoriesView = Schema.Struct({
  kind: Schema.Literal("categories"),
  phase: CategoriesPhase,
  round: Schema.Number,
  rounds: Schema.Number,
  matches: Schema.Boolean,
  readAloud: Schema.Boolean,
  letter: Schema.String,
  cats: Schema.Array(Category),
  rollUntil: Schema.NullOr(Schema.Number),
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String), // who has handed in
  filled: Schema.Record(Schema.String, Schema.Number), // how many answers each player has (not what)
  review: Schema.Number,
  groups: Schema.Array(AnswerGroup), // the category on screen, during review
  blanks: Schema.Array(Schema.String), // seated players with no answer to it
  deltas: Schema.Record(Schema.String, Schema.Number),
  scores: Schema.Record(Schema.String, Schema.Number),
  me: Schema.Struct({
    seated: Schema.Boolean,
    sheet: Schema.Array(Schema.String), // this phone's own answers
    vetoed: Schema.Array(Schema.String), // keys of answers on screen this phone vetoed
  }),
});
export type CategoriesView = typeof CategoriesView.Type;

export const CategoriesAct = Schema.Union([
  gameAct("fill", { cat: Schema.Number, text: Schema.String }),
  gameAct("finish", { answers: Schema.Array(Schema.String) }),
  gameAct("timesUp"),
  gameAct("veto", { key: Schema.String }),
  gameAct("rule", { key: Schema.String }),
  gameAct("nextCat"),
  gameAct("prevCat"),
  gameAct("nextRound"),
  gameAct("playAgain"),
]);
export type CategoriesAct = typeof CategoriesAct.Type;
