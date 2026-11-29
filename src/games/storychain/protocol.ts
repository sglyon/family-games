// Story Chain's slice of the socket protocol. The view is built per socket: while writing, nobody
// sees any line except the writer holding a story, who sees only the line before theirs. Stories
// reach the screens one at a time as the TV reads them.
import { Schema } from "effect";
import { gameAct } from "../../kit/protocol";

export const StoryChainPhase = Schema.Literals(["write", "read", "vote", "end"]);
export type StoryChainPhase = typeof StoryChainPhase.Type;

export const StoryPlace = Schema.Literals(["start", "middle", "end"]);

/** A story's progress, with no words in it (safe for every screen while writing). */
export const StoryTrack = Schema.Struct({
  id: Schema.Number,
  writers: Schema.Array(Schema.String),
  length: Schema.Number,
  written: Schema.Number,
  turn: Schema.NullOr(Schema.String),
  deadline: Schema.NullOr(Schema.Number),
  pausedLeft: Schema.NullOr(Schema.Number),
});
export type StoryTrack = typeof StoryTrack.Type;

export const StoryLine = Schema.Struct({ by: Schema.String, text: Schema.String, auto: Schema.Boolean });
export type StoryLine = typeof StoryLine.Type;

/** A finished story, once the TV has started reading it. */
export const StoryText = Schema.Struct({
  id: Schema.Number,
  writers: Schema.Array(Schema.String),
  lines: Schema.Array(StoryLine),
});
export type StoryText = typeof StoryText.Type;

export const StoryChainView = Schema.Struct({
  kind: Schema.Literal("storychain"),
  phase: StoryChainPhase,
  readAloud: Schema.Boolean,
  turnMs: Schema.Number,
  tracks: Schema.Array(StoryTrack),
  /** Stories the TV has read or is reading (all of them from the vote on). */
  told: Schema.Array(StoryText),
  /** While reading: which story is on show, and when each of its lines appears. */
  show: Schema.NullOr(Schema.Struct({ id: Schema.Number, of: Schema.Number, at: Schema.Number, times: Schema.Array(Schema.Number), endsAt: Schema.Number })),
  voters: Schema.Array(Schema.String),
  voted: Schema.Array(Schema.String), // who has voted, not for what
  /** The clock the client counts down to: your turn's (or the soonest) while writing, the end of the
   *  reading, the vote's. Also what keeps the client's clock ticking. */
  deadline: Schema.NullOr(Schema.Number),
  votes: Schema.Record(Schema.String, Schema.Number), // story id -> votes, at the end only
  funniest: Schema.Array(Schema.Number),
  // ---- this viewer only ----
  me: Schema.Struct({
    story: Schema.NullOr(Schema.Number),
    /** Holding a story right now: what kind of line it needs and the one line they may see. */
    writing: Schema.NullOr(
      Schema.Struct({
        story: Schema.Number,
        place: StoryPlace,
        line: Schema.Number, // 1-based line number being written
        of: Schema.Number,
        prev: Schema.NullOr(Schema.String),
        sparks: Schema.Array(Schema.String),
        deadline: Schema.NullOr(Schema.Number),
        pausedLeft: Schema.NullOr(Schema.Number),
      }),
    ),
    upIn: Schema.NullOr(Schema.Number), // turns until it's mine again
    wrote: Schema.Number, // lines I've written
    vote: Schema.NullOr(Schema.Number),
  }),
});
export type StoryChainView = typeof StoryChainView.Type;

export const StoryChainAct = Schema.Union([
  gameAct("scLine", { text: Schema.String }),
  gameAct("scSkip", { story: Schema.Number }),
  gameAct("scNext"),
  gameAct("scAgain"),
  gameAct("scVote", { story: Schema.Number }),
  gameAct("scCloseVote"),
  gameAct("scPlayAgain"),
]);
export type StoryChainAct = typeof StoryChainAct.Type;
