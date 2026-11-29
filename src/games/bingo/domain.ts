// Family Bingo: the rules, with no room in sight.
//
// The TV calls numbers or pictures one at a time. Every player has their own card (a guest on a
// shared phone too) and daubs a square when it's called; little ones can switch on auto-daub. Get
// the round's pattern (a line, the four corners, an X, the frame, or the whole card) and tap BINGO.
// The server checks the card: only called squares count. Anyone else who has it on the same call
// gets a few seconds to shout too, and they share the round. New cards every round; the most
// rounds won wins.
//
// The game is an immutable value: every command returns the next Bingo. The adapter (index.ts)
// keeps it in the room's mutable box.
import { Clock, refuse, refuseUnless, Scores, shuffle, type Rng } from "../../kit";
import { picturesOf, type DeckId } from "./deck";

export type Size = 3 | 4 | 5;
export type Pace = "relaxed" | "normal" | "quick" | "manual";
export type PatternId = "line" | "corners" | "x" | "frame" | "blackout";
export type PatternOpt = PatternId | "ladder";

export interface Rules {
  readonly deck: DeckId;
  readonly size: Size;
  readonly pattern: PatternOpt;
  readonly rounds: number;
  readonly pace: Pace;
  /** Auto-daub for everyone to start with (each player can still switch it on their card). */
  readonly autoDaub: boolean;
  readonly readAloud: boolean;
}

export type Phase = "ready" | "calling" | "bingo" | "roundOver" | "gameOver";

/** The free middle square. */
export const FREE = -1;

export interface Card {
  /** Row by row: a number, or for picture decks an index into the deck's pictures; FREE in the middle. */
  readonly cells: ReadonlyArray<number>;
  /** Cell indexes this player daubed by hand. */
  readonly daubs: ReadonlyArray<number>;
}

export interface RoundResult {
  readonly pattern: PatternId;
  readonly winners: ReadonlyArray<string>;
}

export interface Bingo {
  readonly rules: Rules;
  readonly phase: Phase;
  /** 1-based. */
  readonly round: number;
  readonly pattern: PatternId;
  /** Everything that can be called this round, in call order. */
  readonly order: ReadonlyArray<number>;
  /** How many of `order` have been called. */
  readonly called: number;
  readonly cards: Readonly<Record<string, Card>>;
  /** Who has auto-daub on (kept from round to round). */
  readonly auto: Readonly<Record<string, boolean>>;
  /** The clock for whatever the phase waits on: the countdown, the next call, the BINGO window, the break. */
  readonly timer: Clock.Timer;
  /** This round's BINGOs, in the order they were shouted. */
  readonly winners: ReadonlyArray<string>;
  readonly points: Readonly<Record<string, number>>;
  readonly history: ReadonlyArray<RoundResult>;
  /** Everyone who has played, in join order (for the scoreboard). */
  readonly ids: ReadonlyArray<string>;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
}

export const MIN_PLAYERS = 1;
export const READY_MS = 5000;
/** After the first good BINGO, how long anyone else who has it on the same call can shout too. */
export const GRACE_MS = 5000;
export const ROUND_MS = 9000;
/** Once everything is called, how long to wait for someone to notice before the round ends. */
export const LAST_CHANCE_MS = 20_000;
export const PACE_MS: Readonly<Record<Exclude<Pace, "manual">, number>> = { relaxed: 13_000, normal: 9000, quick: 6000 };
export const callMs = (pace: Pace): number | null => (pace === "manual" ? null : PACE_MS[pace]);

/** The free middle square on odd cards. */
export const hasFree = (size: number) => size % 2 === 1;
export const freeIndex = (size: number) => (hasFree(size) ? (size * size - 1) / 2 : -1);

/** Numbers per column: the classic 15 on a 5x5 card (B 1-15 ... O 61-75), fewer on small cards so calls hit. */
export const columnWidth = (size: number) => (size === 5 ? 15 : size * 3);
/** How many pictures are in play each round, by card size (smaller cards, smaller bag). */
export const PICTURE_BAG: Readonly<Record<Size, number>> = { 3: 18, 4: 30, 5: 36 };

