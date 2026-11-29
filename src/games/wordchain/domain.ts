// Word Chain: the rules, with no room in sight.
//
// Players sit in a circle. On your turn, before the clock runs out, you say (type) a word in the
// category that starts with the last letter of the word before it: cat, tiger, rabbit… No word
// twice. Run out of time and you lose a heart; lose them all and you're out. The room can also
// say a word doesn't count (more than half of the others, or the host): its author loses the heart
// instead. After every lost heart a fresh chain starts on a new letter (and, in "mix", a new
// category), and the one who dropped it goes first. Last one standing wins.
//
// Little ones can turn on picture help on their phone: on their turn they get four picture cards
// to tap instead of typing, at least one of which fits.
//
// The game is an immutable value: every command returns the next WordChain. The adapter
// (index.ts) keeps it in the room's mutable box.
import { Clock, normalize, refuse, refuseUnless, shuffle, type Rng } from "../../kit";
import { CATEGORIES, MIX, type CategoryId, type Word } from "./words";

export type CategoryRule = CategoryId | "mix";

export interface Rules {
  readonly seconds: number;
  readonly lives: number;
  readonly category: CategoryRule;
  /** Each word in a chain takes a second off the next turn, down to half the clock. */
  readonly speedUp: boolean;
  /** Phones may turn on picture cards. */
  readonly pictures: boolean;
  readonly readAloud: boolean;
}

export type Phase = "turn" | "oops" | "gameOver";

export interface Link {
  readonly pid: string;
  readonly word: string;
  /** The letter the next word must start with. */
  readonly next: string;
  readonly emoji: string | null;
}

export interface Oops {
  readonly kind: "time" | "struck";
  readonly pid: string;
  /** The struck word, for "struck". */
  readonly word: string | null;
  readonly out: boolean;
}

export interface WordChain {
  readonly rules: Rules;
  readonly phase: Phase;
  /** Everyone playing, in turn order (out players stay in their seat). */
  readonly seats: ReadonlyArray<string>;
  readonly lives: Readonly<Record<string, number>>;
  /** Players who are out, first out first. */
  readonly outOrder: ReadonlyArray<string>;
  readonly category: CategoryId;
  /** Whose turn it is (in "oops", who starts the next chain). */
  readonly turn: string;
  /** The letter the current word must start with. */
  readonly letter: string;
  readonly links: ReadonlyArray<Link>;
  readonly timer: Clock.Timer;
  /** How long this turn's clock is (shrinks with speed-up). */
  readonly turnMs: number;
  /** Players saying the last word doesn't count. */
  readonly boos: ReadonlyArray<string>;
  /** Picture cards for this turn (shown only to the player whose turn it is, when they want them). */
  readonly cards: ReadonlyArray<Word>;
  /** Players who turned picture help on. */
  readonly help: ReadonlyArray<string>;
  /** Word keys played this game, per category: no word twice. */
  readonly used: Readonly<Partial<Record<CategoryId, ReadonlyArray<string>>>>;
  readonly oops: Oops | null;
  readonly wordsBy: Readonly<Record<string, number>>;
  readonly longest: number;
  readonly winner: string | null;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly present: (pid: string) => boolean;
}

export const MIN_PLAYERS = 2;
export const MAX_WORD = 24;
export const OOPS_MS = 4500;
const CARDS = 4;
/** Letters a word never hands on: "fox" hands on O. */
const SKIP = new Set(["q", "x", "z"]);
/** Letters a fresh chain may start on. */
const STARTERS = "abcdefghlmprstw".split("");

// ---------- words ----------

/** Lower-case a-z letters of a word, or "" if it has none. */
const letters = (text: string): string => normalize(text).replace(/[^a-z]/g, "");

/** What counts as the same word: letters only, with a trailing single "s" dropped (cat = cats). */
export const keyOf = (text: string): string => {
  const l = letters(text);
  return l.length > 3 && l.endsWith("s") && !l.endsWith("ss") ? l.slice(0, -1) : l;
};

