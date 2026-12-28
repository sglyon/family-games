// Doodle Relay, the domain model.
//
// Ubiquitous language:
//   Crew       the players passing sketchbooks around one circle: everyone here, however many
//              (`crews` is a list only because saved games and installed apps have it as one)
//   Sketchbook one per player; it starts with that player's Starter (words to draw)
//   Page       what one player adds to a book on one Step: a Sketch of the words before it,
//              or a Guess (words) of the sketch before it
//   Step       one pass of every book to the next player; every book gets exactly the pages the
//              lobby chose, going around again when there are fewer players than pages
//   Passing    the path books take: "circle" (always to the same neighbor) or "mixed" (the
//              player who hands you a book changes from step to step)
//   Show       the reveal on the TV, one page at a time, while phones send Reactions
//
// The RelayState is the aggregate root, persisted by the room as plain JSON. Every rule
// lives in the command functions below; the GameModule adapter (./module.ts) only routes.
import { freshFirst, int, oneOf, options, Refusal, shuffleInPlace as shuffle, type Seen } from "../../kit";
import { MAX_SKETCH_CHARS, type DoodleOpts, type Pace, type Passing, type Reaction, type Reactions, type Sketch, type Words } from "./protocol";
import { deckFor } from "./starters";

export { Refusal };

/** Reaction counts on a page (mutable inside the aggregate). */
export type Tally = { -readonly [K in keyof Reactions]: number };

export interface SketchPage { kind: "sketch"; by: string; sketch: Sketch | null; reactions: Tally }
export interface GuessPage { kind: "guess"; by: string; words: Words; auto: boolean; reactions: Tally }
export type Page = SketchPage | GuessPage;

export interface Book { id: string; owner: string; starter: Words | null; pages: Page[] }

export type Phase = "pick" | "play" | "reveal" | "over";

export interface RelayState {
  phase: Phase;
  opts: DoodleOpts;
  crews: string[][]; // seating; opts.passing says how books move around it. New games have one crew
  books: Record<string, Book>; // keyed by book id
  bookOf: Record<string, string>; // owner pid -> book id
  choices: Record<string, Words[]>;
  gone: string[]; // players removed mid-game; their pages fill themselves
  /** Their names, for the album: the room forgets a player who leaves. */
  left?: Record<string, { name: string; avatar: string }>;
  step: number;
  deadline: number | null;
  show: { book: number; page: number }; // page -1 = the starter card
  reacted: Record<string, number>; // `${book}:${page}:${pid}` -> taps used
  /** The latest canvas each drawer's phone has sent this step (see draftSketch). Optional:
   *  rooms saved before drafts existed have none. */
  drafts?: Record<string, Draft>;
  seq: number;
}

/** A sketch still on someone's pad: what goes in the book if the clock runs out first. */
export interface Draft { book: string; page: number; sketch: Sketch }

export const CHOICES = 3;
export const GRACE_MS = 4000; // phones hand in what they have at the deadline; the server waits this long
export const HURRY_MS = 20_000;
export const MAX_REACTIONS = 5; // per player per page
export const MAX_WORDS = 40;

export const PACES: Record<Pace, { sketch: number; guess: number } | null> = {
  quick: { sketch: 60, guess: 25 },
  normal: { sketch: 90, guess: 40 },
  relaxed: { sketch: 150, guess: 60 },
  off: null,
};

const noReactions = (): Tally => ({ laugh: 0, love: 0, wow: 0 });
const total = (r: Reactions) => r.laugh + r.love + r.wow;

// ---------- pure rules (side-effect free) ----------

export const Options = options({
  pace: oneOf(["quick", "normal", "relaxed", "off"], "normal"),
  crewSize: int(3, 10, 6), // pages per book (see DoodleOpts)
  starters: oneOf(["simple", "silly"], "simple"),
  passing: oneOf(["circle", "mixed"], "circle"),
});

export const parseOpts = (raw: Record<string, unknown>): DoodleOpts => Options.parse(raw);

