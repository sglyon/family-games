// Hot or Cold's slice of the socket protocol. Guesses stay private until the answer is out:
// before that, a screen only learns who has guessed, and a phone sees its own number.
import { Schema } from "effect";
import { ClockFields, gameAct, Standing } from "../../kit/protocol";

export const HotColdPhase = Schema.Literals(["guess", "reveal", "gameOver"]);
export const Heat = Schema.Literals(["bullseye", "fire", "hot", "warm", "cool", "cold", "bust"]);
export type Heat = typeof Heat.Type;

export const HotColdRow = Schema.Struct({
  pid: Schema.String,
  guess: Schema.Number,
  heat: Heat,
  points: Schema.Number,
  closest: Schema.Boolean,
});
export type HotColdRow = typeof HotColdRow.Type;

export const HotColdView = Schema.Struct({
  kind: Schema.Literal("hotcold"),
  phase: HotColdPhase,
  rules: Schema.Struct({
    rounds: Schema.Number,
    seconds: Schema.Number,
    scoring: Schema.Literals(["closest", "under"]),
    hints: Schema.Boolean,
    readAloud: Schema.Boolean,
  }),
  round: Schema.Number,
  question: Schema.Struct({ id: Schema.String, text: Schema.String, emoji: Schema.String }),
  /** The track runs 0..top. Shown as a hint during guessing only when hints are on. */
  top: Schema.Number,
  seated: Schema.Array(Schema.String),
  guessed: Schema.Array(Schema.String),
  ...ClockFields,
  scores: Schema.Record(Schema.String, Schema.Number),
  standings: Schema.Array(Standing),
  winners: Schema.Array(Schema.String),
  me: Schema.Struct({ seated: Schema.Boolean, guess: Schema.NullOr(Schema.Number) }),
  /** After the answer is out. */
  result: Schema.NullOr(
    Schema.Struct({
      answer: Schema.Number,
      fact: Schema.NullOr(Schema.String),
      rows: Schema.Array(HotColdRow),
    }),
  ),
});
export type HotColdView = typeof HotColdView.Type;

export const HotColdAct = Schema.Union([
  gameAct("hcGuess", { n: Schema.Number }),
  gameAct("reveal"),
  gameAct("next"),
  gameAct("playAgain"),
]);
export type HotColdAct = typeof HotColdAct.Type;
