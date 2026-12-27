// Would You Rather: the domain model. Pure functions on one immutable aggregate (WouldYou); no
// room, sockets, clock or randomness of its own (callers pass `now`, an `Rng` and who's awake).
//
// Ubiquitous language:
//   dilemma     – two sides, A or B. Everyone at the table answers the same one.
//   pick        – the side you'd choose for yourself.
//   call        – your prediction of the side MOST of the table picks.
//   in          – you have both a pick and a call. The round closes when everyone awake is in,
//                 or its clock runs out, or the host reveals early.
//   most        – the side with more picks. On a tie there is no "most", and every call counts.
//   seated      – the players dealt into this round. Late joiners sit out until the next one.
import { type Seen, freshFirst, Clock, Collect, refuse, Scores, shuffle, type Rng } from "../../kit";
import { DILEMMAS, type Dilemma } from "./dilemmas";

export type Side = "a" | "b";
export type Phase = "pick" | "reveal" | "gameOver";
export type Present = (pid: string) => boolean;

export interface Rules {
  readonly rounds: number;
  /** Seconds to answer; 0 means no clock (closes when everyone is in, or the host reveals). */
  readonly seconds: number;
  readonly readAloud: boolean;
}

export interface Answer {
  readonly pick: Side | null;
  readonly call: Side | null;
}

export interface Result {
  readonly a: ReadonlyArray<string>; // who picked A, seat order
  readonly b: ReadonlyArray<string>;
  readonly most: Side | null; // null on a tie
  readonly right: ReadonlyArray<string>; // whose call was right
  readonly deltas: Readonly<Record<string, number>>;
}

export interface WouldYou {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: number; // 1-based
  readonly deck: ReadonlyArray<number>; // dilemma indices still to play, next first
  readonly dilemma: number; // index into DILEMMAS
  /** Who is in (has both a pick and a call), and the clock. */
  readonly window: Collect.Window<true>;
  /** Everyone's answer so far, complete or not. */
  readonly answers: Readonly<Record<string, Answer>>;
  readonly scores: Scores.Points;
  readonly result: Result | null;
}

export const POINTS = { rightCall: 1 } as const;
export const MIN_PLAYERS = 3;

export const dilemmaOf = (g: WouldYou): Dilemma => DILEMMAS[g.dilemma];
export const isSeated = (g: WouldYou, pid: string) => g.window.seated.includes(pid);
export const inNow = (g: WouldYou): string[] => Collect.entries(g.window).map(([p]) => p);
export const answerOf = (g: WouldYou, pid: string): Answer => g.answers[pid] ?? { pick: null, call: null };

/** Side with more picks, null on a tie (or nobody picked). */
export const mostOf = (a: number, b: number): Side | null => (a === b ? null : a > b ? "a" : "b");

/** Score a closed round. Everyone seated who picked is counted; a right call (or any call on a tie) scores. */
export function score(seated: ReadonlyArray<string>, answers: Readonly<Record<string, Answer>>): Result {
  const a = seated.filter((p) => answers[p]?.pick === "a");
  const b = seated.filter((p) => answers[p]?.pick === "b");
  const most = mostOf(a.length, b.length);
  const right = seated.filter((p) => {
    const c = answers[p]?.call;
    return c != null && (most === null ? a.length + b.length > 0 : c === most);
  });
  return { a, b, most, right, deltas: Object.fromEntries(right.map((p) => [p, POINTS.rightCall])) };
}

const openRound = (g: Omit<WouldYou, "window" | "answers" | "result" | "phase">, seated: ReadonlyArray<string>, now: number): WouldYou => ({
  ...g,
  phase: "pick",
  window: Collect.open<true>(seated, now, g.rules.seconds > 0 ? g.rules.seconds * 1000 : null),
  answers: {},
  result: null,
});

/** Draw the next dilemma, reshuffling the whole deck once it runs out. */
function draw(deck: ReadonlyArray<number>, rng: Rng, avoid: number | null): { dilemma: number; deck: number[] } {
  let rest = [...deck];
  if (!rest.length) {
    rest = shuffle(DILEMMAS.map((_, i) => i), rng);
    if (rest[0] === avoid && rest.length > 1) rest.push(rest.shift()!);
  }
  const [dilemma, ...more] = rest;
  return { dilemma, deck: more };
}

// ---------- commands ----------

