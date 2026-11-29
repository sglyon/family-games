// Photo Hunt's slice of the socket protocol. Photos travel as ids only; the image bytes are served
// over HTTP by the room (`photoUrl`), and only for photos the game still uses.
import { Schema } from "effect";
import { gameAct, Slip, Standing } from "../../kit/protocol";

/** A photo as a screen sees it. `by` (player id or "team:<n>") stays null until the results,
 *  except on the photographer's own phone. */
export const PhotoCard = Schema.Struct({
  id: Schema.String,
  by: Schema.NullOr(Schema.String),
  mine: Schema.Boolean,
  votes: Schema.NullOr(Schema.Number),
  best: Schema.Boolean,
});
export type PhotoCard = typeof PhotoCard.Type;

export const PhotoHuntView = Schema.Struct({
  kind: Schema.Literal("photohunt"),
  phase: Schema.Literals(["hunt", "show", "vote", "results", "over"]),
  round: Schema.Number,
  rounds: Schema.Number,
  teams: Schema.Boolean,
  challenge: Slip,
  deadline: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  /** Gallery: when it started and how long each photo stays up (screens flip locally). */
  showAt: Schema.NullOr(Schema.Number),
  showMs: Schema.Number,
  /** Hunt: who must hand in a photo (entrants) and who has. Vote: who votes and who has. */
  seated: Schema.Array(Schema.String),
  done: Schema.Array(Schema.String),
  photos: Schema.Array(PhotoCard),
  hiddenCount: Schema.Number,
  me: Schema.Struct({
    entrant: Schema.NullOr(Schema.String),
    seated: Schema.Boolean,
    photo: Schema.NullOr(Schema.String), // my (or my team's) photo this round
    snapper: Schema.NullOr(Schema.String), // who took it
    vote: Schema.NullOr(Schema.String),
  }),
  deltas: Schema.Record(Schema.String, Schema.Number),
  standings: Schema.Array(Standing), // pid is the entrant
  best: Schema.Array(Schema.Struct({ id: Schema.String, by: Schema.String, round: Schema.Number, challenge: Slip, votes: Schema.Number })),
});
export type PhotoHuntView = typeof PhotoHuntView.Type;

/** A photo is sent as base64 JPEG, already shrunk on the phone. */
export const MAX_PHOTO_BYTES = 600_000;
export const PHOTO_EDGE = 1024; // longest side, px

export const PhotoHuntAct = Schema.Union([
  gameAct("phSnap", { jpeg: Schema.String }),
  gameAct("phVote", { photo: Schema.String }),
  gameAct("phHide", { photo: Schema.String }),
  gameAct("phStop"),
  gameAct("phVoteNow"),
  gameAct("phReveal"),
  gameAct("phNewChallenge"),
  gameAct("phNext"),
  gameAct("phAgain"),
]);
export type PhotoHuntAct = typeof PhotoHuntAct.Type;

/** Where a screen loads a photo from. */
export const photoUrl = (code: string, id: string) => `/api/photo/${code}/${id}`;
