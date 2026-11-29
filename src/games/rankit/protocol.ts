// Rank It's slice of the socket protocol. The view is built per socket: while ranking, each phone
// sees only its own order and the TV sees only who has locked in. The ranker's order (the answer)
// reaches nobody before the reveal.
import { Schema } from "effect";
import { gameAct, Slip, Standing } from "../../kit/protocol";

const Order = Schema.Array(Schema.Number);

export const RankItView = Schema.Struct({
  kind: Schema.Literal("rankit"),
  mode: Schema.Literals(["guess", "crowd"]),
  phase: Schema.Literals(["rank", "reveal", "gameOver"]),
  round: Schema.Number,
  rounds: Schema.Number,
  readAloud: Schema.Boolean,
  topic: Schema.Struct({ emoji: Schema.String, title: Schema.String, hi: Schema.String, lo: Schema.String }),
  items: Schema.Array(Slip),
  ranker: Schema.NullOr(Schema.String),
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String), // who has locked in, not what they said
  me: Schema.Struct({ seated: Schema.Boolean, draft: Order, locked: Schema.Boolean }),
  result: Schema.NullOr(
    Schema.Struct({
      answer: Schema.NullOr(Order),
      avg: Schema.NullOr(Schema.Array(Schema.Number)),
      spotHits: Schema.Array(Schema.Array(Schema.String)),
      /** Only the viewer's own row on a phone; everyone's on the TV. */
      rows: Schema.Record(Schema.String, Schema.Struct({ hits: Schema.Array(Schema.Boolean), points: Schema.Number })),
      best: Schema.Array(Schema.String),
      deltas: Schema.Record(Schema.String, Schema.Number),
    }),
  ),
  standings: Schema.Array(Standing),
});
export type RankItView = typeof RankItView.Type;

export const RankItAct = Schema.Union([
  gameAct("rkTap", { item: Schema.Number, put: Schema.optional(Schema.Boolean) }),
  gameAct("rkClear"),
  gameAct("rkLock"),
  gameAct("rkShow"),
  gameAct("rkSwap"),
  gameAct("rkPass"),
  gameAct("rkNext"),
  gameAct("rkAgain"),
]);
export type RankItAct = typeof RankItAct.Type;