/** Pages in every book, whoever is playing. */
export const stepsOf = (s: Pick<RelayState, "opts">) => s.opts.crewSize;
export const kindOf = (step: number): "sketch" | "guess" => (step % 2 === 0 ? "sketch" : "guess");

/** How many seats past its owner a book sits on each step of a lap, for a crew of `n`. Every
 *  offset appears once, so a book meets everyone before anyone again, and nobody ever holds two.
 *
 *  Mixed zigzags (0, 1, n-1, 2, n-2, ...) so the size of the hop keeps changing, and with it who
 *  hands you a book. In an even crew no hop repeats: you never get a book from the same player
 *  twice. An odd crew can't manage that, and its zigzag has two equal hops in a row in the
 *  middle, so start it from there instead: then it's never the same player twice running.
 *  (Three players have only one way to pass each game, so mixed changes nothing for them.) */
export const seatOffsets = (n: number, passing: Passing = "circle"): number[] => {
  const seats = Array.from({ length: n }, (_, k) => k);
  if (passing === "circle" || n < 4) return seats;
  const zigzag = seats.map((k) => (k % 2 ? (k + 1) / 2 : (n - k / 2) % n));
  if (n % 2 === 0) return zigzag;
  const cut = (n - 1) / 2;
  return [...zigzag.slice(cut), ...zigzag.slice(0, cut)].map((z) => (z - zigzag[cut] + n) % n);
};

/** The same for any step, lap after lap. Handing a book back to its owner is itself a hop, and in
 *  an odd mixed crew it's the same size as the lap's first, so each new lap there doubles every
 *  hop (still meeting everyone once, as the crew is odd): never the same giver twice running. */
export const seatOffset = (n: number, step: number, passing: Passing = "circle"): number => {
  const offset = seatOffsets(n, passing)[step % n];
  const stretch = passing === "mixed" && n > 3 && n % 2 === 1 ? 2 ** Math.floor(step / n) : 1;
  return (offset * stretch) % n;
};

/** Who fills page `step` of a book. */
export const holderOf = (crew: ReadonlyArray<string>, owner: string, step: number, passing?: Passing) =>
  crew[(crew.indexOf(owner) + seatOffset(crew.length, step, passing)) % crew.length];

/** Which book a player holds on a step (null when they aren't in this game). */
export const bookHeldBy = (s: RelayState, pid: string, step = s.step): Book | null => {
  const crew = s.crews.find((c) => c.includes(pid));
  if (!crew) return null;
  const owner = crew[(crew.indexOf(pid) - seatOffset(crew.length, step, s.opts.passing) + crew.length) % crew.length];
  return s.books[s.bookOf[owner]] ?? null;
};

/** The words a sketch on page `page` should draw: the starter, or the guess before it. */
export const wordsBefore = (b: Book, page: number): Words => {
  for (let k = page - 1; k >= 0; k--) {
    const p = b.pages[k];
    if (p.kind === "guess") return p.words;
  }
  return b.starter ?? { text: "Anything you like" };
};

export type Task =
  | { kind: "sketch"; book: Book; page: number; words: Words }
  | { kind: "guess"; book: Book; page: number; sketch: Sketch | null };

/** What a player still has to do this step, or null if handed in / not playing. */
export const taskOf = (s: RelayState, pid: string): Task | null => {
  if (s.phase !== "play") return null;
  const b = bookHeldBy(s, pid);
  if (!b || b.pages.length > s.step) return null;
  if (kindOf(s.step) === "sketch") return { kind: "sketch", book: b, page: s.step, words: wordsBefore(b, s.step) };
  const prev = b.pages[s.step - 1];
  return { kind: "guess", book: b, page: s.step, sketch: prev?.kind === "sketch" ? prev.sketch : null };
};

export const isPlaying = (s: RelayState, pid: string) => s.crews.some((c) => c.includes(pid));

/** Has everyone who holds a book this step handed in their page? */
export const stepComplete = (s: RelayState) =>
  s.crews.flat().every((pid) => (bookHeldBy(s, pid)?.pages.length ?? 0) > s.step);

export const sketchSize = (sk: Sketch) => sk.strokes.reduce((n, st) => n + st.d.length, 0);

