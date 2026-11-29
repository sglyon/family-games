// Fictionary: the domain model. Pure rules: every command takes the game and an Env (clock,
// randomness, who's in the room) and returns the next game, or refuses. No sockets, no room state.
//
// Ubiquitous language:
//   word     – a real but little-known word, shown to everyone.
//   meaning  – what the word really means. Secret until the reveal.
//   fake     – a made-up meaning a writer hands in to fool the others.
//   box fake – a made-up meaning that ships with the word. Pads a short ballot, and is what a player
//              who can't type yet taps instead of writing.
//   writers  – who writes a fake this round. Everyone, unless the room is bigger than the ballot
//              allows; then writers take turns, fewest-written first.
//   ballot   – the fakes plus the real meaning, shuffled and lettered. Fakes that say the same thing
//              are one entry with several authors.
//   knew it  – a writer who handed in the real meaning itself. They score, and it's not a fake.
//   vote     – everyone in the room picks the entry they think is real (never their own).
import { Ballots, Clock, Collect, Scores, refuse, sameText, shuffle, clip, type Rng, type Roster } from "../../kit";
import { packOf, type Pack, type Word } from "./words";

export interface Rules {
  readonly pack: Pack;
  readonly rounds: number;
  /** Seconds to write; 0 means no clock (the helper closes it, or it closes when everyone is in). */
  readonly writeSeconds: number;
  /** Most fakes on one ballot. Bigger rooms take turns writing. */
  readonly maxFakes: number;
  readonly readAloud: boolean;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly roster: Pick<Roster, "ids" | "connected">;
}

export type Phase = "write" | "vote" | "reveal" | "gameOver";
export type Source = "real" | "player" | "box";

export interface Entry {
  /** A letter, A, B, C…, in ballot order. */
  readonly id: string;
  readonly text: string;
  readonly source: Source;
  readonly authors: ReadonlyArray<string>;
}

export interface Round {
  readonly word: Word;
  readonly writers: ReadonlyArray<string>;
  readonly write: Collect.Window<string>;
  readonly knew: ReadonlyArray<string>;
  readonly ballot: ReadonlyArray<Entry>;
  readonly vote: Collect.Window<string>;
  readonly deltas: Readonly<Record<string, number>>;
}

export interface Fictionary {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: number; // 1-based
  readonly scores: Readonly<Record<string, number>>;
  readonly used: ReadonlyArray<string>; // words played this game
  readonly wrote: Readonly<Record<string, number>>; // rounds each player has written in
  readonly r: Round;
}

export const POINTS = { found: 2, fooled: 1, knew: 3 } as const;
export const MIN_PLAYERS = 2;
/** A ballot always has at least this many entries; box fakes fill the gap. */
export const MIN_BALLOT = 4;
export const MAX_TEXT = 90;
const VOTE_MS = 60_000;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// ---------- reads ----------

export const realEntry = (g: Fictionary): Entry | undefined => g.r.ballot.find((e) => e.source === "real");
export const entryById = (g: Fictionary, id: string): Entry | undefined => g.r.ballot.find((e) => e.id === id);
export const mine = (g: Fictionary, pid: string): string[] => g.r.ballot.filter((e) => e.authors.includes(pid)).map((e) => e.id);
export const isWriter = (g: Fictionary, pid: string): boolean => g.r.writers.includes(pid);
/** Who voted for each entry. */
export const votersOf = (g: Fictionary): Record<string, string[]> => {
  const out: Record<string, string[]> = Object.fromEntries(g.r.ballot.map((e) => [e.id, []]));
  for (const [voter, id] of Collect.entries(g.r.vote)) out[id]?.push(voter);
  return out;
};
export const lastRound = (g: Fictionary): boolean => g.round >= g.rules.rounds;

// ---------- policies ----------

/** Who writes this round: everyone, or the `max` who have written least (ties broken at random). */
export function pickWriters(players: ReadonlyArray<string>, wrote: Readonly<Record<string, number>>, max: number, rng: Rng): string[] {
  if (players.length <= max) return [...players];
  const order = shuffle(players, rng);
  return order
    .map((p, i) => ({ p, i, n: wrote[p] ?? 0 }))
    .sort((a, b) => a.n - b.n || a.i - b.i)
    .slice(0, max)
    .map((x) => x.p);
}

