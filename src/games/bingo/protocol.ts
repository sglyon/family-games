// Family Bingo's slice of the socket protocol. Cards aren't secret: a phone gets the cards of
// everyone it carries (its owner and any guests), so one grown-up can daub for two kids.
import { Schema } from "effect";
import { ClockFields, gameAct, Standing } from "../../kit/protocol";

export const BingoPhase = Schema.Literals(["ready", "calling", "bingo", "roundOver", "gameOver"]);
export const BingoPattern = Schema.Literals(["line", "corners", "x", "frame", "blackout"]);
export type BingoPattern = typeof BingoPattern.Type;
export const BingoDeck = Schema.Literals(["numbers", "animals", "food", "stuff", "mix"]);

/** A card on a phone: cells row by row (-1 is the free square), what counts as daubed, and the shout. */
export const BingoCardView = Schema.Struct({
  pid: Schema.String,
  cells: Schema.Array(Schema.Number),
  daubed: Schema.Array(Schema.Boolean),
  auto: Schema.Boolean,
  /** The pattern is complete on this card: BINGO is ready to tap. */
  ready: Schema.Boolean,
  claimed: Schema.Boolean,
});
export type BingoCardView = typeof BingoCardView.Type;

/** A winner's card, for the TV: their cells with the winning ones marked. */
export const BingoWinView = Schema.Struct({ pid: Schema.String, cells: Schema.Array(Schema.Number), line: Schema.Array(Schema.Number) });
export type BingoWinView = typeof BingoWinView.Type;

export const BingoView = Schema.Struct({
  kind: Schema.Literal("bingo"),
  phase: BingoPhase,
  rules: Schema.Struct({
    deck: BingoDeck,
    size: Schema.Number,
    rounds: Schema.Number,
    pace: Schema.Literals(["relaxed", "normal", "quick", "manual"]),
    readAloud: Schema.Boolean,
  }),
  round: Schema.Number,
  pattern: BingoPattern,
  ...ClockFields,
  /** Everything that can be called this round, sorted (the TV's board). */
  bag: Schema.Array(Schema.Number),
  /** What's been called, in order; the last one is the current call. */
  calls: Schema.Array(Schema.Number),
  /** Players one square away. */
  close: Schema.Array(Schema.String),
  playing: Schema.Number,
  winners: Schema.Array(Schema.String),
  wins: Schema.Array(BingoWinView),
  standings: Schema.Array(Standing),
  history: Schema.Array(Schema.Struct({ pattern: BingoPattern, winners: Schema.Array(Schema.String) })),
  /** The cards this phone carries (owner first); empty on the TV. */
  cards: Schema.Array(BingoCardView),
});
export type BingoView = typeof BingoView.Type;

export const BingoAct = Schema.Union([
  gameAct("bingoDaub", { pid: Schema.String, cell: Schema.Number }),
  gameAct("bingoAuto", { pid: Schema.String, on: Schema.Boolean }),
  gameAct("bingoClaim", { pid: Schema.String }),
  gameAct("bingoNext"),
  gameAct("pause"),
  gameAct("playAgain"),
]);
export type BingoAct = typeof BingoAct.Type;
