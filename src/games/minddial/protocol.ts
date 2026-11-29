// Mind Dial's slice of the socket protocol: what each screen sees, and what phones send.
import { Schema } from "effect";
import { ClockFields, gameAct } from "../../kit/protocol";

export const MdSide = Schema.Literals(["left", "right"]);
export type MdSide = typeof MdSide.Type;

export const MdCard = Schema.Struct({ left: Schema.String, leftEmoji: Schema.String, right: Schema.String, rightEmoji: Schema.String });
export type MdCard = typeof MdCard.Type;

export const MdTeamBet = Schema.Struct({ team: Schema.Number, left: Schema.Number, right: Schema.Number, side: Schema.NullOr(MdSide), won: Schema.Boolean });

export const MdOutcome = Schema.Struct({
  distance: Schema.Number,
  ring: Schema.Literals(["bullseye", "close", "near", "miss"]),
  points: Schema.Number,
  side: Schema.NullOr(MdSide),
  bets: Schema.Array(MdTeamBet),
});
export type MdOutcome = typeof MdOutcome.Type;

export const MindDialView = Schema.Struct({
  kind: Schema.Literal("minddial"),
  phase: Schema.Literals(["clue", "dial", "bet", "reveal", "gameOver"]),
  opts: Schema.Struct({ turns: Schema.Number, seconds: Schema.Number, bets: Schema.Boolean, deck: Schema.String, readAloud: Schema.Boolean }),
  totals: Schema.Array(Schema.Number), // per team in the room
  turnsTaken: Schema.Array(Schema.Number),
  turnNo: Schema.Number,
  /** The team turning the dial this turn. */
  team: Schema.Number,
  giver: Schema.NullOr(Schema.String),
  isGiver: Schema.Boolean,
  /** This viewer may drag the needle (during "dial"). */
  canDial: Schema.Boolean,
  /** Everyone allowed to turn the dial this turn. */
  dialers: Schema.Array(Schema.String),
  /** This viewer may bet (during "bet"). */
  canBet: Schema.Boolean,
  myBet: Schema.NullOr(MdSide),
  /** Teams betting this turn, and how many of their players have bet so far. */
  bettingTeams: Schema.Array(Schema.Number),
  betsIn: Schema.Number,
  betsNeeded: Schema.Number,
  card: MdCard,
  /** The secret spot (0-100): the clue-giver's phone only, until the reveal. */
  target: Schema.NullOr(Schema.Number),
  dial: Schema.Number,
  dialBy: Schema.NullOr(Schema.String),
  clue: Schema.NullOr(Schema.String),
  ...ClockFields,
  outcome: Schema.NullOr(MdOutcome),
  finalTurn: Schema.Boolean,
  winners: Schema.Array(Schema.Number),
});
export type MindDialView = typeof MindDialView.Type;

export const MindDialAct = Schema.Union([
  gameAct("mdSaid", { text: Schema.String }),
  gameAct("mdSwap"),
  gameAct("mdTurn", { pos: Schema.Number }),
  gameAct("mdLock"),
  gameAct("mdBet", { side: MdSide }),
  gameAct("mdReveal"),
  gameAct("pause"),
  gameAct("next"),
  gameAct("mdSkip"),
  gameAct("playAgain"),
]);
export type MindDialAct = typeof MindDialAct.Type;