export const cleanWords = (w: Words): Words | null => {
  const text = w.text.replace(/\s+/g, " ").trim().slice(0, MAX_WORDS);
  if (!text) return null;
  const emoji = w.emoji && [...w.emoji].length <= 8 ? w.emoji : undefined;
  return emoji ? { text, emoji } : { text };
};

// ---------- factory ----------

let idSeq = 0;
const newId = () => `b${Date.now().toString(36)}${(idSeq++).toString(36)}`;

/** `seen`: starter cards books in this room already began with (kit/memory.ts), dealt last. */
export const newRelay = (players: ReadonlyArray<string>, opts: DoodleOpts, rnd = Math.random, seen: Seen = []): RelayState => {
  const order = shuffle([...players], rnd);
  const s: RelayState = {
    phase: "pick", opts, crews: [order], books: {}, bookOf: {}, choices: {},
    gone: [], step: 0, deadline: null, show: { book: 0, page: -1 }, reacted: {}, drafts: {}, seq: 0,
  };
  for (const pid of order) addReader(s, pid, seen, rnd);
  return s;
};

/** Seat a player: their own book plus three starter cards to choose from. */
function addReader(s: RelayState, pid: string, seen: Seen, rnd = Math.random) {
  const deck = freshFirst(deckFor(s.opts.starters), (w) => w.text, seen, rnd);
  const taken = new Set(Object.values(s.choices).flat().map((w) => w.text));
  const fresh = deck.filter((w) => !taken.has(w.text));
  s.choices[pid] = (fresh.length >= CHOICES ? fresh : deck).slice(0, CHOICES);
  const id = newId();
  s.books[id] = { id, owner: pid, starter: null, pages: [] };
  s.bookOf[pid] = id;
}

/** The starter cards this game used up: the ones its books began with. The other choices on offer
 *  were nobody's, so they stay in the deck for later games. Nothing counts until everyone has
 *  picked, because until then a player may still change to another card. */
export const usedStarters = (s: RelayState): string[] =>
  s.phase === "pick"
    ? []
    : Object.values(s.books).flatMap(({ owner, starter }) => (starter && s.choices[owner]?.some((w) => w.text === starter.text) ? [starter.text] : []));

// ---------- commands ----------

export interface Clock { now: number }

const need = (ok: boolean, why: string) => {
  if (!ok) throw new Refusal(why);
};

export function pickStarter(s: RelayState, pid: string, words: Words, c: Clock) {
  need(s.phase === "pick", "Starters are already picked");
  const b = s.books[s.bookOf[pid]];
  need(!!b, "You're not in this game. Next one!");
  const w = cleanWords(words);
  need(!!w, "Type something to draw");
  b.starter = w;
  s.seq++;
  if (Object.values(s.books).every((x) => x.starter)) beginStep(s, 0, c);
}

export function pickChoice(s: RelayState, pid: string, index: number, c: Clock) {
  const w = s.choices[pid]?.[index];
  need(!!w, "Pick one of the cards");
  pickStarter(s, pid, w!, c);
}

export function pickForEveryone(s: RelayState, c: Clock) {
  need(s.phase === "pick", "Not now");
  for (const b of Object.values(s.books)) if (!b.starter) b.starter = s.choices[b.owner]?.[0] ?? { text: "A happy monster", emoji: "👾" };
  beginStep(s, 0, c);
}

function beginStep(s: RelayState, step: number, c: Clock) {
  s.phase = "play";
  s.step = step;
  const pace = PACES[s.opts.pace];
  s.deadline = pace ? c.now + pace[kindOf(step)] * 1000 : null;
  s.drafts = {};
  s.seq++;
  for (const pid of s.gone) fillFor(s, pid);
  settle(s, c);
}

/** Move on while the current step is complete (a step can complete instantly when the
 *  only holders are players who left). */
function settle(s: RelayState, c: Clock) {
  if (s.phase !== "play" || !stepComplete(s)) return;
  if (s.step + 1 >= stepsOf(s)) {
    s.phase = "reveal";
    s.deadline = null;
    s.drafts = {};
    s.show = { book: 0, page: -1 };
    s.seq++;
    return;
  }
  beginStep(s, s.step + 1, c);
}

