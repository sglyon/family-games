// Emoji Riddles: the rules, with no room in sight.
//
// The TV shows a string of emoji that spells out an answer (🦁👑 = The Lion King). Everyone types
// guesses on their phone, as many tries as they like; the matcher forgives typos. Hints come out
// one at a time (what kind of answer it is, then the word shape, then first letters), on a timer
// or when the host taps. Fewer hints and a faster right answer score more. A player who'd rather
// not type can ask for four choices instead: one pick, fewer points.
//
// In "write your own" games everyone first makes an emoji riddle on their phone (a Collect
// window); those riddles are then played with their writer sitting out, and the writer scores for
// every player who gets theirs.
//
// The game is an immutable value: every command returns the next EmojiRiddles. The adapter
// (index.ts) keeps it in the room's mutable box.
import { type Seen, remember, freshFirst, clip, Collect, refuse, refuseUnless, Scores, shuffle, type Rng } from "../../kit";
import { check, firstLetters, sameAnswer, shape, type Verdict } from "../../kit/match";
import { KIND_LABEL, KINDS, RIDDLES, type Deck, type Kind, type Riddle } from "./riddles";

export type DeckChoice = "kids" | "mix" | "grown";
/** auto: hints come out on the clock (or on a tap with no clock); tap: only when the host taps; off: none. */
export type HintMode = "auto" | "tap" | "off";

export interface Rules {
  readonly riddles: number;
  /** Seconds per riddle; 0 means no clock (the round waits for everyone or the host). */
  readonly seconds: number;
  readonly deck: DeckChoice;
  readonly hints: HintMode;
  /** Everyone writes a riddle first. */
  readonly own: boolean;
  readonly readAloud: boolean;
}

export type Phase = "write" | "guess" | "reveal" | "gameOver";

export interface Try {
  readonly text: string;
  readonly verdict: Exclude<Verdict, "right">;
}

/** How a player finished a riddle. */
export type Outcome =
  | { readonly via: "typed"; readonly hints: number; readonly place: number; readonly tries: number; readonly text: string }
  | { readonly via: "choice"; readonly right: boolean };

export interface Row {
  readonly pid: string;
  readonly via: "typed" | "choice";
  /** Order among the typed right answers (1 = first), null for choices. */
  readonly place: number | null;
  readonly hints: number;
  readonly points: number;
}

export interface Miss {
  readonly pid: string;
  readonly text: string;
}

export interface Result {
  readonly rows: ReadonlyArray<Row>;
  /** Everyone who didn't get it, with their last typed try (funny ones go on the TV). */
  readonly misses: ReadonlyArray<Miss>;
  readonly writer: { readonly pid: string; readonly points: number } | null;
}

export interface Round {
  readonly n: number; // 1-based
  readonly riddle: Riddle;
  readonly window: Collect.Window<Outcome>;
  readonly tries: Readonly<Record<string, ReadonlyArray<Try>>>;
  /** The four choices (answer included), shuffled. */
  readonly choices: ReadonlyArray<string>;
  /** Players who asked for the choices (they can't type any more this round). */
  readonly asked: ReadonlyArray<string>;
  /** Hints out so far, 0..MAX_HINTS. */
  readonly hints: number;
  /** When the remaining automatic hints come out (wall clock ms), earliest first. */
  readonly hintAt: ReadonlyArray<number>;
  readonly result: Result | null;
}

export interface Writing {
  readonly window: Collect.Window<Riddle>;
  /** Answer ideas for anyone stuck, per player. */
  readonly ideas: Readonly<Record<string, ReadonlyArray<string>>>;
}

export interface EmojiRiddles {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly writing: Writing | null;
  readonly round: Round | null;
  /** Riddles still to play this game, in order. */
  readonly queue: ReadonlyArray<Riddle>;
  /** How many riddles this game has in all. */
  readonly total: number;
  /** Deck riddle ids dealt in this game and the room's earlier ones, longest ago first. */
  readonly used: ReadonlyArray<string>;
  readonly scores: Scores.Points;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly seated: ReadonlyArray<string>;
  readonly present: (pid: string) => boolean;
}

export const MIN_PLAYERS = 2;
export const MAX_HINTS = 3;
/** Points for a typed right answer by how many hints were out. */
export const TYPED_POINTS: ReadonlyArray<number> = [10, 8, 6, 4];
/** Extra for the first, second and third right answers. */
export const ORDER_BONUS: ReadonlyArray<number> = [3, 2, 1];
export const CHOICE_POINTS = 3;
/** A writer scores this for each player who gets their riddle. */
export const WRITER_POINTS = 1;
export const MAX_TRIES = 30;
export const MAX_GUESS = 60;
export const MAX_EMOJI = 48;
export const MAX_ANSWER = 40;
export const MAX_OWN = 30;
/** Writing time when the game has a clock. */
export const WRITE_MS = 150_000;
/** Automatic hints come out at these shares of the clock. */
export const HINT_AT: ReadonlyArray<number> = [0.2, 0.45, 0.7];