export function newGame(rules: Rules, players: ReadonlyArray<string>, now: number, rng: Rng, seen: Seen = []): WouldYou {
  const { dilemma, deck } = draw(freshFirst(DILEMMAS.map((_, i) => i), String, seen, rng), rng, null);
  return openRound(
    { rules, round: 1, deck, dilemma, scores: Object.fromEntries(players.map((p) => [p, 0])) },
    players,
    now,
  );
}

function answer(g: WouldYou, pid: string, change: Partial<Answer>, present: Present, now: number): WouldYou {
  if (g.phase !== "pick") refuse("Answers are closed");
  if (!isSeated(g, pid)) refuse("You're in next round");
  const next = { ...answerOf(g, pid), ...change };
  const done = next.pick !== null && next.call !== null;
  const window = done ? Collect.put(g.window, pid, true as const) : Collect.take(g.window, pid);
  return closeIfDone({ ...g, answers: { ...g.answers, [pid]: next }, window }, now, present);
}

/** The side you'd choose. Can be changed until the round closes. */
export const pick = (g: WouldYou, pid: string, side: Side, present: Present, now: number) => answer(g, pid, { pick: side }, present, now);

/** Your prediction of what most of the table picks. Can be changed until the round closes. */
export const call = (g: WouldYou, pid: string, side: Side, present: Present, now: number) => answer(g, pid, { call: side }, present, now);

/** Close the round now (host or helper), even if some answers are missing. */
export function reveal(g: WouldYou): WouldYou {
  if (g.phase !== "pick") return g;
  const result = score(g.window.seated, g.answers);
  return { ...g, phase: "reveal", result, scores: Object.entries(result.deltas).reduce((s, [p, n]) => Scores.addPoints(s, p, n), g.scores) };
}

const closeIfDone = (g: WouldYou, now: number, present: Present): WouldYou =>
  g.phase === "pick" && inNow(g).length > 0 && Collect.isClosed(g.window, now, present) ? reveal(g) : g;

/** Apply the clock. Also closes a round whose last missing player fell asleep. */
export function tick(g: WouldYou, now: number, present: Present): WouldYou {
  if (g.phase !== "pick") return g;
  return Clock.expired(g.window.timer, now) ? reveal(g) : closeIfDone(g, now, present);
}

export const nextAlarm = (g: WouldYou): number | null => (g.phase === "pick" ? Collect.alarmAt(g.window) : null);

/** Swap this dilemma for another (a bad fit for the table); answers so far are dropped. */
export function skip(g: WouldYou, players: ReadonlyArray<string>, now: number, rng: Rng): WouldYou {
  if (g.phase !== "pick") refuse("You can only skip while everyone is answering");
  const { dilemma, deck } = draw(g.deck, rng, g.dilemma);
  return openRound({ ...g, dilemma, deck }, players, now);
}

/** After a reveal: the next dilemma, or the final scores after the last round. */
export function next(g: WouldYou, players: ReadonlyArray<string>, now: number, rng: Rng): WouldYou {
  if (g.phase !== "reveal") refuse("Reveal this one first");
  if (g.round >= g.rules.rounds) return { ...g, phase: "gameOver" };
  const { dilemma, deck } = draw(g.deck, rng, g.dilemma);
  return openRound({ ...g, round: g.round + 1, dilemma, deck }, players, now);
}

export function playAgain(g: WouldYou, players: ReadonlyArray<string>, now: number, rng: Rng): WouldYou {
  if (g.phase !== "gameOver") refuse("The game isn't over yet");
  const { dilemma, deck } = draw(g.deck, rng, g.dilemma);
  return openRound({ ...g, round: 1, dilemma, deck, scores: Object.fromEntries(players.map((p) => [p, 0])) }, players, now);
}

export const addPlayer = (g: WouldYou, pid: string): WouldYou => (pid in g.scores ? g : { ...g, scores: { ...g.scores, [pid]: 0 } });

/** A player left: stop waiting for them, drop their answer, and close if everyone else is in. */
export function removePlayer(g: WouldYou, pid: string, now: number, present: Present): WouldYou {
  if (g.phase !== "pick" || !isSeated(g, pid)) return g;
  const { [pid]: _, ...answers } = g.answers;
  return closeIfDone({ ...g, answers, window: Collect.unseat(g.window, pid) }, now, present);
}

/** Standings, best first; ties share a place. */
export const standings = (g: WouldYou, ids: ReadonlyArray<string>) => Scores.standings(g.scores, ids);
