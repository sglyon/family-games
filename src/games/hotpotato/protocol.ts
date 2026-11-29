// Hot Potato's slice of the socket protocol. The fuse itself never goes on the wire, only how hot
// the potato is. The holder's tiles go to the TV (so the room can shout hints) and to the holder's
// phone; which tile is right stays on the server.
import { Schema } from "effect";
import { ClockFields, gameAct, Standing } from "../../kit/protocol";

export const PotatoPhase = Schema.Literals(["ready", "live", "boom", "gameOver"]);

export const PotatoRound = Schema.Struct({
  n: Schema.Number,
  kind: Schema.Literals(["tap", "say"]),
  emoji: Schema.String,
  /** "Animals", or the say prompt ("an animal sound"). */
  label: Schema.String,
  /** What the TV reads and prints: "Tap an animal!" or "Say an animal sound!". */
  line: Schema.String,
});
export type PotatoRound = typeof PotatoRound.Type;

export const PotatoTile = Schema.Struct({ text: Schema.String, emoji: Schema.String, wrong: Schema.Boolean });
export type PotatoTile = typeof PotatoTile.Type;

export const PotatoTask = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("tap"), tiles: Schema.Array(PotatoTile) }),
  Schema.Struct({ kind: Schema.Literal("say"), ready: Schema.Boolean }),
]);
export type PotatoTask = typeof PotatoTask.Type;

export const HotPotatoView = Schema.Struct({
  kind: Schema.Literal("hotpotato"),
  phase: PotatoPhase,
  rules: Schema.Struct({
    mode: Schema.Literals(["rounds", "out"]),
    rounds: Schema.Number,
    fuse: Schema.Literals(["short", "medium", "long"]),
    tasks: Schema.Literals(["pictures", "say", "mix"]),
    pass: Schema.Literals(["anyone", "next"]),
    hard: Schema.Boolean,
    readAloud: Schema.Boolean,
  }),
  round: Schema.NullOr(PotatoRound),
  /** The ready countdown and the pause after a pop (never the fuse). */
  ...ClockFields,
  paused: Schema.Boolean,
  /** 0 when nothing burns, then 1 warm, 2 hot, 3 about to pop. */
  heat: Schema.Number,
  holder: Schema.NullOr(Schema.String),
  from: Schema.NullOr(Schema.String),
  /** The holder's task: on the TV and the holder's phone only. */
  task: Schema.NullOr(PotatoTask),
  /** The holder did their task and can throw. */
  armed: Schema.Boolean,
  /** A wrong tap has the tiles locked for a moment. */
  locked: Schema.Boolean,
  /** How many throws this round. */
  throws: Schema.Number,
  seated: Schema.Array(Schema.String),
  out: Schema.Array(Schema.String),
  burns: Schema.Record(Schema.String, Schema.Number),
  passes: Schema.Record(Schema.String, Schema.Number),
  popped: Schema.NullOr(Schema.String),
  standings: Schema.Array(Standing),
  winners: Schema.Array(Schema.String),
  me: Schema.Struct({
    seated: Schema.Boolean,
    out: Schema.Boolean,
    /** The potato is on this phone (me, or a guest I carry). */
    hot: Schema.Boolean,
    /** Who I can throw to, once armed (empty in "next player" mode). */
    targets: Schema.Array(Schema.String),
  }),
});
export type HotPotatoView = typeof HotPotatoView.Type;

export const HotPotatoAct = Schema.Union([
  gameAct("potatoTap", { i: Schema.Number }),
  gameAct("potatoSaid"),
  gameAct("potatoThrow", { to: Schema.NullOr(Schema.String) }),
  gameAct("pause"),
  gameAct("playAgain"),
]);
export type HotPotatoAct = typeof HotPotatoAct.Type;
