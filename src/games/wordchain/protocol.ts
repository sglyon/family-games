// Word Chain's slice of the socket protocol. Nothing here is secret except the picture cards,
// which only the phone whose turn it is receives (and only with picture help on).
import { Schema } from "effect";
import { ClockFields, gameAct, Slip } from "../../kit/protocol";

export const WordChainPhase = Schema.Literals(["turn", "oops", "gameOver"]);
export const WordChainCategory = Schema.Literals(["animals", "food", "things", "anything"]);

export const WordChainLink = Schema.Struct({
  pid: Schema.String,
  word: Schema.String,
  next: Schema.String,
  emoji: Schema.NullOr(Schema.String),
});
export type WordChainLink = typeof WordChainLink.Type;

export const WordChainSeat = Schema.Struct({ pid: Schema.String, lives: Schema.Number });

export const WordChainView = Schema.Struct({
  kind: Schema.Literal("wordchain"),
  phase: WordChainPhase,
  rules: Schema.Struct({
    seconds: Schema.Number,
    lives: Schema.Number,
    category: Schema.Literals(["animals", "food", "things", "anything", "mix"]),
    speedUp: Schema.Boolean,
    pictures: Schema.Boolean,
    readAloud: Schema.Boolean,
  }),
  category: Schema.Struct({ id: WordChainCategory, label: Schema.String, emoji: Schema.String, prompt: Schema.String }),
  letter: Schema.String,
  turn: Schema.String,
  ...ClockFields,
  seats: Schema.Array(WordChainSeat),
  /** The most recent links of the chain, oldest first. */
  links: Schema.Array(WordChainLink),
  chainLength: Schema.Number,
  boos: Schema.Number,
  /** Votes needed to strike the last word, or null when only the host can. */
  boosNeeded: Schema.NullOr(Schema.Number),
  canBoo: Schema.Boolean,
  oops: Schema.NullOr(
    Schema.Struct({ kind: Schema.Literals(["time", "struck"]), pid: Schema.String, word: Schema.NullOr(Schema.String), out: Schema.Boolean }),
  ),
  winner: Schema.NullOr(Schema.String),
  /** Winner first, then the last out, and so on (at game over). */
  places: Schema.Array(Schema.String),
  wordsBy: Schema.Record(Schema.String, Schema.Number),
  longest: Schema.Number,
  me: Schema.Struct({
    seated: Schema.Boolean,
    lives: Schema.Number,
    help: Schema.Boolean,
    booed: Schema.Boolean,
    /** Picture cards, only on your turn with picture help on. */
    cards: Schema.Array(Slip),
  }),
});
export type WordChainView = typeof WordChainView.Type;

export const WordChainAct = Schema.Union([
  gameAct("wcPlay", { text: Schema.String }),
  gameAct("wcBoo"),
  gameAct("wcStrike"),
  gameAct("wcHelp", { on: Schema.Boolean }),
  gameAct("wcGo"),
  gameAct("pause"),
  gameAct("playAgain"),
]);
export type WordChainAct = typeof WordChainAct.Type;