/** The patterns a round can ask for, in the order the ladder climbs before its blackout finale. */
export const LADDER: ReadonlyArray<PatternId> = ["line", "corners", "x", "frame"];

export const patternFor = (rules: Pick<Rules, "pattern" | "rounds">, round: number): PatternId => {
  if (rules.pattern !== "ladder") return rules.pattern;
  if (round >= rules.rounds) return "blackout";
  return LADDER[(round - 1) % LADDER.length];
};

// ---------- patterns ----------

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** The ways to win: any one of these sets of cells, all covered. */
export const waysToWin = (pattern: PatternId, size: number): number[][] => {
  const s = size;
  const rows = range(s).map((r) => range(s).map((c) => r * s + c));
  const cols = range(s).map((c) => range(s).map((r) => r * s + c));
  const diag = range(s).map((i) => i * s + i);
  const anti = range(s).map((i) => i * s + (s - 1 - i));
  switch (pattern) {
    case "line":
      return [...rows, ...cols, diag, anti];
    case "corners":
      return [[0, s - 1, s * (s - 1), s * s - 1]];
    case "x":
      return [[...new Set([...diag, ...anti])]];
    case "frame":
      return [range(s * s).filter((i) => i < s || i >= s * (s - 1) || i % s === 0 || i % s === s - 1)];
    case "blackout":
      return [range(s * s)];
  }
};

/** The keys called so far this round. */
export const calledKeys = (g: Pick<Bingo, "order" | "called">): ReadonlyArray<number> => g.order.slice(0, g.called);

/** Which cells count for this player: free, or called and daubed (auto-daub daubs every called one). */
export const coverOf = (card: Card, called: ReadonlySet<number>, auto: boolean): boolean[] => {
  const daubed = new Set(card.daubs);
  return card.cells.map((k, i) => k === FREE || (called.has(k) && (auto || daubed.has(i))));
};

/** The first way to win this cover completes, or null. */
export const winningLine = (pattern: PatternId, size: number, cover: ReadonlyArray<boolean>): number[] | null =>
  waysToWin(pattern, size).find((w) => w.every((i) => cover[i])) ?? null;

/** Fewest squares still to be called for this card to win (0: it could BINGO now). */
export const needs = (pattern: PatternId, size: number, card: Card, called: ReadonlySet<number>): number => {
  const ok = card.cells.map((k) => k === FREE || called.has(k));
  return Math.min(...waysToWin(pattern, size).map((w) => w.filter((i) => !ok[i]).length));
};

// ---------- dealing ----------

/** This round's bag: every key that can be called, before shuffling. */
export const bagFor = (rules: Pick<Rules, "deck" | "size">, rng: Rng): number[] => {
  if (rules.deck === "numbers") return range(rules.size * columnWidth(rules.size)).map((i) => i + 1);
  const pics = picturesOf(rules.deck);
  return shuffle(range(pics.length), rng).slice(0, Math.min(pics.length, PICTURE_BAG[rules.size]));
};

/** One card from the bag. Numbers keep to their columns (B is 1-15 ...), sorted down each column. */
export const dealCard = (rules: Pick<Rules, "deck" | "size">, bag: ReadonlyArray<number>, rng: Rng): number[] => {
  const s = rules.size;
  const free = freeIndex(s);
  const cells = new Array<number>(s * s).fill(FREE);
  if (rules.deck === "numbers") {
    const w = columnWidth(s);
    for (let c = 0; c < s; c++) {
      const col = shuffle(range(w).map((i) => c * w + i + 1), rng).slice(0, s).sort((a, b) => a - b);
      for (let r = 0; r < s; r++) cells[r * s + c] = col[r];
    }
  } else {
    const picks = shuffle(bag, rng);
    let j = 0;
    for (let i = 0; i < s * s; i++) if (i !== free) cells[i] = picks[j++];
  }
  if (free >= 0) cells[free] = FREE;
  return cells;
};

