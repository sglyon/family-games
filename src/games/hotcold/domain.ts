// Hot or Cold: the rules, with no room in sight.
//
// Each round the TV asks a question with a number for an answer. Everyone keys a guess into their
// phone (a Collect window). When everyone is in or the clock runs out, the answer comes out and
// every guess gets a temperature by how far off it was: the closer, the hotter, the more points.
// The closest guess (or closest without going over, in "don't go over" mode) gets a bonus.
//
// The game is an immutable value: every command returns the next HotCold. The adapter (index.ts)
// keeps it in the room's mutable box.
import { type Seen, remember, freshFirst, Collect, pickOne, refuse, refuseUnless, Scores, shuffle, type Rng } from "../../kit";
import { QUESTIONS, ROOM_QUESTIONS, type Question, type RoomFacts } from "./questions";

export type Scoring = "closest" | "under";

export interface Rules {
  readonly rounds: number;
  /** Seconds to guess; 0 means no clock (the round waits for everyone or the host). */
  readonly seconds: number;
  readonly scoring: Scoring;
  /** Show a "between 0 and N" range with each question. */
  readonly hints: boolean;
  readonly readAloud: boolean;
}

export type Phase = "guess" | "reveal" | "gameOver";

/** How close a guess was. "bust" is over the answer in don't-go-over mode. */
export type Heat = "bullseye" | "fire" | "hot" | "warm" | "cool" | "cold" | "bust";

export interface Row {
  readonly pid: string;
  readonly guess: number;
  readonly heat: Heat;
  readonly points: number;
  readonly closest: boolean;
}

export interface Round {
  readonly n: number; // 1-based
  readonly question: Question;
  /** The track the TV draws runs from 0 to this; also the hint range. */
  readonly top: number;
  readonly window: Collect.Window<number>;
  /** Filled in when the answer comes out; best guess first. */
  readonly rows: ReadonlyArray<Row> | null;
}

export interface HotCold {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: Round;
  /** Question ids still to ask this game, in order (room questions included). */
  readonly queue: ReadonlyArray<string>;
  /** Question ids dealt in this game and the room's earlier ones, longest ago first. */
  readonly used: ReadonlyArray<string>;
  readonly scores: Scores.Points;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly seated: ReadonlyArray<string>;
  readonly facts: RoomFacts;
  readonly present: (pid: string) => boolean;
}

export const MAX_GUESS = 9_999_999;
export const MIN_PLAYERS = 2;

/** Points for each temperature; the closest guess also gets CLOSEST_BONUS. */
export const POINTS: Readonly<Record<Heat, number>> = { bullseye: 5, fire: 4, hot: 3, warm: 2, cool: 1, cold: 0, bust: 0 };
export const CLOSEST_BONUS = 2;

/** How far off (as a share of the answer) each temperature reaches. Bullseye is exact. */
export const BANDS: ReadonlyArray<readonly [Exclude<Heat, "bullseye" | "cold" | "bust">, number]> = [
  ["fire", 0.05],
  ["hot", 0.15],
  ["warm", 0.35],
  ["cool", 0.7],
];

export const heatOf = (guess: number, answer: number, scoring: Scoring): Heat => {
  if (guess === answer) return "bullseye";
  if (scoring === "under" && guess > answer) return "bust";
  const off = Math.abs(guess - answer) / Math.max(1, answer);
  for (const [heat, within] of BANDS) if (off <= within) return heat;
  return "cold";
};

/** A round number at or above x: x rounded up to two significant digits (618 -> 620, 3249 -> 3300). */
export const niceCeil = (x: number): number => {
  if (x <= 10) return Math.max(1, Math.ceil(x));
  const p = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.ceil(x / p - 1e-9) * p;
};

/** The top of the track: the answer lands somewhere between a third and two thirds of the way. */
export const topFor = (answer: number, rng: Rng): number => niceCeil(Math.max(answer + 2, answer * (1.5 + rng() * 1.5)));

/** Score a finished window: everyone who guessed, best first. */
export const score = (entries: ReadonlyArray<readonly [string, number]>, answer: number, scoring: Scoring): Row[] => {
  const valid = entries.filter(([, g]) => scoring === "closest" || g <= answer);
  const best = valid.length ? Math.min(...valid.map(([, g]) => Math.abs(g - answer))) : null;
  const rows = entries.map(([pid, guess]) => {
    const heat = heatOf(guess, answer, scoring);
    const closest = best !== null && heat !== "bust" && Math.abs(guess - answer) === best;
    return { pid, guess, heat, closest, points: POINTS[heat] + (closest ? CLOSEST_BONUS : 0) };
  });
  const rank = (r: Row) => (r.heat === "bust" ? Infinity : Math.abs(r.guess - answer));
  return rows.sort((a, b) => rank(a) - rank(b) || (a.heat === "bust" && b.heat === "bust" ? a.guess - b.guess : 0));
};