export const typedPoints = (hints: number, place: number): number =>
  TYPED_POINTS[Math.min(hints, TYPED_POINTS.length - 1)] + (ORDER_BONUS[place - 1] ?? 0);

/** What the hints show once `n` are out. */
export const hintsFor = (riddle: Riddle, n: number): { label: string | null; mask: string | null } => ({
  label: n >= 1 ? KIND_LABEL[riddle.kind] : null,
  mask: n >= 3 ? firstLetters(riddle.answer) : n >= 2 ? shape(riddle.answer) : null,
});

export const maxHints = (rules: Rules): number => (rules.hints === "off" ? 0 : MAX_HINTS);

// ---------- setting up ----------

const inDeck = (choice: DeckChoice) => (x: Riddle) => choice === "mix" || x.deck === (choice === "kids" ? "kids" : "grown");

/** `count` deck riddles, ones not `used` first, then the longest ago. */
export const deal = (choice: DeckChoice, count: number, used: ReadonlyArray<string>, rng: Rng): { picks: Riddle[]; used: string[] } => {
  const picks = freshFirst(RIDDLES.filter(inDeck(choice)), (x) => x.id, used, rng).slice(0, count);
  return { picks, used: remember(used, picks.map((x) => x.id)) };
};

/** The answer plus three others of the same kind from the same deck, shuffled. */
export const choicesFor = (riddle: Riddle, rng: Rng): string[] => {
  const deck: Deck = riddle.deck;
  const others = (pred: (x: Riddle) => boolean) => shuffle(RIDDLES.filter((x) => x.deck === deck && pred(x)), rng).map((x) => x.answer);
  const out: string[] = [];
  for (const a of [...others((x) => x.kind === riddle.kind), ...others((x) => x.kind !== riddle.kind)]) {
    if (out.length === 3) break;
    if (!sameAnswer(a, riddle.answer) && !out.some((o) => sameAnswer(o, a))) out.push(a);
  }
  return shuffle([riddle.answer, ...out], rng);
};

const openRound = (rules: Rules, n: number, riddle: Riddle, env: Env): Round => {
  const ms = rules.seconds * 1000;
  return {
    n,
    riddle,
    window: Collect.open<Outcome>(env.seated.filter((p) => p !== riddle.by), env.now, rules.seconds > 0 ? ms : null),
    tries: {},
    choices: choicesFor(riddle, env.rng),
    asked: [],
    hints: 0,
    hintAt: rules.hints === "auto" && rules.seconds > 0 ? HINT_AT.map((f) => env.now + Math.round(f * ms)) : [],
    result: null,
  };
};

const play = (rules: Rules, queue: ReadonlyArray<Riddle>, used: ReadonlyArray<string>, env: Env, scores: Scores.Points): EmojiRiddles => ({
  rules,
  phase: "guess",
  writing: null,
  round: openRound(rules, 1, queue[0], env),
  queue: queue.slice(1),
  total: queue.length,
  used,
  scores,
});

const openWriting = (rules: Rules, used: ReadonlyArray<string>, env: Env): EmojiRiddles => {
  const pool = shuffle(RIDDLES.filter((x) => x.deck === "kids"), env.rng);
  const ideas = Object.fromEntries(env.seated.map((p, i) => [p, [0, 1, 2].map((k) => pool[(i * 3 + k) % pool.length].answer)]));
  return {
    rules,
    phase: "write",
    writing: { window: Collect.open<Riddle>(env.seated, env.now, rules.seconds > 0 ? WRITE_MS : null), ideas },
    round: null,
    queue: [],
    total: 0,
    used,
    scores: {},
  };
};

const begin = (rules: Rules, used: ReadonlyArray<string>, env: Env): EmojiRiddles => {
  if (rules.own) return openWriting(rules, used, env);
  const d = deal(rules.deck, rules.riddles, used, env.rng);
  return play(rules, d.picks, d.used, env, {});
};

export const start = (rules: Rules, env: Env, seen: Seen = []): EmojiRiddles => begin(rules, seen, env);

/** Deck riddles that have been on the TV (not the ones still queued). */
export const dealt = (g: EmojiRiddles): string[] => {
  const queued = new Set(g.queue.map((x) => x.id));
  return g.used.filter((id) => !queued.has(id));
};

// ---------- writing ----------