/** The letter a word hands on: its last letter, skipping Q, X and Z. */
export const nextLetter = (text: string): string => {
  const l = letters(text);
  for (let i = l.length - 1; i >= 0; i--) if (!SKIP.has(l[i])) return l[i];
  return l[0] ?? "a";
};

export const firstLetter = (text: string): string => letters(text)[0] ?? "";

const usedIn = (g: Pick<WordChain, "used" | "category">): ReadonlyArray<string> => g.used[g.category] ?? [];

/** Up to four picture cards: one or two that fit, the rest starting with other letters. */
export const dealCards = (category: CategoryId, letter: string, used: ReadonlyArray<string>, rng: Rng): Word[] => {
  const words = CATEGORIES[category].words;
  const fits = shuffle(words.filter((x) => firstLetter(x.text) === letter && !used.includes(keyOf(x.text))), rng);
  if (!fits.length) return [];
  const right = fits.slice(0, fits.length > 2 && rng() < 0.5 ? 2 : 1);
  const wrong = shuffle(words.filter((x) => firstLetter(x.text) !== letter), rng);
  const seen = new Set<string>();
  const others = wrong.filter((x) => (seen.has(x.emoji) ? false : (seen.add(x.emoji), true))).slice(0, CARDS - right.length);
  return shuffle([...right, ...others], rng);
};

// ---------- turns ----------

export const turnMsFor = (rules: Rules, chainLength: number): number => {
  const base = rules.seconds * 1000;
  if (!rules.speedUp) return base;
  return Math.max(Math.max(5000, base / 2), base - chainLength * 1000);
};

export const alive = (g: Pick<WordChain, "seats" | "lives">): string[] => g.seats.filter((p) => (g.lives[p] ?? 0) > 0);

/** The next player still in after `from`, preferring awake phones. */
const nextAfter = (g: Pick<WordChain, "seats" | "lives">, from: string, present: (pid: string) => boolean): string => {
  const n = g.seats.length;
  const at = g.seats.indexOf(from);
  const inGame = (p: string) => (g.lives[p] ?? 0) > 0;
  for (const wantAwake of [true, false])
    for (let k = 1; k <= n; k++) {
      const p = g.seats[(at + k) % n];
      if (inGame(p) && (!wantAwake || present(p))) return p;
    }
  return from;
};

const startTurn = (g: WordChain, pid: string, env: Env): WordChain => {
  const turnMs = turnMsFor(g.rules, g.links.length);
  return {
    ...g,
    phase: "turn",
    turn: pid,
    turnMs,
    timer: Clock.running(env.now, turnMs),
    cards: dealCards(g.category, g.letter, usedIn(g), env.rng),
  };
};

const pickCategory = (rule: CategoryRule, current: CategoryId | null, rng: Rng): CategoryId => {
  if (rule !== "mix") return rule;
  const options = MIX.filter((c) => c !== current);
  return options[Math.floor(rng() * options.length)];
};

/** A starting letter with at least two picture words left, so picture help always has a fit. */
const pickLetter = (category: CategoryId, used: ReadonlyArray<string>, rng: Rng): string => {
  const words = CATEGORIES[category].words.filter((x) => !used.includes(keyOf(x.text)));
  const good = STARTERS.filter((l) => words.filter((x) => firstLetter(x.text) === l).length >= 2);
  const from = good.length ? good : STARTERS;
  return from[Math.floor(rng() * from.length)];
};

/** A fresh chain, started by `pid`. */
const freshChain = (g: WordChain, pid: string, env: Env): WordChain => {
  const category = g.links.length || g.oops ? pickCategory(g.rules.category, g.category, env.rng) : g.category;
  const used = g.used[category] ?? [];
  return startTurn({ ...g, category, letter: pickLetter(category, used, env.rng), links: [], boos: [], oops: null }, pid, env);
};

// ---------- setting up ----------

