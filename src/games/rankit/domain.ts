// Rank It: the domain model. Pure functions on one immutable aggregate (RankIt); no room, sockets,
// clock or randomness of its own (callers pass `now`, an `Rng` and who's awake).
//
// Ubiquitous language:
//   topic    – what's being ranked ("Pizza toppings"), with a top label ("Yummiest") and a bottom one.
//   items    – the 4 or 5 things dealt from the topic this round, in the order the screens list them.
//   order    – one player's ranking: item indices, #1 first. A draft grows a tap at a time.
//   locked   – a full order the player has handed in. Tapping again takes it back out.
//   ranker   – (guess mode) the player whose order is the answer. Everyone else guesses it.
//   crowd    – (crowd mode) nobody is the ranker; the answer is the table's average order.
//   answer   – the order guesses are scored against: the ranker's, or the crowd's.
//   spot     – one position in the answer. A guess hits a spot when it has the same item there.
//   seated   – the players dealt into this round. Late joiners sit out until the next one.
import { Clock, Collect, refuse, Scores, shuffle, type Rng } from "../../kit";
import { TOPICS, type Item, type Topic } from "./topics";

export type Mode = "guess" | "crowd";
export type Phase = "rank" | "reveal" | "gameOver";
export type Present = (pid: string) => boolean;
export type Order = ReadonlyArray<number>;

export interface Rules {
  readonly mode: Mode;
  /** Items per round (4 or 5). */
  readonly items: number;
  /** Rounds to play; 0 means everyone ranks once (guess mode) or one per player (crowd). */
  readonly rounds: number;
  /** Seconds to rank; 0 means no clock (closes when everyone is in, or the host reveals). */
  readonly seconds: number;
  readonly readAloud: boolean;
}

export interface Row {
  /** Which spots this player's order hit, top first. */
  readonly hits: ReadonlyArray<boolean>;
  readonly points: number;
}

export interface Result {
  /** The answer, #1 first; null when the ranker never finished (nobody scores). */
  readonly answer: Order | null;
  /** Crowd mode: each item's average spot (1-based), by item index. */
  readonly avg: ReadonlyArray<number> | null;
  /** Per spot of the answer: who put the right item there. */
  readonly spotHits: ReadonlyArray<ReadonlyArray<string>>;
  /** Everyone who handed in a full order (the ranker too, in crowd mode). */
  readonly rows: Readonly<Record<string, Row>>;
  /** Best guessers this round (several on a tie; empty if nobody hit anything). */
  readonly best: ReadonlyArray<string>;
  readonly deltas: Readonly<Record<string, number>>;
}

export interface RankIt {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: number; // 1-based
  readonly totalRounds: number;
  /** Ranker rotation (guess mode), join order; late joiners go to the back. */
  readonly rota: ReadonlyArray<string>;
  /** How many turns the rota has taken; this round's ranker is rota[turn % rota.length]. */
  readonly turn: number;
  readonly ranker: string | null;
  readonly deck: ReadonlyArray<number>; // topic indices still to play, next first
  readonly topic: number;
  readonly items: ReadonlyArray<Item>;
  /** Everyone's order so far, full or not. */
  readonly drafts: Readonly<Record<string, Order>>;
  /** Who has locked in, and the clock. */
  readonly window: Collect.Window<true>;
  readonly scores: Scores.Points;
  readonly result: Result | null;
}

export const POINTS = { spot: 1, perfect: 2 } as const;
export const MIN_PLAYERS = 2;

export const topicOf = (g: RankIt): Topic => TOPICS[g.topic];
export const isSeated = (g: RankIt, pid: string) => g.window.seated.includes(pid);
export const lockedNow = (g: RankIt): string[] => Collect.entries(g.window).map(([p]) => p);
export const draftOf = (g: RankIt, pid: string): Order => g.drafts[pid] ?? [];
export const isLocked = (g: RankIt, pid: string) => Collect.has(g.window, pid);

// ---------- policies ----------

/** The crowd's order: items by average spot (lower is higher), ties to more #1 votes, then list order. */
export function crowdOrder(n: number, orders: ReadonlyArray<Order>): { answer: number[]; avg: number[] } {
  const sum = Array.from({ length: n }, () => 0);
  const firsts = Array.from({ length: n }, () => 0);
  for (const o of orders) {
    o.forEach((item, spot) => (sum[item] += spot + 1));
    firsts[o[0]] += 1;
  }
  const avg = sum.map((s) => (orders.length ? s / orders.length : 0));
  const answer = avg.map((_, i) => i).sort((a, b) => avg[a] - avg[b] || firsts[b] - firsts[a] || a - b);
  return { answer, avg };
}

/** One order against the answer: a point per spot hit, a bonus for all of them. */
export function grade(answer: Order, order: Order): Row {
  const hits = answer.map((item, spot) => order[spot] === item);
  const n = hits.filter(Boolean).length;
  return { hits, points: n * POINTS.spot + (n === answer.length ? POINTS.perfect : 0) };
}

