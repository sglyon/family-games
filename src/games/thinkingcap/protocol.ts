// Thinking Cap's slice of the socket protocol: what each screen sees, and what phones send.
import { Schema } from "effect";

export const CardView = Schema.Struct({ id: Schema.String, emoji: Schema.String, word: Schema.String });
export type CardView = typeof CardView.Type;

export const Verdict = Schema.Literals(["got", "pass"]);

export const MarkView = Schema.Struct({ emoji: Schema.String, word: Schema.String, verdict: Verdict, at: Schema.Number });
export type MarkView = typeof MarkView.Type;

export const ThinkingCapPhase = Schema.Literals(["ready", "turn", "turnEnd", "gameOver"]);

export const ThinkingCapView = Schema.Struct({
  kind: Schema.Literal("thinkingcap"),
  phase: ThinkingCapPhase,
  opts: Schema.Struct({ turnSeconds: Schema.Number, turnsPerTeam: Schema.Number, deck: Schema.String }),
  deck: Schema.Struct({ name: Schema.String, emoji: Schema.String }),
  totals: Schema.Array(Schema.Number), // per team in the room
  turnsTaken: Schema.Array(Schema.Number),
  teamTurn: Schema.Number,
  guesser: Schema.NullOr(Schema.String),
  isGuesser: Schema.Boolean,
  canJudge: Schema.Boolean, // may mark cards right now (guesser, their team, or the helper)
  startsAt: Schema.NullOr(Schema.Number),
  deadline: Schema.NullOr(Schema.Number),
  pausedLeft: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  // The card faces out from the guesser's forehead: every phone gets it, the TV never does
  // (the guesser can see the TV).
  card: Schema.NullOr(CardView),
  marks: Schema.Array(MarkView),
  lastEnd: Schema.NullOr(Schema.Literals(["time", "host"])),
  finalTurn: Schema.Boolean,
  winners: Schema.Array(Schema.Number),
});
export type ThinkingCapView = typeof ThinkingCapView.Type;

const act = <A extends string, F extends Schema.Struct.Fields = {}>(a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal("game"), a: Schema.Literal(a), ...(fields ?? ({} as F)) });

export const ThinkingCapAct = Schema.Union([
  act("startTurn"),
  act("mark", { card: Schema.String, verdict: Verdict }),
  act("undo"),
  act("pause"),
  act("endTurn"),
  act("nextTurn"),
  act("skipGuesser"),
  act("playAgain"),
]);
export type ThinkingCapAct = typeof ThinkingCapAct.Type;
