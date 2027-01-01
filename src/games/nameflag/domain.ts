// Name That Flag: the domain model. Pure functions on one immutable aggregate (FlagGame); no room,
// sockets, clock or randomness of its own (callers pass `now`, an `Rng` and who's awake).
//
// Ubiquitous language:
//   flag    – what the round is about: a country's or a US state's.
//   play    – what phones do: "name" it (type it, or ask for four names), "four" names to pick
//             from, or "find" its flag among four when the name is said.
//   climb   – a game that starts with famous flags and works up to ones for flag fans.
//   times   – what a round's points are multiplied by in a climb.
//   choices – the right answer and three others, the same four in the same order for everyone.
//   asked   – players who wanted the four names instead of typing: worth half.
//   in      – a player with nothing more to do this round: typed it right, or picked one.
import { type Seen, freshFirst, clip, Clock, Collect, refuse, Scores, type Rng } from "../../kit";
import { STATE_FLAGS, WORLD_FLAGS, choicesFor, flagById, judgeName, tierFlags, type Flag, type Tier } from "./flags";
import { HELPED_POINTS, MAX_NAME, POINTS } from "./points";

export type Phase = "guess" | "reveal" | "gameOver";
export type Play = "name" | "four" | "find";
export type Present = (pid: string) => boolean;
export type Level = Tier | "world" | "states";

export interface Rules {
  readonly flags: "climb" | "famous" | "world" | "states";
  readonly play: Play;
  readonly rounds: number;
  /** Seconds to answer; 0 means no clock. */
  readonly seconds: number;
  readonly readAloud: boolean;
}

/** What a player is in with: a typed name that was right, or the flag they picked. */
export type Answer = { readonly kind: "typed"; readonly text: string } | { readonly kind: "pick"; readonly flag: string };
export interface Try { readonly text: string; readonly close: boolean }
export interface Row {
  readonly right: boolean;
  readonly points: number;
  readonly typed: boolean;
  /** What they picked, or the last thing they typed; null if they never answered. */
  readonly said: string | null;
}

export interface FlagGame {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: number;
  /** Flags still to come, per level. */
  readonly decks: Readonly<Partial<Record<Level, ReadonlyArray<string>>>>;
  readonly flag: string;
  readonly choices: ReadonlyArray<string>;
  readonly asked: ReadonlyArray<string>;
  /** Wrong names typed so far, by player. */
  readonly tries: Readonly<Record<string, ReadonlyArray<Try>>>;
  readonly window: Collect.Window<Answer>;
  readonly scores: Scores.Points;
  readonly result: Readonly<Record<string, Row>> | null;
}

export const MIN_PLAYERS = 1;
const KEEP_TRIES = 6;

// ---------- policies ----------

const TIERS: ReadonlyArray<Tier> = [1, 2, 3];
/** A climb spends about the same number of rounds on each tier, easiest first. */
export const levelAt = (rules: Rules, round: number): Level =>
  rules.flags === "climb" ? TIERS[Math.min(2, Math.floor(((round - 1) * 3) / rules.rounds))] : rules.flags === "famous" ? 1 : rules.flags;
export const timesAt = (rules: Rules, round: number): number => (rules.flags === "climb" ? (levelAt(rules, round) as Tier) : 1);

const poolOf = (level: Level): ReadonlyArray<Flag> => (level === "world" ? WORLD_FLAGS : level === "states" ? STATE_FLAGS : tierFlags[level]);

// ---------- queries ----------

export const flagOf = (g: FlagGame): Flag => flagById(g.flag);
export const isSeated = (g: FlagGame, pid: string) => g.window.seated.includes(pid);
export const answerOf = (g: FlagGame, pid: string): Answer | null => g.window.box[pid] ?? null;
export const inNow = (g: FlagGame): string[] => Collect.entries(g.window).map(([p]) => p);
/** Does this player choose from four (always, or because they asked)? */
export const picksFromFour = (g: FlagGame, pid: string) => g.rules.play !== "name" || g.asked.includes(pid);
export const nextAlarm = (g: FlagGame): number | null => (g.phase === "guess" ? Collect.alarmAt(g.window) : null);
export const standings = (g: FlagGame, ids: ReadonlyArray<string>) => Scores.standings(g.scores, ids);

function rowOf(g: FlagGame, pid: string): Row {
  const a = answerOf(g, pid);
  const times = timesAt(g.rules, g.round);
  if (a?.kind === "typed") return { right: true, points: POINTS * times, typed: true, said: a.text };
  if (a) {
    const right = a.flag === g.flag;
    const worth = g.rules.play === "name" ? HELPED_POINTS : POINTS;
    return { right, points: right ? worth * times : 0, typed: false, said: flagById(a.flag).name };
  }
  return { right: false, points: 0, typed: true, said: g.tries[pid]?.at(-1)?.text ?? null };
}

// ---------- commands ----------

const deckFor = (level: Level, seen: Seen, rng: Rng): string[] => freshFirst(poolOf(level).map((f) => f.id), String, seen, rng);