/**
 * Score a closed round. Guess mode: every full order but the ranker's is graded against the
 * ranker's, and the ranker scores as much as their best guesser (the family that knows you best
 * pays you back). Crowd mode: everyone's full order is graded against the crowd's.
 */
export function score(mode: Mode, n: number, seated: ReadonlyArray<string>, drafts: Readonly<Record<string, Order>>, ranker: string | null): Result {
  const full = seated.filter((p) => drafts[p]?.length === n);
  const guessers = mode === "guess" ? full.filter((p) => p !== ranker) : full;
  const truth =
    mode === "guess"
      ? { answer: ranker !== null && drafts[ranker]?.length === n ? [...drafts[ranker]] : null, avg: null }
      : full.length
        ? crowdOrder(n, full.map((p) => drafts[p]))
        : { answer: null, avg: null };
  if (truth.answer === null) return { answer: null, avg: null, spotHits: [], rows: {}, best: [], deltas: {} };
  const answer = truth.answer;
  const rows = Object.fromEntries(guessers.map((p) => [p, grade(answer, drafts[p])]));
  const top = Math.max(0, ...guessers.map((p) => rows[p].points));
  const best = top > 0 ? guessers.filter((p) => rows[p].points === top) : [];
  const deltas: Record<string, number> = {};
  for (const p of guessers) if (rows[p].points) deltas[p] = rows[p].points;
  if (mode === "guess" && ranker !== null && top > 0) deltas[ranker] = top;
  return {
    answer,
    avg: truth.avg,
    spotHits: answer.map((_, spot) => guessers.filter((p) => rows[p].hits[spot])),
    rows,
    best,
    deltas,
  };
}

/** A permutation check for an order of `n` items. */
export const isOrder = (n: number, o: ReadonlyArray<number>): boolean =>
  o.length === n && new Set(o).size === n && o.every((i) => Number.isInteger(i) && i >= 0 && i < n);

// ---------- dealing ----------

/** Draw the next topic, reshuffling the whole list once it runs out. */
function drawTopic(deck: ReadonlyArray<number>, rng: Rng, avoid: number | null): { topic: number; deck: number[] } {
  let rest = [...deck];
  if (!rest.length) {
    rest = shuffle(TOPICS.map((_, i) => i), rng);
    if (rest[0] === avoid && rest.length > 1) rest.push(rest.shift()!);
  }
  const [topic, ...more] = rest;
  return { topic, deck: more };
}

const deal = (topic: number, n: number, rng: Rng): Item[] => shuffle([...TOPICS[topic].pool], rng).slice(0, n);

type Base = Omit<RankIt, "window" | "drafts" | "result" | "phase" | "ranker" | "topic" | "items" | "deck">;

/** The ranker for `turn`, skipping nobody: the rota only holds players still in the room. */
const rankerAt = (rota: ReadonlyArray<string>, turn: number): string | null => (rota.length ? rota[turn % rota.length] : null);

function openRound(g: Base & { deck: ReadonlyArray<number> }, seated: ReadonlyArray<string>, now: number, rng: Rng, avoid: number | null): RankIt {
  const { topic, deck } = drawTopic(g.deck, rng, avoid);
  const ranker = g.rules.mode === "guess" ? rankerAt(g.rota, g.turn) : null;
  return {
    ...g,
    phase: "rank",
    deck,
    topic,
    items: deal(topic, g.rules.items, rng),
    ranker,
    drafts: {},
    window: Collect.open<true>(seated, now, g.rules.seconds > 0 ? g.rules.seconds * 1000 : null),
    result: null,
  };
}

// ---------- commands ----------

export function newGame(rules: Rules, players: ReadonlyArray<string>, now: number, rng: Rng): RankIt {
  const totalRounds = rules.rounds > 0 ? rules.rounds : Math.max(1, players.length);
  return openRound(
    { rules, round: 1, totalRounds, rota: [...players], turn: 0, deck: [], scores: Object.fromEntries(players.map((p) => [p, 0])) },
    players,
    now,
    rng,
    null,
  );
}

function edit(g: RankIt, pid: string, order: Order, present: Present, now: number): RankIt {
  if (g.phase !== "rank") refuse("Ranking is closed");
  if (!isSeated(g, pid)) refuse("You're in next round");
  return closeIfDone({ ...g, drafts: { ...g.drafts, [pid]: order }, window: Collect.take(g.window, pid) }, now, present);
}

/** Tap an item: it takes the next spot, or, if already placed, comes back off (later ones move up). */
/** `put`: true from the tray (only ever adds), false from a spot (only ever takes off). A tap that
 *  crossed an earlier one on a slow network then does nothing, instead of undoing it. */
export function tap(g: RankIt, pid: string, item: number, present: Present, now: number, put?: boolean): RankIt {
  if (!Number.isInteger(item) || item < 0 || item >= g.items.length) refuse("That's not on the list");
  const d = draftOf(g, pid);
  const has = d.includes(item);
  if (put === has) return g;
  return edit(g, pid, has ? d.filter((i) => i !== item) : [...d, item], present, now);
}

/** Start over. */
export const clear = (g: RankIt, pid: string, present: Present, now: number): RankIt => edit(g, pid, [], present, now);

