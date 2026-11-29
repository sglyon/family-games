// Agent Grid's slice of the socket protocol: what each screen sees, and what phones send.
import { Schema } from "effect";
import { ClockFields, gameAct } from "../../kit/protocol";

/** Who a card belongs to, when this screen may know: a team, nobody, or the Alarm. */
export const AgOwner = Schema.Union([Schema.Number, Schema.Literals(["none", "alarm"])]);

export const AgCard = Schema.Struct({
  id: Schema.Number,
  word: Schema.String,
  emoji: Schema.NullOr(Schema.String),
  /** Shown when the card is open, at the end of a round, and always to clue givers. */
  owner: Schema.NullOr(AgOwner),
  openedBy: Schema.NullOr(Schema.Number),
});
export type AgCard = typeof AgCard.Type;

export const AgClue = Schema.Struct({ team: Schema.Number, giver: Schema.String, word: Schema.String, count: Schema.Number, at: Schema.Number });

export const AgOpened = Schema.Struct({
  card: Schema.Number, team: Schema.Number, hit: Schema.Literals(["mine", "theirs", "none", "alarm"]), at: Schema.Number,
});

export const AgEnd = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("found"), team: Schema.Number, by: Schema.Number }),
  Schema.Struct({ kind: Schema.Literal("alarm"), team: Schema.Number, winner: Schema.NullOr(Schema.Number) }),
  Schema.Struct({ kind: Schema.Literal("empty") }),
]);

export const AgentGridView = Schema.Struct({
  kind: Schema.Literal("agentgrid"),
  phase: Schema.Literals(["clue", "guess", "roundOver", "gameOver"]),
  opts: Schema.Struct({
    deck: Schema.String, size: Schema.Number, rounds: Schema.Number, seconds: Schema.Number,
    alarm: Schema.Literals(["skip", "out"]), typed: Schema.Boolean,
  }),
  round: Schema.Number,
  cols: Schema.Number,
  cards: Schema.Array(AgCard),
  /** Teams in this round, in turn order. */
  teams: Schema.Array(Schema.Number),
  /** The team whose turn it is (during clue and guess). */
  turn: Schema.NullOr(Schema.Number),
  givers: Schema.Array(Schema.Struct({ team: Schema.Number, pid: Schema.NullOr(Schema.String) })),
  /** This screen is a clue giver's: it sees the key. */
  isGiver: Schema.Boolean,
  clue: Schema.NullOr(AgClue),
  guessesLeft: Schema.Number,
  pointed: Schema.NullOr(Schema.Number),
  /** Per team in the room: cards still to find this round. */
  left: Schema.Array(Schema.Number),
  skipping: Schema.Array(Schema.Number),
  out: Schema.Array(Schema.Number),
  last: Schema.NullOr(AgOpened),
  clues: Schema.Number,
  end: Schema.NullOr(AgEnd),
  /** Rounds won, per team in the room. */
  wins: Schema.Array(Schema.Number),
  finalRound: Schema.Boolean,
  winners: Schema.Array(Schema.Number),
  ...ClockFields,
});
export type AgentGridView = typeof AgentGridView.Type;

export const AgentGridAct = Schema.Union([
  gameAct("agClue", { word: Schema.String, count: Schema.Number }),
  gameAct("agTap", { card: Schema.Number }),
  gameAct("agStop"),
  gameAct("pause"),
  gameAct("agSkipGiver"),
  gameAct("next"),
  gameAct("playAgain"),
]);
export type AgentGridAct = typeof AgentGridAct.Type;
