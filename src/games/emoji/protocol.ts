// Emoji Riddles' slice of the socket protocol. Before the answer is out a screen learns only the
// emoji, the hints that are out, and who has got it; a phone also sees its own tries and (if it
// asked) the four choices. Nobody else's guesses leave the server until the reveal.
import { Schema } from "effect";
import { ClockFields, gameAct, Standing } from "../../kit/protocol";

export const EmojiPhase = Schema.Literals(["write", "guess", "reveal", "gameOver"]);
export const EmojiKind = Schema.Literals(["movie", "song", "animal", "food", "place", "phrase", "thing"]);

export const EmojiRow = Schema.Struct({
  pid: Schema.String,
  via: Schema.Literals(["typed", "choice"]),
  place: Schema.NullOr(Schema.Number),
  hints: Schema.Number,
  points: Schema.Number,
});
export type EmojiRow = typeof EmojiRow.Type;

export const EmojiView = Schema.Struct({
  kind: Schema.Literal("emoji"),
  phase: EmojiPhase,
  rules: Schema.Struct({
    riddles: Schema.Number,
    seconds: Schema.Number,
    deck: Schema.Literals(["kids", "mix", "grown"]),
    hints: Schema.Literals(["auto", "tap", "off"]),
    own: Schema.Boolean,
    readAloud: Schema.Boolean,
  }),
  round: Schema.Number,
  total: Schema.Number,
  /** The riddle being played (null while writing). Only the hints that are out are filled in. */
  riddle: Schema.NullOr(
    Schema.Struct({
      emoji: Schema.String,
      by: Schema.NullOr(Schema.String),
      label: Schema.NullOr(Schema.String),
      mask: Schema.NullOr(Schema.String),
    }),
  ),
  hints: Schema.Number,
  maxHints: Schema.Number,
  nextHintAt: Schema.NullOr(Schema.Number),
  /** Who is playing this riddle (or writing), and who has finished it (or handed one in). */
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String),
  /** Who got it so far, in order. */
  solved: Schema.Array(Schema.String),
  ...ClockFields,
  scores: Schema.Record(Schema.String, Schema.Number),
  standings: Schema.Array(Standing),
  winners: Schema.Array(Schema.String),
  me: Schema.Struct({
    seated: Schema.Boolean,
    /** This riddle is the one I wrote. */
    mine: Schema.Boolean,
    tries: Schema.Array(Schema.Struct({ text: Schema.String, verdict: Schema.Literals(["close", "no"]) })),
    /** Set once I'm done with this riddle. */
    outcome: Schema.NullOr(Schema.Struct({ right: Schema.Boolean, via: Schema.Literals(["typed", "choice"]), place: Schema.NullOr(Schema.Number), points: Schema.Number })),
    /** The four choices, once I've asked for them. */
    choices: Schema.NullOr(Schema.Array(Schema.String)),
    /** While writing: what I handed in, and ideas if I'm stuck. */
    wrote: Schema.NullOr(Schema.Struct({ emoji: Schema.String, answer: Schema.String, kind: EmojiKind })),
    ideas: Schema.Array(Schema.String),
  }),
  /** After the answer is out. */
  result: Schema.NullOr(
    Schema.Struct({
      answer: Schema.String,
      rows: Schema.Array(EmojiRow),
      misses: Schema.Array(Schema.Struct({ pid: Schema.String, text: Schema.String })),
      writer: Schema.NullOr(Schema.Struct({ pid: Schema.String, points: Schema.Number })),
    }),
  ),
});
export type EmojiView = typeof EmojiView.Type;

export const EmojiAct = Schema.Union([
  gameAct("erGuess", { text: Schema.String }),
  gameAct("erChoices"),
  gameAct("erPick", { i: Schema.Number }),
  gameAct("erWrite", { emoji: Schema.String, answer: Schema.String, kind: Schema.String }),
  gameAct("erStartGuessing"),
  gameAct("erHint"),
  gameAct("reveal"),
  gameAct("next"),
  gameAct("playAgain"),
]);
export type EmojiAct = typeof EmojiAct.Type;