export function submitSketch(s: RelayState, pid: string, bookId: string, page: number, sketch: Sketch, c: Clock) {
  const t = taskOf(s, pid);
  if (!t || t.book.id !== bookId || t.page !== page) return; // late or repeated hand-in: ignore quietly
  need(t.kind === "sketch", "This page needs a guess");
  need(sketchSize(sketch) <= MAX_SKETCH_CHARS, "That drawing is too big. Try fewer scribbles!");
  t.book.pages.push({ kind: "sketch", by: pid, sketch: sketch.strokes.length ? sketch : null, reactions: noReactions() });
  if (s.drafts) delete s.drafts[pid];
  s.seq++;
  settle(s, c);
}

/** A drawer's phone keeps the room up to date with the canvas as it grows (on pen lifts,
 *  and when the phone is put away or handed to a guest). Nothing on any screen changes, so
 *  seq stays put; the draft only matters if the clock runs out before they tap Done: then
 *  fillFor() hands it in for them. Stale or wrong-page drafts are ignored. */
export function draftSketch(s: RelayState, pid: string, bookId: string, page: number, sketch: Sketch) {
  const t = taskOf(s, pid);
  if (!t || t.kind !== "sketch" || t.book.id !== bookId || t.page !== page) return;
  if (sketchSize(sketch) > MAX_SKETCH_CHARS) return;
  s.drafts ??= {};
  if (sketch.strokes.length) s.drafts[pid] = { book: bookId, page, sketch };
  else delete s.drafts[pid];
}

export function submitGuess(s: RelayState, pid: string, bookId: string, page: number, words: Words, c: Clock) {
  const t = taskOf(s, pid);
  if (!t || t.book.id !== bookId || t.page !== page) return;
  need(t.kind === "guess", "This page needs a drawing");
  const w = cleanWords(words);
  need(!!w, "Type your guess, or pick a picture");
  t.book.pages.push({ kind: "guess", by: pid, words: w!, auto: false, reactions: noReactions() });
  s.seq++;
  settle(s, c);
}

/** A page nobody handed in: whatever was on their pad when time ran out (a blank sketch if
 *  nothing reached the room), or the words carried forward unchanged. */
function fillFor(s: RelayState, pid: string) {
  const t = taskOf(s, pid);
  if (!t) return;
  if (t.kind === "sketch") {
    const d = s.drafts?.[pid];
    const sketch = d && d.book === t.book.id && d.page === t.page ? d.sketch : null;
    if (s.drafts) delete s.drafts[pid];
    t.book.pages.push({ kind: "sketch", by: pid, sketch, reactions: noReactions() });
  }
  else t.book.pages.push({ kind: "guess", by: pid, words: wordsBefore(t.book, t.page - 1), auto: true, reactions: noReactions() });
}

export function hurry(s: RelayState, c: Clock) {
  need(s.phase === "play", "Not now");
  s.deadline = Math.min(s.deadline ?? Infinity, c.now + HURRY_MS);
  s.seq++;
}

/** Apply an expired deadline: fill every missing page and move on. */
export function tick(s: RelayState, c: Clock) {
  if (s.phase !== "play" || s.deadline === null || c.now < s.deadline + GRACE_MS) return;
  for (const crew of s.crews) for (const pid of crew) fillFor(s, pid);
  settle(s, c);
}

/** Every page still owed belongs to a player whose phone has gone (asleep, locked, out of
 *  range): waiting on them could take forever, with "No timer" literally so. Start a last-call
 *  clock instead, as if the host had tapped Hurry; tick() fills their pages when it runs out. */
export function lastCall(s: RelayState, awake: (pid: string) => boolean, c: Clock) {
  if (s.phase !== "play") return;
  const owing = s.crews.flat().filter((pid) => taskOf(s, pid) !== null);
  if (!owing.length || owing.some(awake)) return;
  const at = c.now + HURRY_MS;
  if (s.deadline !== null && s.deadline <= at) return;
  s.deadline = at;
  s.seq++;
}

