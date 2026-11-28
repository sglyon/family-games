// The Name Game's slice of the socket protocol.
import { Schema } from "effect";
import { ClockFields, gameAct, Slip } from "../../kit/protocol";
import { teamTurnActs } from "../team-turn-acts";

const SlipWithId = Schema.Struct({ id: Schema.String, text: Schema.String, emoji: Schema.optional(Schema.String) });

export const NameGamePhase = Schema.Literals(["submit", "ready", "turn", "turnEnd", "roundEnd", "gameOver"]);
export type NameGamePhase = typeof NameGamePhase.Type;

export const NameGameView = Schema.Struct({
  kind: Schema.Literal("namegame"),
  phase: NameGamePhase,
  opts: Schema.Struct({ namesPerPlayer: Schema.Number, turnSeconds: Schema.Number, skips: Schema.Boolean, pictureOnly: Schema.Boolean }),
  round: Schema.Number,
  rounds: Schema.Array(Schema.Struct({ name: Schema.String, emoji: Schema.String, rule: Schema.String })),
  scores: Schema.Array(Schema.Array(Schema.Number)),
  totals: Schema.Array(Schema.Number),
  teamTurn: Schema.Number,
  giver: Schema.NullOr(Schema.String),
  isGiver: Schema.Boolean,
  controller: Schema.Boolean,
  ...ClockFields,
  hatCount: Schema.Number,
  totalCards: Schema.Number,
  submittedBy: Schema.Record(Schema.String, Schema.Number),
  myCards: Schema.Array(SlipWithId),
  card: Schema.NullOr(SlipWithId),
  turnGotCount: Schema.Number,
  turnGot: Schema.Array(Slip),
  lastEnd: Schema.NullOr(Schema.Literals(["time", "hatEmpty", "host"])),
  canSkip: Schema.Boolean,
});
export type NameGameView = typeof NameGameView.Type;

export const nameGameOnlyActs = [
  gameAct("submit", { text: Schema.optional(Schema.String), random: Schema.optional(Schema.Boolean) }),
  gameAct("unsubmit", { id: Schema.String }),
  gameAct("fillRandom"),
  gameAct("beginPlay"),
  gameAct("nextRound"),
] as const;

export const NameGameAct = Schema.Union([...teamTurnActs, ...nameGameOnlyActs]);
export type NameGameAct = typeof NameGameAct.Type;
