// Freeze Dance's slice of the socket protocol. Only the TV learns when the music will stop
// (`song.stopAt`), so it can cut the music on the dot; phones see one unchanging "dance" screen
// until the stop has been judged, so a phone never gives the stop away.
import { Schema } from "effect";
import { gameAct, Standing } from "../../kit/protocol";

export const FreezePhase = Schema.Literals(["ready", "dance", "result", "gameOver"]);
export const FreezeMiss = Schema.Literals(["early", "slow", "judged"]);
export type FreezeMiss = typeof FreezeMiss.Type;

export const FreezeSongView = Schema.Struct({
  n: Schema.Number,
  track: Schema.Number,
  tempo: Schema.Number,
  startAt: Schema.Number,
  stopAt: Schema.Number,
  windowMs: Schema.Number,
});
export type FreezeSongView = typeof FreezeSongView.Type;

export const FreezeView = Schema.Struct({
  kind: Schema.Literal("freeze"),
  phase: FreezePhase,
  rules: Schema.Struct({
    mode: Schema.Literals(["phones", "judge"]),
    pace: Schema.Literals(["gentle", "normal", "fast"]),
    cut: Schema.Literals(["auto", "one", "few"]),
    lives: Schema.Number,
    readAloud: Schema.Boolean,
  }),
  /** The song number (0 before the first). */
  n: Schema.Number,
  /** The TV's song, with its secret stop time. Null on phones. */
  song: Schema.NullOr(FreezeSongView),
  /** Phase clock (countdown, result pause): server ms, or null. */
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  seated: Schema.Array(Schema.String),
  lives: Schema.Record(Schema.String, Schema.Number),
  /** Players still in at the start of this song. */
  dancing: Schema.Array(Schema.String),
  /** Kids without phones (and everyone, in judge mode): the grown-up decides on them. */
  judged: Schema.Array(Schema.String),
  /** Who has frozen this song (TV only, live). */
  frozen: Schema.Array(Schema.String),
  /** This song's misses, once judged. */
  misses: Schema.Record(Schema.String, FreezeMiss),
  /** Fair freezes, fastest first, in ms after the stop (once judged). */
  reactions: Schema.Array(Schema.Struct({ pid: Schema.String, ms: Schema.Number })),
  /** Everyone moved too soon: the song plays again. */
  redo: Schema.Boolean,
  /** The result is waiting for the judge's "Next song". */
  waitingOnJudge: Schema.Boolean,
  standings: Schema.Array(Standing),
  winners: Schema.Array(Schema.String),
  me: Schema.Struct({
    seated: Schema.Boolean,
    lives: Schema.Number,
    /** I'm a kid on someone else's phone (or it's judge mode): no button, the judge watches. */
    judged: Schema.Boolean,
    frozen: Schema.Boolean,
  }),
});
export type FreezeView = typeof FreezeView.Type;

export const FreezeAct = Schema.Union([
  /** `sentAt` is stamped by the phone's socket layer with its synced server-clock time of the tap. */
  gameAct("freezeTap", { sentAt: Schema.optional(Schema.Number) }),
  gameAct("freezeMark", { pid: Schema.String }),
  gameAct("freezeNext"),
  gameAct("playAgain"),
]);
export type FreezeAct = typeof FreezeAct.Type;