export const stepMs = (s: RelayState): number | null => {
  const pace = PACES[s.opts.pace];
  return pace ? pace[kindOf(s.step)] * 1000 : null;
};

export const nextAlarm = (s: RelayState) => (s.phase === "play" && s.deadline !== null ? s.deadline + GRACE_MS : null);

export const bookOrder = (s: RelayState): Book[] => s.crews.flat().map((pid) => s.books[s.bookOf[pid]]).filter(Boolean);

export function nextPage(s: RelayState) {
  need(s.phase === "reveal", "Not now");
  const books = bookOrder(s);
  const b = books[s.show.book];
  if (b && s.show.page < b.pages.length - 1) s.show = { book: s.show.book, page: s.show.page + 1 };
  else nextBook(s, books.length);
  s.seq++;
}

export function skipBook(s: RelayState) {
  need(s.phase === "reveal", "Not now");
  nextBook(s, bookOrder(s).length);
  s.seq++;
}

function nextBook(s: RelayState, count: number) {
  if (s.show.book + 1 >= count) s.phase = "over";
  else s.show = { book: s.show.book + 1, page: -1 };
}

export const reactionsLeft = (s: RelayState, pid: string) => {
  const b = bookOrder(s)[s.show.book];
  if (s.phase !== "reveal" || !b || s.show.page < 0) return 0;
  return MAX_REACTIONS - (s.reacted[`${b.id}:${s.show.page}:${pid}`] ?? 0);
};

export function react(s: RelayState, pid: string, r: Reaction) {
  if (reactionsLeft(s, pid) <= 0) return; // out of taps, or nothing on show: ignore
  const b = bookOrder(s)[s.show.book];
  const key = `${b.id}:${s.show.page}:${pid}`;
  s.reacted[key] = (s.reacted[key] ?? 0) + 1;
  b.pages[s.show.page].reactions[r]++;
  s.seq++;
}

export interface FavoritePage { book: Book; page: Page }

/** The crowd's favorite pages, most reactions first (sketches win ties). */
export const favorites = (s: RelayState, n = 3): FavoritePage[] =>
  bookOrder(s)
    .flatMap((book) => book.pages.map((page) => ({ book, page })))
    .filter((f) => total(f.page.reactions) > 0 && !(f.page.kind === "sketch" && !f.page.sketch))
    .sort((a, b) => total(b.page.reactions) - total(a.page.reactions) || (a.page.kind === "sketch" ? -1 : 1) - (b.page.kind === "sketch" ? -1 : 1))
    .slice(0, n);

/** The last words a book ended on (its final guess), if any. */
export const endingOf = (b: Book): Words | null => {
  const last = b.pages[b.pages.length - 1];
  return last?.kind === "guess" ? last.words : null;
};

// ---------- membership changes ----------

/** Someone joined mid-game: during the pick they take a seat;
 *  later they sit this one out and play the next. */
export function join(s: RelayState, pid: string, seen: Seen = []) {
  if (s.phase !== "pick" || isPlaying(s, pid)) return;
  const crew = s.crews.reduce((a, b) => (b.length < a.length ? b : a), s.crews[0] ?? []);
  if (!s.crews.length) s.crews.push(crew);
  crew.push(pid);
  addReader(s, pid, seen);
  s.seq++;
}

export function leave(s: RelayState, pid: string, c: Clock, who?: { name: string; avatar: string }) {
  if (!isPlaying(s, pid) || s.gone.includes(pid)) return;
  if (who) s.left = { ...s.left, [pid]: { name: who.name, avatar: who.avatar } };
  s.gone.push(pid);
  if (s.phase === "pick") {
    const b = s.books[s.bookOf[pid]];
    if (b && !b.starter) b.starter = s.choices[pid]?.[0] ?? { text: "A happy monster", emoji: "👾" };
    if (Object.values(s.books).every((x) => x.starter)) beginStep(s, 0, c);
  } else if (s.phase === "play") {
    fillFor(s, pid);
    settle(s, c);
  }
  s.seq++;
}