/** Hand in a full order. Can be taken back by tapping again until the round closes. */
export function lock(g: RankIt, pid: string, present: Present, now: number): RankIt {
  if (g.phase !== "rank") refuse("Ranking is closed");
  if (!isSeated(g, pid)) refuse("You're in next round");
  if (draftOf(g, pid).length !== g.items.length) refuse("Put every one in a spot first");
  return closeIfDone({ ...g, window: Collect.put(g.window, pid, true as const) }, now, present);
}

/** Close the round now and score it, even if some orders are missing. */
export function reveal(g: RankIt): RankIt {
  if (g.phase !== "rank") return g;
  const result = score(g.rules.mode, g.items.length, g.window.seated, g.drafts, g.ranker);
  return { ...g, phase: "reveal", result, scores: Object.entries(result.deltas).reduce((s, [p, n]) => Scores.addPoints(s, p, n), g.scores) };
}

/** Closes on its own when everyone awake is in, but in guess mode never before the ranker is. */
const ready = (g: RankIt, now: number, present: Present): boolean =>
  lockedNow(g).length > 0 && Collect.isClosed(g.window, now, present) && (g.ranker === null || isLocked(g, g.ranker));

const closeIfDone = (g: RankIt, now: number, present: Present): RankIt => (g.phase === "rank" && ready(g, now, present) ? reveal(g) : g);

/** Apply the clock. Also closes a round whose last missing player fell asleep. */
export function tick(g: RankIt, now: number, present: Present): RankIt {
  if (g.phase !== "rank") return g;
  return Clock.expired(g.window.timer, now) ? reveal(g) : closeIfDone(g, now, present);
}

export const nextAlarm = (g: RankIt): number | null => (g.phase === "rank" ? Collect.alarmAt(g.window) : null);

/** A different topic for this round (it didn't fit the table); orders so far are dropped. */
export function swapTopic(g: RankIt, players: ReadonlyArray<string>, now: number, rng: Rng): RankIt {
  if (g.phase !== "rank") refuse("You can only change the topic while ranking");
  return openRound(g, players, now, rng, g.topic);
}

/** Give this round to the next player in the rota (guess mode): the ranker isn't here or wants a pass. */
export function passRanker(g: RankIt, players: ReadonlyArray<string>, now: number, rng: Rng): RankIt {
  if (g.phase !== "rank") refuse("You can only pass while ranking");
  if (g.rules.mode !== "guess") refuse("Everyone ranks in this mode");
  return openRound({ ...g, turn: g.turn + 1 }, players, now, rng, g.topic);
}

/** After a reveal: the next round, or the final scores after the last one. */
export function next(g: RankIt, players: ReadonlyArray<string>, now: number, rng: Rng): RankIt {
  if (g.phase !== "reveal") refuse("Reveal this one first");
  if (g.round >= g.totalRounds) return { ...g, phase: "gameOver" };
  return openRound({ ...g, round: g.round + 1, turn: g.turn + 1 }, players, now, rng, g.topic);
}

export function playAgain(g: RankIt, players: ReadonlyArray<string>, now: number, rng: Rng): RankIt {
  if (g.phase !== "gameOver") refuse("The game isn't over yet");
  const totalRounds = g.rules.rounds > 0 ? g.rules.rounds : Math.max(1, players.length);
  return openRound(
    { ...g, round: 1, totalRounds, turn: g.turn + 1, scores: Object.fromEntries(players.map((p) => [p, 0])) },
    players,
    now,
    rng,
    g.topic,
  );
}

/** A late joiner scores from now on and joins the back of the ranker rota. */
export const addPlayer = (g: RankIt, pid: string): RankIt => ({
  ...g,
  scores: pid in g.scores ? g.scores : { ...g.scores, [pid]: 0 },
  rota: g.rota.includes(pid) ? g.rota : [...g.rota, pid],
});

/**
 * A player left: out of the rota, their order dropped. If they were ranking, the round goes to
 * whoever is next in the rota; otherwise it closes if everyone else is in.
 */
export function removePlayer(g: RankIt, pid: string, players: ReadonlyArray<string>, now: number, present: Present, rng: Rng): RankIt {
  const at = g.rota.indexOf(pid);
  const cur = g.rota.length ? g.turn % g.rota.length : 0;
  const rota = g.rota.filter((p) => p !== pid);
  // keep the same next ranker: removing someone before the current spot shifts it back one
  const turn = at >= 0 && at < cur ? cur - 1 : cur;
  const g1: RankIt = { ...g, rota, turn };
  if (g.phase !== "rank" || !isSeated(g, pid)) return g1;
  if (g.ranker === pid) return openRound({ ...g1, turn }, players.filter((p) => p !== pid), now, rng, g.topic);
  const { [pid]: _, ...drafts } = g.drafts;
  return closeIfDone({ ...g1, drafts, window: Collect.unseat(g.window, pid) }, now, present);
}

/** Standings, best first; ties share a place. */
export const standings = (g: RankIt, ids: ReadonlyArray<string>) => Scores.standings(g.scores, ids);
