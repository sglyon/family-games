// Simon Says' slice of the socket protocol. The call itself is the TV's to announce: while a call
// is open, phones only get the buttons (they have to listen), and learn what Simon said once it's judged.
import { Schema } from "effect";
import { ClockFields, gameAct, Standing } from "../../kit/protocol";

export const SimonColor = Schema.Literals(["red", "blue", "yellow", "green"]);
export const SimonPhase = Schema.Literals(["ready", "call", "result", "gameOver"]);
export const SimonMiss = Schema.Literals(["slow", "wrong", "tricked"]);
export type SimonMiss = typeof SimonMiss.Type;

export const SimonCallView = Schema.Struct({ n: Schema.Number, color: SimonColor, simon: Schema.Boolean });
export type SimonCallView = typeof SimonCallView.Type;

export const SimonView = Schema.Struct({
  kind: Schema.Literal("simon"),
  phase: SimonPhase,
  rules: Schema.Struct({
    lives: Schema.Number,
    pace: Schema.Literals(["gentle", "normal", "fast"]),
    readAloud: Schema.Boolean,
  }),
  /** The call number (0 before the first). */
  n: Schema.Number,
  /** What Simon called: always on the TV, on phones only once the call is judged. */
  call: Schema.NullOr(SimonCallView),
  ...ClockFields,
  seated: Schema.Array(Schema.String),
  lives: Schema.Record(Schema.String, Schema.Number),
  /** Who has tapped this call (not what). */
  tapped: Schema.Array(Schema.String),
  /** Who lost a life on the last call, and why. */
  misses: Schema.Record(Schema.String, SimonMiss),
  standings: Schema.Array(Standing),
  winners: Schema.Array(Schema.String),
  me: Schema.Struct({
    seated: Schema.Boolean,
    lives: Schema.Number,
    tap: Schema.NullOr(SimonColor),
  }),
});
export type SimonView = typeof SimonView.Type;

export const SimonAct = Schema.Union([
  gameAct("simonTap", { color: SimonColor }),
  gameAct("pause"),
  gameAct("playAgain"),
]);
export type SimonAct = typeof SimonAct.Type;