const PICTO = /\p{Extended_Pictographic}/u;
const LETTER = /\p{L}/u;

export interface Draft {
  readonly emoji: string;
  readonly answer: string;
  readonly kind: string;
}

/** A player's riddle, checked: emoji only (at least one), a real answer, a known kind. */
export const ownRiddle = (pid: string, d: Draft): Riddle => {
  const emoji = clip(d.emoji, MAX_EMOJI).replace(/\s+/g, "");
  const answer = clip(d.answer, MAX_ANSWER).replace(/\s+/g, " ");
  refuseUnless(PICTO.test(emoji), "Use some emoji for your riddle");
  refuseUnless(!LETTER.test(emoji), "Only emoji in the riddle, no letters");
  refuseUnless(/[\p{L}\p{N}]/u.test(answer) && answer.length >= 2, "Type the answer too");
  refuseUnless((KINDS as ReadonlyArray<string>).includes(d.kind), "Pick what kind of answer it is");
  return { id: `own-${pid}`, emoji, answer, kind: d.kind as Kind, deck: "kids", by: pid };
};

export const write = (g: EmojiRiddles, pid: string, d: Draft, env: Env): EmojiRiddles => {
  refuseUnless(g.phase === "write" && g.writing !== null, "Writing is over");
  const riddle = ownRiddle(pid, d);
  const next = { ...g, writing: { ...g.writing!, window: Collect.put(g.writing!.window, pid, riddle, "You can write one next game") } };
  return tick(next, env);
};

/** Writing is done: play everyone's riddles, topped up from the deck to the riddle count. */
const closeWriting = (g: EmojiRiddles, env: Env): EmojiRiddles => {
  const own = shuffle(Collect.entries(g.writing!.window).map(([, x]) => x), env.rng).slice(0, MAX_OWN);
  const d = deal(g.rules.deck, Math.max(0, g.rules.riddles - own.length), g.used, env.rng);
  // spread the deck riddles through the player ones
  const queue = shuffle([...own, ...d.picks], env.rng);
  return play(g.rules, queue.length ? queue : deal(g.rules.deck, 1, [], env.rng).picks, d.used, env, g.scores);
};

/** The host or helper ends writing early. */
export const startGuessing = (g: EmojiRiddles, env: Env): EmojiRiddles => {
  refuseUnless(g.phase === "write", "Guessing has started");
  return closeWriting(g, env);
};

// ---------- guessing ----------

const round = (g: EmojiRiddles): Round => g.round ?? refuse("No riddle right now");
const withRound = (g: EmojiRiddles, r: Round): EmojiRiddles => ({ ...g, round: r });

const reveal = (g: EmojiRiddles): EmojiRiddles => {
  const r = round(g);
  const rows: Row[] = [];
  for (const [pid, o] of Collect.entries(r.window)) {
    if (o.via === "typed") rows.push({ pid, via: "typed", place: o.place, hints: o.hints, points: typedPoints(o.hints, o.place) });
    else if (o.right) rows.push({ pid, via: "choice", place: null, hints: r.hints, points: CHOICE_POINTS });
  }
  rows.sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
  const right = new Set(rows.map((x) => x.pid));
  const misses = r.window.seated.flatMap((pid) => {
    if (right.has(pid)) return [];
    const last = r.tries[pid]?.at(-1);
    return last ? [{ pid, text: last.text }] : [];
  });
  const by = r.riddle.by;
  const writer = by ? { pid: by, points: rows.length * WRITER_POINTS } : null;
  let scores = rows.reduce((acc, x) => Scores.addPoints(acc, x.pid, x.points), g.scores);
  if (writer && writer.points) scores = Scores.addPoints(scores, writer.pid, writer.points);
  return { ...g, phase: "reveal", scores, round: { ...r, hintAt: [], result: { rows, misses, writer } } };
};

/** Apply the clock: hints that are due, then close the round (or the writing) when it's over. */
export const tick = (g: EmojiRiddles, env: Env): EmojiRiddles => {
  if (g.phase === "write" && g.writing) return Collect.isClosed(g.writing.window, env.now, env.present) ? closeWriting(g, env) : g;
  if (g.phase !== "guess" || !g.round) return g;
  let r = g.round;
  while (r.hintAt.length && r.hintAt[0] <= env.now && r.hints < maxHints(g.rules)) r = { ...r, hints: r.hints + 1, hintAt: r.hintAt.slice(1) };
  const next = r === g.round ? g : withRound(g, r);
  return Collect.isClosed(r.window, env.now, env.present) ? reveal(next) : next;
};

