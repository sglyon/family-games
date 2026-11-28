// Schema helpers for a game's slice of the socket protocol. Imported by the client too, so keep
// this file free of server-only code.
import { Schema } from "effect";

/** One in-game action on the wire: `{ t: "act", scope: "game", a, ...fields }`. */
export const gameAct = <A extends string, F extends Schema.Struct.Fields = {}>(a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal("game"), a: Schema.Literal(a), ...(fields ?? ({} as F)) });

/** A pausable turn clock as clients see it (they count down locally from the server's deadline). */
export const ClockFields = {
  deadline: Schema.NullOr(Schema.Number),
  pausedLeft: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
};

/** One row of a per-player scoreboard, best first; ties share a place. */
export const Standing = Schema.Struct({ pid: Schema.String, score: Schema.Number, place: Schema.Number });

/** A card or answer shown as words with an optional picture. */
export const Slip = Schema.Struct({ text: Schema.String, emoji: Schema.optional(Schema.String) });