const cardKey = (cells: ReadonlyArray<number>) => [...cells].sort((a, b) => a - b).join(",");

/** Cards for everyone, all different (a few retries is plenty: there are millions of cards). */
const dealAll = (rules: Rules, bag: ReadonlyArray<number>, pids: ReadonlyArray<string>, rng: Rng, taken: Set<string> = new Set()): Record<string, Card> => {
  const out: Record<string, Card> = {};
  for (const pid of pids) {
    let cells = dealCard(rules, bag, rng);
    for (let t = 0; t < 30 && taken.has(cardKey(cells)); t++) cells = dealCard(rules, bag, rng);
    taken.add(cardKey(cells));
    out[pid] = { cells, daubs: [] };
  }
  return out;
};

// ---------- setting up ----------

const deal = (g: Omit<Bingo, "order" | "called" | "cards" | "pattern" | "phase" | "timer" | "winners">, players: ReadonlyArray<string>, env: Env): Bingo => {
  const bag = bagFor(g.rules, env.rng);
  return {
    ...g,
    phase: "ready",
    pattern: patternFor(g.rules, g.round),
    order: shuffle(bag, env.rng),
    called: 0,
    cards: dealAll(g.rules, bag, players, env.rng),
    timer: Clock.running(env.now, READY_MS),
    winners: [],
  };
};

export const start = (rules: Rules, players: ReadonlyArray<string>, env: Env): Bingo => {
  refuseUnless(players.length >= MIN_PLAYERS, "Bingo needs at least one player");
  return deal(
    { rules, round: 1, auto: Object.fromEntries(players.map((pid) => [pid, rules.autoDaub])), points: {}, history: [], ids: [...players] },
    players,
    env,
  );
};

/** Someone joined mid-game: give them a card for this round (cards aren't secret, so nothing to hide). */
export const join = (g: Bingo, pid: string, env: Env): Bingo => {
  if (g.phase === "gameOver" || g.cards[pid]) return g;
  const bag = [...g.order];
  const taken = new Set(Object.values(g.cards).map((c) => cardKey(c.cells)));
  return {
    ...g,
    cards: { ...g.cards, ...dealAll(g.rules, bag, [pid], env.rng, taken) },
    auto: pid in g.auto ? g.auto : { ...g.auto, [pid]: g.rules.autoDaub },
    ids: g.ids.includes(pid) ? g.ids : [...g.ids, pid],
  };
};

// ---------- calling ----------

const callNext = (g: Bingo, now: number): Bingo => {
  if (g.called >= g.order.length) return g;
  const called = g.called + 1;
  const last = called >= g.order.length;
  const every = callMs(g.rules.pace);
  const timer = last ? Clock.running(now, LAST_CHANCE_MS) : every === null ? Clock.stopped : Clock.running(now, every);
  return { ...g, phase: "calling", called, timer };
};

const finishRound = (g: Bingo, now: number): Bingo => {
  const points = g.winners.reduce((p, pid) => Scores.addPoints(p, pid, 1), g.points as Scores.Points);
  const history = [...g.history, { pattern: g.pattern, winners: g.winners }];
  const done = { ...g, points, history };
  return g.round >= g.rules.rounds
    ? { ...done, phase: "gameOver", timer: Clock.stopped }
    : { ...done, phase: "roundOver", timer: Clock.running(now, ROUND_MS) };
};

const nextRound = (g: Bingo, players: ReadonlyArray<string>, env: Env): Bingo =>
  deal({ ...g, round: g.round + 1, ids: [...new Set([...g.ids, ...players])] }, players, env);

/** Apply an expired clock. `players` is who's in the room now (for the next round's cards). */
export const tick = (g: Bingo, players: ReadonlyArray<string>, env: Env): Bingo => {
  if (!Clock.expired(g.timer, env.now)) return g;
  switch (g.phase) {
    case "ready":
      return callNext(g, env.now);
    case "calling":
      // Everything's called and nobody shouted: the round ends without a winner.
      return g.called >= g.order.length ? finishRound(g, env.now) : callNext(g, env.now);
    case "bingo":
      return finishRound(g, env.now);
    case "roundOver":
      return nextRound(g, players, env);
    case "gameOver":
      return g;
  }
};