const unresolved = (r: Round, pid: string): void => {
  refuseUnless(pid !== r.riddle.by, "This one's yours! No telling.");
  refuseUnless(r.window.seated.includes(pid), "You're in next riddle");
  refuseUnless(!Collect.has(r.window, pid), "You're done with this one");
};

export const guess = (g: EmojiRiddles, pid: string, text: string, env: Env): EmojiRiddles => {
  refuseUnless(g.phase === "guess", "Guessing is over for this one");
  const r = round(g);
  unresolved(r, pid);
  refuseUnless(!r.asked.includes(pid), "Pick one of your choices");
  const t = clip(text, MAX_GUESS);
  refuseUnless(t.length > 0, "Type a guess");
  const mine = r.tries[pid] ?? [];
  refuseUnless(mine.length < MAX_TRIES, "That's a lot of guesses! Wait for the answer.");
  const v = check(t, r.riddle.answer, r.riddle.also);
  if (v === "right") {
    const place = Object.values(r.window.box).filter((o) => o.via === "typed").length + 1;
    const window = Collect.put(r.window, pid, { via: "typed", hints: r.hints, place, tries: mine.length + 1, text: t } as Outcome);
    return tick(withRound(g, { ...r, window }), env);
  }
  return withRound(g, { ...r, tries: { ...r.tries, [pid]: [...mine, { text: t, verdict: v }] } });
};

/** Swap typing for four choices (one pick, fewer points). */
export const askChoices = (g: EmojiRiddles, pid: string): EmojiRiddles => {
  refuseUnless(g.phase === "guess", "Guessing is over for this one");
  const r = round(g);
  unresolved(r, pid);
  return r.asked.includes(pid) ? g : withRound(g, { ...r, asked: [...r.asked, pid] });
};

export const pick = (g: EmojiRiddles, pid: string, i: number, env: Env): EmojiRiddles => {
  refuseUnless(g.phase === "guess", "Guessing is over for this one");
  const r = round(g);
  unresolved(r, pid);
  refuseUnless(r.asked.includes(pid), "Ask for choices first");
  refuseUnless(Number.isInteger(i) && i >= 0 && i < r.choices.length, "Pick one of the choices");
  const window = Collect.put(r.window, pid, { via: "choice", right: sameAnswer(r.choices[i], r.riddle.answer) } as Outcome);
  return tick(withRound(g, { ...r, window }), env);
};

/** The host or helper shows the next hint now (the automatic ones move up). */
export const hint = (g: EmojiRiddles): EmojiRiddles => {
  refuseUnless(g.phase === "guess", "The answer is already out");
  const r = round(g);
  refuseUnless(r.hints < maxHints(g.rules), "No more hints");
  return withRound(g, { ...r, hints: r.hints + 1, hintAt: r.hintAt.slice(1) });
};

/** The host or helper calls time. */
export const revealNow = (g: EmojiRiddles): EmojiRiddles => (g.phase === "guess" ? reveal(g) : refuse("The answer is already out"));

export const next = (g: EmojiRiddles, env: Env): EmojiRiddles => {
  refuseUnless(g.phase === "reveal", "Finish this riddle first");
  if (!g.queue.length) return { ...g, phase: "gameOver" };
  return { ...g, phase: "guess", round: openRound(g.rules, round(g).n + 1, g.queue[0], env), queue: g.queue.slice(1) };
};

export const playAgain = (g: EmojiRiddles, env: Env): EmojiRiddles => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  return begin(g.rules, g.used, env);
};

/** Someone left the room: stop waiting for them. */
export const playerLeft = (g: EmojiRiddles, pid: string, env: Env): EmojiRiddles => {
  if (g.phase === "write" && g.writing) return tick({ ...g, writing: { ...g.writing, window: Collect.unseat(g.writing.window, pid) } }, env);
  if (g.phase === "guess" && g.round) return tick(withRound(g, { ...g.round, window: Collect.unseat(g.round.window, pid) }), env);
  return g;
};

export const nextAlarm = (g: EmojiRiddles): number | null => {
  if (g.phase === "write" && g.writing) return Collect.alarmAt(g.writing.window);
  if (g.phase !== "guess" || !g.round) return null;
  const times = [Collect.alarmAt(g.round.window), g.round.hints < maxHints(g.rules) ? (g.round.hintAt[0] ?? null) : null].filter((x): x is number => x !== null);
  return times.length ? Math.min(...times) : null;
};

/** Everyone sharing the top score at the end. */
export const winners = (g: EmojiRiddles, ids: ReadonlyArray<string>): string[] => {
  const st = Scores.standings(g.scores, ids);
  return st.length && st[0].score > 0 ? st.filter((x) => x.place === 1).map((x) => x.pid) : [];
};
