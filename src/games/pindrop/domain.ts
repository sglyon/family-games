// Pin Drop: the domain model. Pure functions on one immutable aggregate (PinDrop); no room, sockets,
// clock or randomness of its own (callers pass `now`, an `Rng` and who's awake).
//
// Ubiquitous language:
//   place   – what to find this round: a continent, an ocean, a state, a country or a city.
//   level   – what kind of place, each with its own map: the globe or the USA.
//   climb   – a game that starts with continents and works up to the world's cities, a few of each.
//   times   – what a level's points are multiplied by in a climb: the hard ones count for more.
//   pin     – a player's guess: a point on the map. It can move until they lock it in.
//   locked  – a pin handed in. When the clock runs out, pins count whether locked or not.
//   off     – how far a pin is from the place: 0 anywhere inside it, else to its nearest edge.
import { type Seen, freshFirst, Clock, Collect, refuse, Scores, type Rng } from "../../kit";
import { kmOff, type LonLat, type MapId } from "./geo";
import { LEVELS, placeById, poolOf, type Level, type Place } from "./places";

export type Phase = "pin" | "reveal" | "gameOver";
export type Present = (pid: string) => boolean;

export interface Rules {
  readonly level: Level | "climb";
  /** Only places most families have heard of, or any on the list. */
  readonly places: "famous" | "all";
  /** Draw the borders between countries or states. */
  readonly borders: boolean;
  readonly rounds: number;
  /** Seconds to pin; 0 means no clock. */
  readonly seconds: number;
  readonly readAloud: boolean;
}

export interface Row { readonly at: LonLat; readonly km: number; readonly points: number }
export interface Result {
  readonly rows: Readonly<Record<string, Row>>;
  /** Closest pins this round (several when they're all as good as spot on). */
  readonly best: ReadonlyArray<string>;
}

type Decks = Readonly<Record<Level, ReadonlyArray<string>>>;

export interface PinDrop {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: number; // 1-based
  readonly decks: Decks; // place ids still to ask, next first
  readonly place: string;
  readonly pins: Readonly<Record<string, LonLat>>;
  /** Who has locked in, and the clock. */
  readonly window: Collect.Window<true>;
  readonly scores: Scores.Points;
  readonly result: Result | null;
}

export const MIN_PLAYERS = 1;

// ---------- policies ----------

export const mapOf = (level: Level): MapId => (level === "states" || level === "uscities" ? "us" : "world");

/** How far off still scores: `free` km cost nothing (a fingertip is wide), then the points fall
 *  away, down to about a third at `fade` km. */
const REACH: Record<Level, { free: number; fade: number }> = {
  continents: { free: 100, fade: 2500 },
  states: { free: 15, fade: 450 },
  countries: { free: 50, fade: 1500 },
  uscities: { free: 25, fade: 500 },
  cities: { free: 75, fade: 1800 },
};
export const MAX_POINTS = 100;
export const pointsFor = (level: Level, km: number): number => {
  const { free, fade } = REACH[level];
  return Math.round(MAX_POINTS * Math.exp(-Math.max(0, km - free) / fade));
};

const TIMES: Record<Level, number> = { continents: 1, states: 1, countries: 2, uscities: 2, cities: 3 };

/** A climb spends the same number of rounds on each level, easiest first. */
export const levelAt = (rules: Rules, round: number): Level =>
  rules.level === "climb" ? LEVELS[Math.min(LEVELS.length - 1, Math.floor(((round - 1) * LEVELS.length) / rules.rounds))] : rules.level;
export const timesAt = (rules: Rules, round: number): number => (rules.level === "climb" ? TIMES[levelAt(rules, round)] : 1);

// ---------- queries ----------

export const placeOf = (g: PinDrop): Place => placeById(g.place);
export const isSeated = (g: PinDrop, pid: string) => g.window.seated.includes(pid);
export const lockedNow = (g: PinDrop): string[] => Collect.entries(g.window).map(([p]) => p);
export const isLocked = (g: PinDrop, pid: string) => Collect.has(g.window, pid);
export const nextAlarm = (g: PinDrop): number | null => (g.phase === "pin" ? Collect.alarmAt(g.window) : null);
export const standings = (g: PinDrop, ids: ReadonlyArray<string>) => Scores.standings(g.scores, ids);

/** Every pin against the place. */
export function judge(place: Place, times: number, pins: Readonly<Record<string, LonLat>>): Result {
  const rows = Object.fromEntries(
    Object.entries(pins).map(([pid, at]) => {
      const km = kmOff(mapOf(place.level), place, at);
      return [pid, { at, km, points: pointsFor(place.level, km) * times }];
    }),
  );
  // a fingertip's width off is as good as spot on, so those share the honors
  return { rows, best: Scores.leaders(Object.keys(rows), (p) => -Math.max(rows[p].km, REACH[place.level].free)) };
}

// ---------- commands ----------