/** A fresh word from the pack, avoiding ones already played (until the pack runs out). */
export function pickWord(pack: Pack, used: ReadonlyArray<string>, rng: Rng): Word {
  const all = packOf(pack);
  const fresh = all.filter((w) => !used.includes(w.word));
  const from = fresh.length ? fresh : all;
  return from[Math.floor(rng() * from.length)];
}

/**
 * The ballot: the writers' fakes (the same fake twice is one entry with both authors), box fakes up
 * to MIN_BALLOT, and the real meaning, shuffled and lettered. A writer who handed in the real
 * meaning itself "knew it" and isn't on the ballot.
 */
export function buildBallot(word: Word, fakes: ReadonlyArray<readonly [string, string]>, rng: Rng): { ballot: Entry[]; knew: string[] } {
  const knew: string[] = [];
  const merged: Array<{ text: string; source: Source; authors: string[] }> = [];
  for (const [pid, text] of fakes) {
    if (sameText(text, word.real)) {
      knew.push(pid);
      continue;
    }
    const same = merged.find((m) => sameText(m.text, text));
    if (same) same.authors.push(pid);
    else merged.push({ text, source: word.fakes.some((f) => sameText(f, text)) ? "box" : "player", authors: [pid] });
  }
  for (const f of shuffle(word.fakes, rng)) {
    if (merged.length + 1 >= MIN_BALLOT) break;
    if (!merged.some((m) => sameText(m.text, f))) merged.push({ text: f, source: "box", authors: [] });
  }
  const all = shuffle([...merged, { text: word.real, source: "real" as const, authors: [] as string[] }], rng);
  return { ballot: all.map((e, i) => ({ ...e, id: LETTERS[i] })), knew };
}

/** Points for a round: 2 for finding the real meaning, 1 to each author per vote their fake got, 3 for knowing it. */
export function score(ballot: ReadonlyArray<Entry>, votes: ReadonlyArray<readonly [string, string]>, knew: ReadonlyArray<string>): Record<string, number> {
  const d: Record<string, number> = {};
  const add = (p: string, n: number) => (d[p] = (d[p] ?? 0) + n);
  for (const [voter, id] of votes) {
    const e = ballot.find((x) => x.id === id);
    if (!e) continue;
    if (e.source === "real") add(voter, POINTS.found);
    else for (const a of e.authors) if (a !== voter) add(a, POINTS.fooled);
  }
  for (const p of knew) add(p, POINTS.knew);
  return d;
}

// ---------- commands ----------

const emptyWindow = <T>(): Collect.Window<T> => Collect.open<T>([], 0, null);

function deal(g: Omit<Fictionary, "r" | "phase"> & Partial<Pick<Fictionary, "r" | "phase">>, env: Env): Fictionary {
  const players = env.roster.ids();
  if (players.length < MIN_PLAYERS) refuse(`Need at least ${MIN_PLAYERS} players`);
  const word = pickWord(g.rules.pack, g.used, env.rng);
  const writers = pickWriters(players, g.wrote, g.rules.maxFakes, env.rng);
  const ms = g.rules.writeSeconds > 0 ? g.rules.writeSeconds * 1000 : null;
  const scores = { ...g.scores };
  for (const p of players) scores[p] ??= 0;
  return {
    ...g,
    phase: "write",
    round: g.round + 1,
    scores,
    used: [...g.used, word.word],
    wrote: Object.fromEntries([...new Set([...Object.keys(g.wrote), ...writers])].map((p) => [p, (g.wrote[p] ?? 0) + (writers.includes(p) ? 1 : 0)])),
    r: { word, writers, write: Collect.open(writers, env.now, ms), knew: [], ballot: [], vote: emptyWindow(), deltas: {} },
  };
}

export const newGame = (rules: Rules, env: Env): Fictionary => deal({ rules, round: 0, scores: {}, used: [], wrote: {} }, env);

/** A writer hands in (or replaces) their fake. */
export function submitFake(g: Fictionary, pid: string, raw: string, env: Env): Fictionary {
  if (g.phase !== "write") refuse("Writing is over for this word");
  if (!isWriter(g, pid)) refuse("You're a guesser this round. Your turn to write is coming!");
  const text = clip(raw, MAX_TEXT);
  if (!text) refuse("Write a meaning first");
  return settle({ ...g, r: { ...g.r, write: Collect.put(g.r.write, pid, text) } }, env);
}

