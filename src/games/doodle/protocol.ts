// Doodle Relay's slice of the socket protocol: the per-viewer view the room sends,
// and the actions a phone or the host may send. Shared by the room DO and the client.
import { Schema } from "effect";
import { gameAct } from "../../kit/protocol";

// ---------- value objects ----------

/** Pad coordinates run 0..SKETCH_SIZE on both axes (the pad is square). */
export const SKETCH_SIZE = 500;
/** Strokes store an index into this list, so add new colors at the end: moving one would
 *  recolor saved drawings and drawings from phones still running an older app. */
export const PALETTE = ["#3b2314", "#c8372d", "#e2572b", "#f6c63c", "#7a9a2a", "#2f8f83", "#3a6fb0", "#ff5fa2", "#fff6df", "#935a2b"] as const;
/** Stored by index too: same rule. */
export const WIDTHS = [7, 16, 34] as const;
export const MAX_STROKES = 400;
export const MAX_SKETCH_CHARS = 24_000;

/** One pen stroke: palette index, width index, and SVG path data made of integer
 *  points ("M12 40L13 44L20 51"). Path data renders directly on the TV as SVG. */
export const Stroke = Schema.Struct({
  c: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: PALETTE.length - 1 })),
  w: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: WIDTHS.length - 1 })),
  d: Schema.String.check(Schema.isPattern(/^M\d{1,3} \d{1,3}(L\d{1,3} \d{1,3}){0,1500}$/)),
});
export type Stroke = typeof Stroke.Type;

/** What a drawing sits on when nobody picked a paper color. */
export const PLAIN_PAPER = "#ffffff";

/** `bg` is the paper color, a palette index like a stroke's. It is optional because plain paper has
 *  none, nor do drawings from before it existed; older installed apps drop it and show plain paper. */
export const Sketch = Schema.Struct({
  bg: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: PALETTE.length - 1 }))),
  strokes: Schema.Array(Stroke).check(Schema.isMaxLength(MAX_STROKES)),
});
export type Sketch = typeof Sketch.Type;
export const paperOf = (sk: Pick<Sketch, "bg">): string => (sk.bg === undefined ? PLAIN_PAPER : PALETTE[sk.bg]);

/** Words to draw: a starter card, or what someone guessed. */
export const Words = Schema.Struct({ text: Schema.String, emoji: Schema.optional(Schema.String) });
export type Words = typeof Words.Type;

export const REACTIONS = ["laugh", "love", "wow"] as const;
export const Reaction = Schema.Literals(REACTIONS);
export type Reaction = typeof Reaction.Type;
export const Reactions = Schema.Struct({ laugh: Schema.Number, love: Schema.Number, wow: Schema.Number });
export type Reactions = typeof Reactions.Type;

export const PageView = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("sketch"), by: Schema.String, sketch: Schema.NullOr(Sketch), reactions: Reactions }),
  Schema.Struct({ kind: Schema.Literal("guess"), by: Schema.String, words: Words, auto: Schema.Boolean, reactions: Reactions }),
]);
export type PageView = typeof PageView.Type;

// ---------- the view ----------

export const Pace = Schema.Literals(["quick", "normal", "relaxed", "off"]);
export type Pace = typeof Pace.Type;
export const StarterDeck = Schema.Literals(["simple", "silly"]);
export type StarterDeck = typeof StarterDeck.Type;

export const Passing = Schema.Literals(["circle", "mixed"]);
export type Passing = typeof Passing.Type;

/** `crewSize` is the pages in every book. It keeps its first name (books once stopped when they had
 *  been around a crew this big) because installed apps and saved rooms still use it.
 *  `passing` is optional: games saved before it existed have none, and pass in a circle. */
export const DoodleOpts = Schema.Struct({ pace: Pace, crewSize: Schema.Number, starters: StarterDeck, passing: Schema.optional(Passing) });
export type DoodleOpts = typeof DoodleOpts.Type;

/** Who has handed in their page this step (shown as pawns on the TV). */
export const CrewView = Schema.Struct({ members: Schema.Array(Schema.Struct({ pid: Schema.String, done: Schema.Boolean })) });

const common = {
  kind: Schema.Literal("doodle"),
  opts: DoodleOpts,
  crews: Schema.Array(CrewView),
  controller: Schema.Boolean,
  /** false for someone who joined mid-game: they sit this one out. */
  playing: Schema.Boolean,
};

export const Task = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("sketch"), book: Schema.String, page: Schema.Number, words: Words }),
  Schema.Struct({ kind: Schema.Literal("guess"), book: Schema.String, page: Schema.Number, sketch: Schema.NullOr(Sketch) }),
]);
export type Task = typeof Task.Type;

export const DoodlePick = Schema.Struct({
  ...common,
  phase: Schema.Literal("pick"),
  choices: Schema.Array(Words),
  picked: Schema.NullOr(Words),
});

export const DoodlePlay = Schema.Struct({
  ...common,
  phase: Schema.Literal("play"),
  step: Schema.Number, // 0-based
  steps: Schema.Number,
  stepKind: Schema.Literals(["sketch", "guess"]),
  deadline: Schema.NullOr(Schema.Number),
  stepMs: Schema.NullOr(Schema.Number), // full length of this step, for the spinner
  task: Schema.NullOr(Task), // null once handed in, or when sitting out
});

export const BookView = Schema.Struct({
  id: Schema.String,
  owner: Schema.String,
  starter: Words,
  from: Schema.Number, // index of pages[0] (phones only get the page on show)
  pages: Schema.Array(PageView), // revealed so far
  shown: Schema.Number, // index of the page on show; -1 = the starter card
  total: Schema.Number, // pages in the book
});
export type BookView = typeof BookView.Type;

export const DoodleReveal = Schema.Struct({
  ...common,
  phase: Schema.Literal("reveal"),
  bookIndex: Schema.Number,
  bookCount: Schema.Number,
  book: BookView,
  /** this phone's part in the book on show */
  myPage: Schema.NullOr(Schema.Number),
  reactionsLeft: Schema.Number,
});

export const Favorite = Schema.Struct({ owner: Schema.String, starter: Words, page: PageView });
export type Favorite = typeof Favorite.Type;

export const DoodleOver = Schema.Struct({
  ...common,
  phase: Schema.Literal("over"),
  favorites: Schema.Array(Favorite),
  books: Schema.Array(Schema.Struct({ owner: Schema.String, starter: Words, ending: Schema.NullOr(Words) })),
});

export const DoodleView = Schema.Union([DoodlePick, DoodlePlay, DoodleReveal, DoodleOver]);
export type DoodleView = typeof DoodleView.Type;

// ---------- actions ----------

const act = gameAct;

export const DoodleAct = Schema.Union([
  act("pickStarter", { index: Schema.Number }),
  act("writeStarter", { text: Schema.String }),
  act("pickForEveryone"),
  act("submitSketch", { book: Schema.String, page: Schema.Number, sketch: Sketch }),
  /** The canvas so far, sent as it grows: handed in for the drawer if their clock runs out. */
  act("draftSketch", { book: Schema.String, page: Schema.Number, sketch: Sketch }),
  act("submitGuess", { book: Schema.String, page: Schema.Number, words: Words }),
  act("hurry"),
  act("react", { reaction: Reaction }),
  act("nextPage"),
  act("skipBook"),
  act("playAgain"),
]);
export type DoodleAct = typeof DoodleAct.Type;
