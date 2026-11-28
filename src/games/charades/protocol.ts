// Charades' slice of the socket protocol.
import { Schema } from "effect";
import { ClockFields, Slip } from "../../kit/protocol";
import { TeamTurnAct } from "../team-turn-acts";

export const CharadesCat = Schema.Literals(["animal", "action", "person", "thing", "sport"]);
export type CharadesCat = typeof CharadesCat.Type;
const CharadesCard = Schema.Struct({ id: Schema.String, text: Schema.String, emoji: Schema.String, cat: CharadesCat });

export const CharadesOpts = Schema.Struct({
  turnSeconds: Schema.Number,
  rounds: Schema.Number,
  skips: Schema.Boolean,
  deck: Schema.Literals(["easy", "mix", "hard"]),
  showCategory: Schema.Boolean,
});
export type CharadesOpts = typeof CharadesOpts.Type;

export const CharadesPhase = Schema.Literals(["ready", "turn", "turnEnd", "gameOver"]);
export type CharadesPhase = typeof CharadesPhase.Type;

export const CharadesView = Schema.Struct({
  kind: Schema.Literal("charades"),
  phase: CharadesPhase,
  opts: CharadesOpts,
  round: Schema.Number, // 0-based; every team acts once per round
  turnInRound: Schema.Number,
  teamsInRound: Schema.Number,
  isLastTurn: Schema.Boolean,
  totals: Schema.Array(Schema.Number),
  teamTurn: Schema.Number,
  giver: Schema.NullOr(Schema.String),
  isGiver: Schema.Boolean,
  controller: Schema.Boolean,
  ...ClockFields,
  card: Schema.NullOr(CharadesCard), // the actor's phone only
  category: Schema.NullOr(CharadesCat), // everyone, during a turn, when showCategory is on
  turnGotCount: Schema.Number,
  turnGot: Schema.Array(Slip), // guessed cards are public: they drop onto the TV as they're got
  turnPassed: Schema.Array(Slip), // shown once the turn is over
  lastEnd: Schema.NullOr(Schema.Literals(["time", "host"])),
  canSkip: Schema.Boolean,
});
export type CharadesView = typeof CharadesView.Type;

export const CharadesAct = TeamTurnAct;
export type CharadesAct = TeamTurnAct;