export const start = (rules: Rules, players: ReadonlyArray<string>, env: Env): WordChain => {
  const seats = shuffle(players, env.rng);
  const category = pickCategory(rules.category, null, env.rng);
  const g: WordChain = {
    rules,
    phase: "turn",
    seats,
    lives: Object.fromEntries(seats.map((p) => [p, rules.lives])),
    outOrder: [],
    category,
    turn: seats[0],
    letter: "a",
    links: [],
    timer: Clock.stopped,
    turnMs: rules.seconds * 1000,
    boos: [],
    cards: [],
    help: [],
    used: {},
    oops: null,
    wordsBy: {},
    longest: 0,
    winner: null,
  };
  return freshChain(g, seats.find(env.present) ?? seats[0], env);
};

// ---------- commands ----------

/** Take a heart from `pid` and show what happened; the next chain starts after a moment. */
const lose = (g: WordChain, pid: string, kind: Oops["kind"], word: string | null, env: Env): WordChain => {
  const left = Math.max(0, (g.lives[pid] ?? 0) - 1);
  const lives = { ...g.lives, [pid]: left };
  const outOrder = left === 0 ? [...g.outOrder, pid] : g.outOrder;
  const next = { ...g, lives, outOrder };
  const starter = left > 0 ? pid : nextAfter(next, pid, env.present);
  return {
    ...next,
    phase: "oops",
    oops: { kind, pid, word, out: left === 0 },
    turn: starter,
    boos: [],
    cards: [],
    turnMs: OOPS_MS,
    timer: Clock.running(env.now, OOPS_MS),
  };
};

/** After an oops: the next chain, or the end if one player is left. */
const afterOops = (g: WordChain, env: Env): WordChain => {
  const still = alive(g);
  if (still.length <= 1) return { ...g, phase: "gameOver", timer: Clock.stopped, winner: still[0] ?? null };
  const starter = (g.lives[g.turn] ?? 0) > 0 ? g.turn : nextAfter(g, g.turn, env.present);
  return freshChain(g, starter, env);
};

/** Play a word on your turn. A word that breaks a rule is refused, and the clock keeps running. */
export const play = (g: WordChain, pid: string, text: string, env: Env): WordChain => {
  refuseUnless(g.phase === "turn", "Wait for the next chain");
  refuseUnless(g.turn === pid, "It's not your turn");
  const word = text.trim().replace(/\s+/g, " ").slice(0, MAX_WORD);
  const key = keyOf(word);
  refuseUnless(key.length >= 2, "Type a word");
  const first = firstLetter(word);
  refuseUnless(first === g.letter, `It has to start with ${g.letter.toUpperCase()}`);
  refuseUnless(!usedIn(g).includes(key), `“${word}” was already said`);
  const pic = CATEGORIES[g.category].words.find((x) => keyOf(x.text) === key);
  const link: Link = { pid, word, next: nextLetter(word), emoji: pic?.emoji ?? null };
  const links = [...g.links, link];
  const next: WordChain = {
    ...g,
    links,
    letter: link.next,
    boos: [],
    used: { ...g.used, [g.category]: [...usedIn(g), key] },
    wordsBy: { ...g.wordsBy, [pid]: (g.wordsBy[pid] ?? 0) + 1 },
    longest: Math.max(g.longest, links.length),
  };
  return startTurn(next, nextAfter(next, pid, env.present), env);
};

/** How many "doesn't count" votes strike the last word: more than half of the others awake. */
export const boosNeeded = (g: WordChain, present: (pid: string) => boolean): number | null => {
  const last = g.links.at(-1);
  if (!last) return null;
  const voters = g.seats.filter((p) => p !== last.pid && present(p)).length;
  return voters >= 2 ? Math.floor(voters / 2) + 1 : null;
};

/** Can the last word still be called out? Only until the next word is played. */
export const canBoo = (g: WordChain): boolean => g.phase === "turn" && g.links.length > 0;

/** Strike the last word: its author loses a heart. */
export const strike = (g: WordChain, env: Env): WordChain => {
  refuseUnless(canBoo(g), "There's no word to strike");
  const last = g.links.at(-1)!;
  // the struck word stays used, so nobody can play it again this game
  return lose({ ...g, links: g.links.slice(0, -1) }, last.pid, "struck", last.word, env);
};

