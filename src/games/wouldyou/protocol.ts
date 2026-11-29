// Would You Rather's slice of the socket protocol. The view is built per socket: during answering
// nobody (not even the TV) sees anyone else's pick or call, only who is in.
import { Schema } from "effect";
import { gameAct, Standing } from "../../kit/protocol";

export const WyrSide = Schema.Literals(["a", "b"]);
const Face = Schema.Struct({ text: Schema.String, emoji: Schema.String });

export const WouldYouView = Schema.Struct({
  kind: Schema.Literal("wouldyou"),
  phase: Schema.Literals(["pick", "reveal", "gameOver"]),
  round: Schema.Number,
  rounds: Schema.Number,
  readAloud: Schema.Boolean,
  a: Face,
  b: Face,
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String), // who is in (pick and call), not what they said
  me: Schema.Struct({ seated: Schema.Boolean, pick: Schema.NullOr(WyrSide), call: Schema.NullOr(WyrSide) }),
  result: Schema.NullOr(
    Schema.Struct({
      a: Schema.Array(Schema.String),
      b: Schema.Array(Schema.String),
      most: Schema.NullOr(WyrSide),
      right: Schema.Array(Schema.String),
      deltas: Schema.Record(Schema.String, Schema.Number),
    }),
  ),
  standings: Schema.Array(Standing),
});
export type WouldYouView = typeof WouldYouView.Type;

export const WouldYouAct = Schema.Union([
  gameAct("wyrPick", { side: WyrSide }),
  gameAct("wyrCall", { side: WyrSide }),
  gameAct("wyrReveal"),
  gameAct("wyrSkip"),
  gameAct("wyrNext"),
  gameAct("wyrAgain"),
]);
export type WouldYouAct = typeof WouldYouAct.Type;