/** The host or helper calls the next one now (manual pace, or to hurry things along). */
export const next = (g: Bingo, players: ReadonlyArray<string>, env: Env): Bingo => {
  refuseUnless(!Clock.isPaused(g.timer), "Resume first");
  switch (g.phase) {
    case "ready":
    case "calling":
      refuseUnless(g.called < g.order.length, "That's everything! Check your cards");
      return callNext(g, env.now);
    case "roundOver":
      return nextRound(g, players, env);
    default:
      return refuse(g.phase === "bingo" ? "Checking a BINGO!" : "The game is over");
  }
};

// ---------- players ----------

const cardOf = (g: Bingo, pid: string): Card => g.cards[pid] ?? refuse("You'll get a card next round");

export const daub = (g: Bingo, pid: string, cell: number): Bingo => {
  const card = cardOf(g, pid);
  refuseUnless(g.phase === "calling" || g.phase === "bingo", g.phase === "ready" ? "Wait for the first call!" : "This round is over");
  refuseUnless(Number.isInteger(cell) && cell >= 0 && cell < card.cells.length, "Tap a square on your card");
  const key = card.cells[cell];
  if (key === FREE) return g;
  const on = card.daubs.includes(cell);
  if (!on) refuseUnless(calledKeys(g).includes(key), "Not called yet! Listen for it");
  const daubs = on ? card.daubs.filter((i) => i !== cell) : [...card.daubs, cell];
  return { ...g, cards: { ...g.cards, [pid]: { ...card, daubs } } };
};

export const setAuto = (g: Bingo, pid: string, on: boolean): Bingo => {
  cardOf(g, pid);
  return { ...g, auto: { ...g.auto, [pid]: on } };
};

/** The winning cells on this player's card right now, or null. */
export const bingoOf = (g: Bingo, pid: string): number[] | null => {
  const card = g.cards[pid];
  if (!card) return null;
  return winningLine(g.pattern, g.rules.size, coverOf(card, new Set(calledKeys(g)), g.auto[pid] ?? false));
};

export const claim = (g: Bingo, pid: string, env: Pick<Env, "now">): Bingo => {
  cardOf(g, pid);
  refuseUnless(g.phase === "calling" || g.phase === "bingo", g.phase === "ready" ? "Nothing's been called yet!" : "Too late! This round is over");
  if (g.winners.includes(pid)) return g;
  refuseUnless(bingoOf(g, pid) !== null, "Not yet! Keep listening");
  const winners = [...g.winners, pid];
  return g.phase === "calling" ? { ...g, phase: "bingo", winners, timer: Clock.running(env.now, GRACE_MS) } : { ...g, winners };
};

export const togglePause = (g: Bingo, now: number): Bingo => {
  refuseUnless(g.phase !== "gameOver", "The game is over");
  return { ...g, timer: Clock.togglePause(g.timer, now) };
};

export const playAgain = (g: Bingo, players: ReadonlyArray<string>, env: Env): Bingo => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  return start(g.rules, players, env);
};

export const nextAlarm = (g: Bingo): number | null => (g.phase === "gameOver" ? null : Clock.alarmAt(g.timer));

/** Rounds won, best first. */
export const standings = (g: Bingo, present: (pid: string) => boolean = () => true): Scores.Standing[] =>
  Scores.standings(g.points, g.ids.filter((pid) => present(pid) || (g.points[pid] ?? 0) > 0));

/** Players one square away from winning (by what's been called), for the TV's "so close" row. */
export const close = (g: Bingo): string[] => {
  const called = new Set(calledKeys(g));
  return Object.entries(g.cards).filter(([, c]) => needs(g.pattern, g.rules.size, c, called) === 1).map(([pid]) => pid);
};