// ---------- setting up ----------

const deal = (rules: Rules, used: ReadonlyArray<string>, rng: Rng, players: number): { queue: string[]; used: string[] } => {
  const fixed = Math.max(1, rules.rounds - (players >= 2 ? 1 : 0));
  const picks = freshFirst(QUESTIONS, (x) => x.id, used, rng).slice(0, fixed).map((x) => x.id);
  if (rules.rounds > picks.length) {
    // one question the room answers, somewhere after the first
    const at = 1 + Math.floor(rng() * picks.length);
    picks.splice(at, 0, pickOne(ROOM_QUESTIONS, rng).id);
  }
  return { queue: picks, used: remember(used, picks) };
};

const questionFor = (id: string, facts: RoomFacts): Question => {
  const room = ROOM_QUESTIONS.find((r) => r.id === id);
  if (room) return room.make(facts);
  return QUESTIONS.find((x) => x.id === id) ?? QUESTIONS[0];
};

const openRound = (rules: Rules, n: number, id: string, env: Env): Round => {
  const question = questionFor(id, env.facts);
  return {
    n,
    question,
    top: topFor(question.answer, env.rng),
    window: Collect.open<number>(env.seated, env.now, rules.seconds > 0 ? rules.seconds * 1000 : null),
    rows: null,
  };
};

const begin = (rules: Rules, used: ReadonlyArray<string>, env: Env, scores: Scores.Points): HotCold => {
  const d = deal(rules, used, env.rng, env.seated.length);
  return { rules, phase: "guess", round: openRound(rules, 1, d.queue[0], env), queue: d.queue.slice(1), used: d.used, scores };
};

export const start = (rules: Rules, env: Env, seen: Seen = []): HotCold => begin(rules, seen, env, {});

/** Questions that have been asked (not the ones still queued). */
export const dealt = (g: HotCold): string[] => g.used.filter((id) => !g.queue.includes(id));

// ---------- commands ----------

const reveal = (g: HotCold): HotCold => {
  const rows = score(Collect.entries(g.round.window), g.round.question.answer, g.rules.scoring);
  const scores = rows.reduce((acc, r) => Scores.addPoints(acc, r.pid, r.points), g.scores);
  return { ...g, phase: "reveal", scores, round: { ...g.round, rows } };
};

/** Close the round if everyone awake is in or the clock ran out. */
export const tick = (g: HotCold, now: number, present: (pid: string) => boolean): HotCold =>
  g.phase === "guess" && Collect.isClosed(g.round.window, now, present) ? reveal(g) : g;

export const guess = (g: HotCold, pid: string, n: number, env: Pick<Env, "now" | "present">): HotCold => {
  refuseUnless(g.phase === "guess", "Guessing is over for this one");
  refuseUnless(Number.isInteger(n) && n >= 0 && n <= MAX_GUESS, "Pick a whole number");
  const next = { ...g, round: { ...g.round, window: Collect.put(g.round.window, pid, n, "You're in next round") } };
  return tick(next, env.now, env.present);
};

/** The host or helper calls time. */
export const revealNow = (g: HotCold): HotCold => (g.phase === "guess" ? reveal(g) : refuse("The answer is already out"));

export const next = (g: HotCold, env: Env): HotCold => {
  refuseUnless(g.phase === "reveal", "Finish this question first");
  if (!g.queue.length) return { ...g, phase: "gameOver" };
  return { ...g, phase: "guess", round: openRound(g.rules, g.round.n + 1, g.queue[0], env), queue: g.queue.slice(1) };
};

export const playAgain = (g: HotCold, env: Env): HotCold => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  return begin(g.rules, g.used, env, {});
};

/** Someone left the room: stop waiting for their guess. */
export const playerLeft = (g: HotCold, pid: string, now: number, present: (pid: string) => boolean): HotCold => {
  if (g.phase !== "guess") return g;
  return tick({ ...g, round: { ...g.round, window: Collect.unseat(g.round.window, pid) } }, now, present);
};

export const nextAlarm = (g: HotCold): number | null => (g.phase === "guess" ? Collect.alarmAt(g.round.window) : null);

/** Everyone sharing the top score at the end. */
export const winners = (g: HotCold, ids: ReadonlyArray<string>): string[] => {
  const st = Scores.standings(g.scores, ids);
  return st.length && st[0].score > 0 ? st.filter((r) => r.place === 1).map((r) => r.pid) : [];
};