const deckFor = (rules: Rules, level: Level, seen: Seen, rng: Rng): string[] =>
  freshFirst(poolOf(level, rules.places === "famous").map((p) => p.id), String, seen, rng);

function openRound(g: Omit<PinDrop, "phase" | "place" | "pins" | "window" | "result">, players: ReadonlyArray<string>, now: number, rng: Rng, asked: string | null): PinDrop {
  const level = levelAt(g.rules, g.round);
  // once a level's deck runs out, all of it comes back, the place just asked last
  const deck = g.decks[level].length ? g.decks[level] : deckFor(g.rules, level, asked ? [asked] : [], rng);
  const [place, ...rest] = deck;
  return {
    ...g,
    phase: "pin",
    decks: { ...g.decks, [level]: rest },
    place,
    pins: {},
    window: Collect.open<true>(players, now, g.rules.seconds > 0 ? g.rules.seconds * 1000 : null),
    result: null,
  };
}

const zeroes = (players: ReadonlyArray<string>) => Object.fromEntries(players.map((p) => [p, 0]));

export function newGame(rules: Rules, players: ReadonlyArray<string>, now: number, rng: Rng, seen: Seen = []): PinDrop {
  const decks = Object.fromEntries(LEVELS.map((l) => [l, deckFor(rules, l, seen, rng)])) as unknown as Decks;
  return openRound({ rules, round: 1, decks, scores: zeroes(players) }, players, now, rng, null);
}

const guessing = (g: PinDrop, pid: string) => {
  if (g.phase !== "pin") refuse("Time's up for this one");
  if (!isSeated(g, pid)) refuse("You're in next round");
};

/** Put the pin somewhere, or move it. A tap that crossed "Lock it in" on a slow network does nothing. */
export function pin(g: PinDrop, pid: string, at: LonLat): PinDrop {
  guessing(g, pid);
  if (!(Math.abs(at[0]) <= 180 && Math.abs(at[1]) <= 90)) refuse("That's off the map");
  return isLocked(g, pid) ? g : { ...g, pins: { ...g.pins, [pid]: at } };
}

export function lock(g: PinDrop, pid: string, present: Present, now: number): PinDrop {
  guessing(g, pid);
  if (!(pid in g.pins)) refuse("Tap the map first");
  return closeIfDone({ ...g, window: Collect.put(g.window, pid, true as const) }, now, present);
}

/** Second thoughts: the pin stays, but can move again. */
export function unlock(g: PinDrop, pid: string): PinDrop {
  guessing(g, pid);
  return { ...g, window: Collect.take(g.window, pid) };
}

/** Close the round and score every pin on the map. */
export function reveal(g: PinDrop): PinDrop {
  if (g.phase !== "pin") return g;
  const result = judge(placeOf(g), timesAt(g.rules, g.round), g.pins);
  return { ...g, phase: "reveal", result, scores: Object.entries(result.rows).reduce((s, [p, r]) => Scores.addPoints(s, p, r.points), g.scores) };
}

const closeIfDone = (g: PinDrop, now: number, present: Present): PinDrop =>
  g.phase === "pin" && lockedNow(g).length > 0 && Collect.isClosed(g.window, now, present) ? reveal(g) : g;

/** Apply the clock. Also closes a round whose last missing player fell asleep. */
export const tick = (g: PinDrop, now: number, present: Present): PinDrop =>
  g.phase === "pin" && Clock.expired(g.window.timer, now) ? reveal(g) : closeIfDone(g, now, present);

/** A different place for this round. */
export function skip(g: PinDrop, players: ReadonlyArray<string>, now: number, rng: Rng): PinDrop {
  if (g.phase !== "pin") refuse("This one is over already");
  return openRound(g, players, now, rng, g.place);
}

/** After a reveal: the next round, or the final scores after the last one. */
export function next(g: PinDrop, players: ReadonlyArray<string>, now: number, rng: Rng): PinDrop {
  if (g.phase !== "reveal") refuse("Show this one first");
  if (g.round >= g.rules.rounds) return { ...g, phase: "gameOver" };
  return openRound({ ...g, round: g.round + 1 }, players, now, rng, g.place);
}

export function playAgain(g: PinDrop, players: ReadonlyArray<string>, now: number, rng: Rng): PinDrop {
  if (g.phase !== "gameOver") refuse("The game isn't over yet");
  return openRound({ ...g, round: 1, scores: zeroes(players) }, players, now, rng, g.place);
}

export const addPlayer = (g: PinDrop, pid: string): PinDrop => (pid in g.scores ? g : { ...g, scores: { ...g.scores, [pid]: 0 } });

/** A player left: their pin goes, and the round closes if everyone else is in. */
export function removePlayer(g: PinDrop, pid: string, now: number, present: Present): PinDrop {
  if (g.phase !== "pin") return g;
  const { [pid]: _, ...pins } = g.pins;
  return closeIfDone({ ...g, pins, window: Collect.unseat(g.window, pid) }, now, present);
}
