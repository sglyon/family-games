// The Royal Kitchen on the wire: what one screen may see, and what a phone can ask for.
// The view is built per socket on the server. Roles, hands, pantry peeks and taste tests are
// simply absent unless this viewer is allowed to know them; the TV never gets any of them
// before the game is over.
import { Schema } from "effect";
import { gameAct } from "../../kit/protocol";

export const RkRole = Schema.Literals(["cook", "goblin", "king"]);
export type RkRole = typeof RkRole.Type;
export const RkSide = Schema.Literals(["cooks", "goblins"]);
export type RkSide = typeof RkSide.Type;
export const RkCard = Schema.Literals(["yummy", "yucky"]);
export type RkCard = typeof RkCard.Type;
export const RkPower = Schema.Literals(["peek", "taste", "pick", "kick"]);
export type RkPower = typeof RkPower.Type;
export const RkPhase = Schema.Literals(["deal", "nominate", "vote", "voteResult", "chefDraw", "sousPick", "served", "power", "over"]);
export type RkPhase = typeof RkPhase.Type;
export const RkHow = Schema.Literals(["yummy", "yucky", "kingKicked", "kingCrowned", "kingLeft"]);
export type RkHow = typeof RkHow.Type;

export const RkNote = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("peek"), round: Schema.Number, cards: Schema.Array(RkCard) }),
  Schema.Struct({ kind: Schema.Literal("taste"), round: Schema.Number, target: Schema.String, side: RkSide }),
]);
export type RkNote = typeof RkNote.Type;

/** Everything private to one seat. Never sent to the TV or to anyone else. */
export const RkMe = Schema.Struct({
  seated: Schema.Boolean,
  in: Schema.Boolean,
  role: Schema.NullOr(RkRole),
  /** The other goblins and the King, as far as this seat knows (goblins; the King in small kitchens). */
  mates: Schema.Array(Schema.Struct({ pid: Schema.String, role: RkRole })),
  /** My cards, while I'm cooking. */
  hand: Schema.Array(RkCard),
  /** What I've found out with powers. */
  notes: Schema.Array(RkNote),
  myVote: Schema.NullOr(Schema.Boolean),
  /** Who I may tap right now (Sous Chef choices, power targets). */
  choices: Schema.Array(Schema.String),
});
export type RkMe = typeof RkMe.Type;

export const KitchenView = Schema.Struct({
  kind: Schema.Literal("kitchen"),
  phase: RkPhase,
  round: Schema.Number,
  powersOn: Schema.Boolean,
  seated: Schema.Array(Schema.String),
  out: Schema.Record(Schema.String, Schema.Literals(["kicked", "left"])),
  seen: Schema.Array(Schema.String),
  /** What's in the deal, which everyone may know. */
  goblins: Schema.Number,
  kingKnows: Schema.Boolean,
  head: Schema.String,
  sous: Schema.NullOr(Schema.String),
  lastHead: Schema.NullOr(Schema.String),
  lastSous: Schema.NullOr(Schema.String),
  nextHead: Schema.NullOr(Schema.String),
  /** Who has voted (not how) while the vote is open. */
  voted: Schema.Array(Schema.String),
  lastVote: Schema.NullOr(Schema.Struct({
    head: Schema.String,
    sous: Schema.String,
    ballots: Schema.Record(Schema.String, Schema.Boolean),
    passed: Schema.Boolean,
  })),
  chaos: Schema.Number,
  yummy: Schema.Number,
  yucky: Schema.Number,
  pantry: Schema.Number,
  bin: Schema.Number,
  board: Schema.Array(Schema.NullOr(RkPower)),
  served: Schema.NullOr(Schema.Struct({ card: RkCard, by: Schema.Literals(["chefs", "chaos"]), power: Schema.NullOr(RkPower) })),
  power: Schema.NullOr(Schema.Struct({ kind: RkPower, target: Schema.NullOr(Schema.String) })),
  notKing: Schema.Array(Schema.String),
  autoAt: Schema.NullOr(Schema.Number),
  winner: Schema.NullOr(Schema.Struct({ side: RkSide, how: RkHow })),
  /** Every card, once the game is over. */
  reveal: Schema.NullOr(Schema.Record(Schema.String, RkRole)),
  me: RkMe,
});
export type KitchenView = typeof KitchenView.Type;

const act = gameAct;

export const KitchenAct = Schema.Union([
  act("rkSeen"),
  act("rkNominate", { pid: Schema.String }),
  act("rkVote", { yes: Schema.Boolean }),
  act("rkChefToss", { card: Schema.Number }),
  act("rkSousToss", { card: Schema.Number }),
  act("rkPower", { pid: Schema.String }),
  act("rkPowerDone"),
  act("rkNext"),
  act("rkAgain"),
]);
export type KitchenAct = typeof KitchenAct.Type;
