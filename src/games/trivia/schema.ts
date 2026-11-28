// Buzzer Trivia's half of the socket protocol: the per-viewer view and the actions phones send.
import { Schema } from "effect";

export const TierSchema = Schema.Literals(["little", "middle", "grown"]);

const ChoiceView = Schema.Struct({ text: Schema.String, pic: Schema.NullOr(Schema.String) });

/** One question card as a viewer sees it. `tiers` are the levels it is asked to. */
export const QuestionView = Schema.Struct({
  tiers: Schema.Array(TierSchema),
  text: Schema.String,
  pic: Schema.String,
  choices: Schema.Array(ChoiceView),
  correct: Schema.NullOr(Schema.Number), // only once the slot is revealed
});
export type QuestionView = typeof QuestionView.Type;

export const SlotView = Schema.Struct({
  kind: Schema.Literals(["bank", "family"]),
  cat: Schema.NullOr(Schema.Struct({ name: Schema.String, emoji: Schema.String })),
  author: Schema.NullOr(Schema.String),
  cards: Schema.Array(QuestionView),
});
export type SlotView = typeof SlotView.Type;

export const OutcomeView = Schema.Struct({
  choice: Schema.NullOr(Schema.Number),
  correct: Schema.Boolean,
  points: Schema.Number,
  first: Schema.Boolean,
});

export const TriviaView = Schema.Struct({
  kind: Schema.Literal("trivia"),
  phase: Schema.Literals(["setup", "question", "reveal", "final"]),
  opts: Schema.Struct({ questions: Schema.Number, seconds: Schema.Number, teams: Schema.Boolean }),
  levels: Schema.Array(Schema.Struct({ id: TierSchema, name: Schema.String, emoji: Schema.String, ages: Schema.String })),
  playerLevels: Schema.Record(Schema.String, TierSchema),
  myLevel: Schema.NullOr(TierSchema),
  customCount: Schema.Number,
  customBy: Schema.Record(Schema.String, Schema.Number),
  myCustom: Schema.Array(Schema.Struct({ id: Schema.String, kind: Schema.Literals(["who", "quiz"]), text: Schema.String, answer: Schema.String })),
  maxCustomEach: Schema.Number,
  idx: Schema.Number,
  total: Schema.Number,
  slot: Schema.NullOr(SlotView),
  deadline: Schema.NullOr(Schema.Number), // when the open question shuts for every level (drives the TV countdown)
  deadlines: Schema.Struct({ little: Schema.Number, middle: Schema.Number, grown: Schema.Number }),
  openedAt: Schema.Number,
  answered: Schema.Array(Schema.String),
  canAnswer: Schema.Boolean,
  myAnswer: Schema.NullOr(Schema.Number),
  outcomes: Schema.Record(Schema.String, OutcomeView),
  standings: Schema.Array(Schema.Struct({ pid: Schema.String, score: Schema.Number, place: Schema.Number })),
  teamTotals: Schema.Array(Schema.Number),
  controller: Schema.Boolean,
});
export type TriviaView = typeof TriviaView.Type;

const act = <A extends string, F extends Schema.Struct.Fields = {}>(a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal("game"), a: Schema.Literal(a), ...(fields ?? ({} as F)) });

export const TriviaAct = Schema.Union([
  act("pickLevel", { tier: TierSchema }),
  act("addQuestion", {
    kind: Schema.Literals(["who", "quiz"]),
    text: Schema.String,
    answer: Schema.String,
    wrong: Schema.Array(Schema.String),
  }),
  act("removeQuestion", { id: Schema.String }),
  act("beginQuiz"),
  act("lockIn", { choice: Schema.Number }),
  act("closeQuestion"),
  act("nextQuestion"),
  act("quizAgain"),
  act("quizSetup"),
]);
export type TriviaAct = typeof TriviaAct.Type;