/** Say the last word doesn't count (tap again to take it back). */
export const boo = (g: WordChain, pid: string, env: Env): WordChain => {
  refuseUnless(canBoo(g), "There's no word to call out");
  const last = g.links.at(-1)!;
  refuseUnless(last.pid !== pid, "That's your own word!");
  const boos = g.boos.includes(pid) ? g.boos.filter((p) => p !== pid) : [...g.boos, pid];
  const next = { ...g, boos };
  const need = boosNeeded(next, env.present);
  return need !== null && boos.filter(env.present).length >= need ? strike(next, env) : next;
};

export const setHelp = (g: WordChain, pid: string, on: boolean): WordChain => {
  refuseUnless(g.rules.pictures, "Picture help is off for this game");
  const help = g.help.filter((p) => p !== pid);
  return { ...g, help: on ? [...help, pid] : help };
};

/** Host or helper: start the next chain now instead of waiting. */
export const go = (g: WordChain, env: Env): WordChain => (g.phase === "oops" ? afterOops(g, env) : refuse("Nothing to skip"));

export const pause = (g: WordChain, now: number): WordChain => {
  refuseUnless(g.phase === "turn", "Nothing to pause");
  return { ...g, timer: Clock.togglePause(g.timer, now) };
};

export const playAgain = (g: WordChain, players: ReadonlyArray<string>, env: Env): WordChain => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  refuseUnless(players.length >= MIN_PLAYERS, `Word Chain needs ${MIN_PLAYERS} players`);
  return { ...start(g.rules, players, env), help: g.help.filter((p) => players.includes(p)) };
};

/** Apply an expired clock: a missed turn, or the end of the oops pause. */
export const tick = (g: WordChain, env: Env): WordChain => {
  if (!Clock.expired(g.timer, env.now)) return g;
  if (g.phase === "oops") return afterOops(g, env);
  if (g.phase !== "turn") return g;
  // a sleeping phone doesn't lose a heart: pass the same letter on
  if (!env.present(g.turn) && alive(g).some((p) => p !== g.turn && env.present(p))) return startTurn(g, nextAfter(g, g.turn, env.present), env);
  return lose(g, g.turn, "time", null, env);
};

export const nextAlarm = (g: WordChain): number | null => (g.phase === "gameOver" ? null : Clock.alarmAt(g.timer));

/** Someone joined mid-game: they take a seat with full hearts. */
export const playerJoined = (g: WordChain, pid: string): WordChain =>
  g.phase === "gameOver" || g.seats.includes(pid) ? g : { ...g, seats: [...g.seats, pid], lives: { ...g.lives, [pid]: g.rules.lives } };

/** Someone left the room: they're out, and if it was their turn it passes on. */
export const playerLeft = (g: WordChain, pid: string, env: Env): WordChain => {
  if (!g.seats.includes(pid) || g.phase === "gameOver") return g;
  const wasTurn = g.turn === pid;
  const nextTurn = nextAfter(g, pid, env.present);
  const next: WordChain = {
    ...g,
    seats: g.seats.filter((p) => p !== pid),
    lives: Object.fromEntries(Object.entries(g.lives).filter(([p]) => p !== pid)),
    outOrder: g.outOrder.filter((p) => p !== pid),
    boos: g.boos.filter((p) => p !== pid),
    help: g.help.filter((p) => p !== pid),
  };
  if (alive(next).length <= 1) return { ...next, phase: "gameOver", timer: Clock.stopped, winner: alive(next)[0] ?? null };
  if (!wasTurn) return next;
  return g.phase === "turn" ? startTurn(next, nextTurn, env) : { ...next, turn: nextTurn };
};

/** Final places: the winner, then the last out, and so on. Ties never happen. */
export const finishOrder = (g: WordChain): string[] => [...alive(g), ...[...g.outOrder].reverse()];