function openRound(g: Pick<FlagGame, "rules" | "round" | "decks" | "scores">, players: ReadonlyArray<string>, now: number, rng: Rng, seen: Seen): FlagGame {
  const { rules, round, scores } = g;
  const level = levelAt(rules, round);
  // a deck is shuffled when its level first comes up; if it runs out, all of it comes back, the last one dealt last
  const deck = g.decks[level]?.length ? g.decks[level]! : deckFor(level, seen, rng);
  const [flag, ...rest] = deck;
  return {
    rules,
    round,
    scores,
    phase: "guess",
    decks: { ...g.decks, [level]: rest },
    flag,
    choices: choicesFor(flag, poolOf(level), level !== 1, rng),
    asked: [],
    tries: {},
    window: Collect.open<Answer>(players, now, rules.seconds > 0 ? rules.seconds * 1000 : null),
    result: null,
  };
}

const zeroes = (players: ReadonlyArray<string>) => Object.fromEntries(players.map((p) => [p, 0]));

export function newGame(rules: Rules, players: ReadonlyArray<string>, now: number, rng: Rng, seen: Seen = []): FlagGame {
  const levels = new Set(Array.from({ length: rules.rounds }, (_, i) => levelAt(rules, i + 1)));
  const decks = Object.fromEntries([...levels].map((l) => [l, deckFor(l, seen, rng)]));
  return openRound({ rules, round: 1, decks, scores: zeroes(players) }, players, now, rng, []);
}

const guessing = (g: FlagGame, pid: string) => {
  if (g.phase !== "guess") refuse("Time's up for this one");
  if (!isSeated(g, pid)) refuse("You're in next round");
};

/** Type a name. A wrong one costs nothing: try again, or ask for four names. */
export function type(g: FlagGame, pid: string, raw: string, now: number, present: Present): FlagGame {
  guessing(g, pid);
  const text = clip(raw, MAX_NAME);
  if (answerOf(g, pid) || !text) return g; // a second tap that crossed the first
  if (picksFromFour(g, pid)) refuse("Pick one of the four");
  const verdict = judgeName(text, g.flag);
  if (verdict === "right") return closeIfDone({ ...g, window: Collect.put(g.window, pid, { kind: "typed", text }) }, now, present);
  return { ...g, tries: { ...g.tries, [pid]: [...(g.tries[pid] ?? []), { text, close: verdict === "close" }].slice(-KEEP_TRIES) } };
}

/** Ask for the four names, for half the points. */
export function ask(g: FlagGame, pid: string): FlagGame {
  guessing(g, pid);
  return answerOf(g, pid) || picksFromFour(g, pid) ? g : { ...g, asked: [...g.asked, pid] };
}

/** Pick one of the four. Until the round closes, another tap changes it. */
export function pick(g: FlagGame, pid: string, i: number, now: number, present: Present): FlagGame {
  guessing(g, pid);
  if (!picksFromFour(g, pid)) refuse("Type it, or ask for four names");
  const flag = g.choices[i] ?? refuse("That's not one of the four");
  return closeIfDone({ ...g, window: Collect.put(g.window, pid, { kind: "pick", flag }) }, now, present);
}

/** Close the round and score it. */
export function reveal(g: FlagGame): FlagGame {
  if (g.phase !== "guess") return g;
  const result = Object.fromEntries(g.window.seated.map((pid) => [pid, rowOf(g, pid)]));
  return { ...g, phase: "reveal", result, scores: Object.entries(result).reduce((s, [p, r]) => Scores.addPoints(s, p, r.points), g.scores) };
}

const closeIfDone = (g: FlagGame, now: number, present: Present): FlagGame =>
  g.phase === "guess" && inNow(g).length > 0 && Collect.isClosed(g.window, now, present) ? reveal(g) : g;

/** Apply the clock. Also closes a round whose last missing player fell asleep. */
export const tick = (g: FlagGame, now: number, present: Present): FlagGame =>
  g.phase === "guess" && Clock.expired(g.window.timer, now) ? reveal(g) : closeIfDone(g, now, present);

/** A different flag for this round. */
export function skip(g: FlagGame, players: ReadonlyArray<string>, now: number, rng: Rng): FlagGame {
  if (g.phase !== "guess") refuse("This one is over already");
  return openRound(g, players, now, rng, [g.flag]);
}

/** After a reveal: the next flag, or the final scores after the last one. */
export function next(g: FlagGame, players: ReadonlyArray<string>, now: number, rng: Rng): FlagGame {
  if (g.phase !== "reveal") refuse("Show this one first");
  if (g.round >= g.rules.rounds) return { ...g, phase: "gameOver" };
  return openRound({ ...g, round: g.round + 1 }, players, now, rng, [g.flag]);
}

export function playAgain(g: FlagGame, players: ReadonlyArray<string>, now: number, rng: Rng): FlagGame {
  if (g.phase !== "gameOver") refuse("The game isn't over yet");
  return openRound({ ...g, round: 1, scores: zeroes(players) }, players, now, rng, [g.flag]);
}

export const addPlayer = (g: FlagGame, pid: string): FlagGame => (pid in g.scores ? g : { ...g, scores: { ...g.scores, [pid]: 0 } });

/** A player left: the round closes if everyone else is in. */
export const removePlayer = (g: FlagGame, pid: string, now: number, present: Present): FlagGame =>
  g.phase === "guess" ? closeIfDone({ ...g, window: Collect.unseat(g.window, pid) }, now, present) : g;
