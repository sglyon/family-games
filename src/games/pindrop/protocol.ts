// Pin Drop's slice of the socket protocol. The view is built per socket: while pinning, each phone
// sees only its own pin and the TV sees only who has locked in. Where the place really is reaches
// nobody before the reveal.
import { Schema } from "effect";
import { gameAct, Standing } from "../../kit/protocol";

export const LonLat = Schema.Tuple([Schema.Number, Schema.Number]);
export const Level = Schema.Literals(["continents", "states", "countries", "uscities", "cities"]);

export const Row = Schema.Struct({
  at: LonLat,
  /** Kilometers off: 0 inside the borders. */
  km: Schema.Number,
  points: Schema.Number,
});

export const PinDropView = Schema.Struct({
  kind: Schema.Literal("pindrop"),
  phase: Schema.Literals(["pin", "reveal", "gameOver"]),
  round: Schema.Number,
  rounds: Schema.Number,
  climb: Schema.Boolean, // the levels get harder as the game goes on
  level: Level,
  /** What this round's points are multiplied by. */
  times: Schema.Number,
  map: Schema.Literals(["world", "us"]),
  borders: Schema.Boolean,
  readAloud: Schema.Boolean,
  place: Schema.Struct({ id: Schema.String, name: Schema.String, where: Schema.optional(Schema.String), emoji: Schema.optional(Schema.String) }),
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String), // who has locked in, not where
  me: Schema.Struct({ seated: Schema.Boolean, pin: Schema.NullOr(LonLat), locked: Schema.Boolean }),
  result: Schema.NullOr(
    Schema.Struct({
      target: Schema.Struct({
        at: Schema.optional(LonLat),
        shapes: Schema.optional(Schema.Array(Schema.String)),
        russia: Schema.optional(Schema.Literals(["west", "east"])),
        ocean: Schema.optional(Schema.Literals(["pacific", "atlantic", "indian", "arctic", "southern"])),
      }),
      /** Everyone's pin on the TV; a phone gets only its own. */
      rows: Schema.Record(Schema.String, Row),
      best: Schema.Array(Schema.String),
    }),
  ),
  standings: Schema.Array(Standing),
});
export type PinDropView = typeof PinDropView.Type;

export const PinDropAct = Schema.Union([
  gameAct("pdPin", { at: LonLat }),
  gameAct("pdLock"),
  gameAct("pdMove"),
  gameAct("pdShow"),
  gameAct("pdSkip"),
  gameAct("pdNext"),
  gameAct("pdAgain"),
]);
export type PinDropAct = typeof PinDropAct.Type;