/** A writer takes their fake back to change it. */
export function takeBack(g: Fictionary, pid: string): Fictionary {
  if (g.phase !== "write") refuse("Too late to change it");
  return { ...g, r: { ...g.r, write: Collect.take(g.r.write, pid) } };
}

/** Close writing and open the vote. */
export function openVote(g: Fictionary, env: Env): Fictionary {
  if (g.phase !== "write") refuse("Not writing right now");
  const { ballot, knew } = buildBallot(g.r.word, Collect.entries(g.r.write), env.rng);
  const voters = env.roster.ids();
  const timed = g.rules.writeSeconds > 0;
  const vote = Collect.open<string>(voters, env.now, timed ? VOTE_MS : null);
  return settle({ ...g, phase: "vote", r: { ...g.r, ballot, knew, vote } }, env);
}

/** A player picks the entry they think is real. They can change it until the vote closes. */
export function castVote(g: Fictionary, pid: string, id: string, env: Env): Fictionary {
  if (g.phase !== "vote") refuse("Voting is closed");
  const e = entryById(g, id);
  if (!e) refuse("That one isn't on the list");
  if (e.authors.includes(pid)) refuse("That's yours! Find the real one.");
  return settle({ ...g, r: { ...g.r, vote: Collect.put(g.r.vote, pid, id, "You can vote next round") } }, env);
}

/** Close the vote and show what was real. */
export function reveal(g: Fictionary): Fictionary {
  if (g.phase !== "vote") refuse("Not voting right now");
  const deltas = score(g.r.ballot, Collect.entries(g.r.vote), g.r.knew);
  const scores = { ...g.scores };
  for (const [p, n] of Object.entries(deltas)) scores[p] = (scores[p] ?? 0) + n;
  return { ...g, phase: "reveal", scores, r: { ...g.r, deltas } };
}

/** On to the next word, or the end. */
export function next(g: Fictionary, env: Env): Fictionary {
  if (g.phase !== "reveal") refuse("Finish this word first");
  return lastRound(g) ? { ...g, phase: "gameOver" } : deal(g, env);
}

export function playAgain(g: Fictionary, env: Env): Fictionary {
  if (g.phase !== "gameOver") refuse("The game isn't over yet");
  return deal({ rules: g.rules, round: 0, scores: {}, used: g.used, wrote: {} }, env);
}

/** Apply whatever the clock or a full box has decided: close writing, close the vote. */
export function settle(g: Fictionary, env: Env): Fictionary {
  if (g.phase === "write" && Collect.isClosed(g.r.write, env.now, env.roster.connected)) return openVote(g, env);
  if (g.phase === "vote" && Collect.isClosed(g.r.vote, env.now, env.roster.connected)) return reveal(g);
  return g;
}

export const nextAlarm = (g: Fictionary): number | null =>
  g.phase === "write" ? Collect.alarmAt(g.r.write) : g.phase === "vote" ? Collect.alarmAt(g.r.vote) : null;

/** Remaining time on the open window, for the spinner. */
export const timerOf = (g: Fictionary): Clock.Timer => (g.phase === "write" ? g.r.write.timer : g.phase === "vote" ? g.r.vote.timer : Clock.stopped);

export function playerJoined(g: Fictionary, pid: string): Fictionary {
  return pid in g.scores ? g : { ...g, scores: { ...g.scores, [pid]: 0 } };
}

/** Someone left: stop waiting for them. A fake they wrote stays on the ballot. */
export function playerLeft(g: Fictionary, pid: string, env: Env): Fictionary {
  const r = { ...g.r, write: Collect.unseat(g.r.write, pid), vote: Collect.unseat(g.r.vote, pid) };
  return g.phase === "write" || g.phase === "vote" ? settle({ ...g, r }, env) : { ...g, r };
}

/** Everyone tied for the top score. */
export const winners = (g: Fictionary, ids: ReadonlyArray<string>): string[] =>
  g.phase === "gameOver" ? Scores.leaders(ids.filter((p) => p in g.scores), (p) => g.scores[p] ?? 0) : [];

export const tallyOf = (g: Fictionary): Record<string, number> => Ballots.tallyRecord(Collect.entries(g.r.vote).map(([, id]) => id));
