// Name That Flag's slice of the socket protocol. The view is built per socket: until the reveal the
// name of the flag (or, when everyone is finding it, which picture is the one) reaches nobody, and a
// phone sees only its own guesses. Pictures have names that give nothing away.
import { Schema } from "effect";
import { gameAct, Standing } from "../../kit/protocol";
import { LonLat } from "../pindrop/protocol";

const Row = Schema.Struct({
  right: Schema.Boolean,
  points: Schema.Number,
  typed: Schema.Boolean,
  said: Schema.NullOr(Schema.String),
});

export const NameFlagView = Schema.Struct({
  kind: Schema.Literal("nameflag"),
  phase: Schema.Literals(["guess", "reveal", "gameOver"]),
  round: Schema.Number,
  rounds: Schema.Number,
  /** What this round's points are multiplied by. */
  times: Schema.Number,
  states: Schema.Boolean, // US states rather than countries
  play: Schema.Literals(["name", "four", "find"]),
  readAloud: Schema.Boolean,
  /** The flag's picture, unless finding it is the question. */
  art: Schema.NullOr(Schema.String),
  /** Its name, when that is the question, or once it's shown. */
  name: Schema.NullOr(Schema.String),
  /** The four to pick from: names, or pictures when finding. Null for a phone that's typing. */
  choices: Schema.NullOr(Schema.Array(Schema.String)),
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String), // who is in, not with what
  me: Schema.Struct({
    seated: Schema.Boolean,
    tries: Schema.Array(Schema.Struct({ text: Schema.String, close: Schema.Boolean })),
    /** Typed it right (phones hear that at once; a pick waits for the reveal). */
    got: Schema.Boolean,
    pick: Schema.NullOr(Schema.Number),
  }),
  result: Schema.NullOr(
    Schema.Struct({
      region: Schema.String,
      capital: Schema.NullOr(Schema.String),
      fact: Schema.NullOr(Schema.String),
      /** Where it is, for the map. */
      target: Schema.Struct({ at: Schema.optional(LonLat), shapes: Schema.optional(Schema.Array(Schema.String)) }),
      /** Which of the four was right. */
      choice: Schema.Number,
      /** Everyone's answer on the TV; a phone gets only its own. */
      rows: Schema.Record(Schema.String, Row),
    }),
  ),
  standings: Schema.Array(Standing),
});
export type NameFlagView = typeof NameFlagView.Type;

export const NameFlagAct = Schema.Union([
  gameAct("nfType", { text: Schema.String }),
  gameAct("nfFour"),
  gameAct("nfPick", { i: Schema.Number }),
  gameAct("nfShow"),
  gameAct("nfSkip"),
  gameAct("nfNext"),
  gameAct("nfAgain"),
]);
export type NameFlagAct = typeof NameFlagAct.Type;
