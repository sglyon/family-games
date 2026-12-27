// Odd One Out: the domain model. Pure rules, no sockets, no room, no clock or randomness of its own
// (the caller passes `now` and an `Rng`), so every rule is unit-testable.
//
// Ubiquitous language:
//   secret word  – the word everyone at the table shares this round.
//   odd one      – a player who did NOT get the secret word (a blank card, or a close word).
//   seated       – the players dealt into this round, in clue order. Late joiners sit out until the next round.
//   clue         – one word said out loud on your turn. A lap is one clue from every seated player.
//   vote         – each seated player points at whoever they think is an odd one.
//   caught       – the players with the most votes (ties at the cut-off are all caught).
//   steal        – a caught odd one names the secret word from a picture list and still scores.
//
// The game state is one aggregate (OddOneOutGame); every command below is a method on that root,
// checks its own preconditions, and throws Refusal for a user-facing "no".
import { type Seen, remember, freshFirst, Ballots, Refusal, shuffle, type Rng } from "../../kit";
import { WORD_PAIRS, type Word, type WordPair } from "./words";

export { Refusal, shuffle, type Rng };
export type Present = (pid: string) => boolean; // is this player's phone awake right now

export type Mode = "blank" | "close";
export interface Rules {
  readonly mode: Mode; // blank: odd one is told they're odd (plus the category). close: odd one gets a similar word and doesn't know.
  readonly clueLaps: number; // 1..3
  readonly clueSeconds: number; // per clue
  readonly oddCount: number; // 0 = pick from table size
  readonly rounds: number;
}

export type Phase = "reveal" | "clues" | "vote" | "guess" | "result" | "gameOver";

export interface Round {
  pair: number; // index into WORD_PAIRS
  seated: string[]; // clue order
  odd: string[];
  seen: string[]; // looked at their card
  turn: number; // clue turn, 0 .. seated.length * clueLaps
  deadline: number | null;
  votes: Record<string, string>; // voter -> suspect
  caught: string[];
  choices: Word[]; // the picture list a caught odd one guesses from
  guesses: Record<string, number>; // odd one -> index into choices
  deltas: Record<string, number>; // points scored this round
  voided: boolean; // every odd one left before the end
}

export interface OddOneOutGame {
  rules: Rules;
  phase: Phase;
  round: number; // 1-based
  scores: Record<string, number>;
  used: number[]; // pairs already played in this room, longest ago first
  r: Round;
}

export const POINTS = { spot: 1, escape: 3, steal: 2 } as const;
export const MIN_PLAYERS = 3;
const CHOICES = 6;

// ---------- small pure helpers ----------

/** How many odd ones a table of n gets: 1 up to 8 players, 2 up to 16, then 3. Never more than a third. */
export function oddCountFor(n: number, asked: number): number {
  const auto = n <= 8 ? 1 : n <= 16 ? 2 : 3;
  const want = asked > 0 ? asked : auto;
  return Math.max(1, Math.min(want, Math.floor(n / 3)));
}

/** Laps of clues: small tables go round twice, big tables once (30 kids x 2 laps is too long). */
export function lapsFor(n: number, asked: number): number {
  if (asked > 0) return asked;
  return n <= 6 ? 2 : 1;
}

export const pairOf = (g: OddOneOutGame): WordPair => WORD_PAIRS[g.r.pair];
export const isOdd = (g: OddOneOutGame, pid: string) => g.r.odd.includes(pid);
export const isSeated = (g: OddOneOutGame, pid: string) => g.r.seated.includes(pid);
export const totalTurns = (g: OddOneOutGame) => g.r.seated.length * lapsFor(g.r.seated.length, g.rules.clueLaps);
export const speaker = (g: OddOneOutGame): string | null =>
  g.phase === "clues" && g.r.seated.length ? g.r.seated[g.r.turn % g.r.seated.length] : null;
export const caughtOdd = (g: OddOneOutGame) => g.r.caught.filter((p) => isOdd(g, p));
/** Who has to tap something now: look at their card, vote, or (caught odd ones) guess the word.
 *  Clues are said out loud in turn, so nobody's phone is waited on then. */
export const waitingOn = (g: OddOneOutGame): string[] =>
  g.phase === "reveal" ? g.r.seated.filter((p) => !g.r.seen.includes(p))
  : g.phase === "vote" ? g.r.seated.filter((p) => !g.r.votes[p])
  : g.phase === "guess" ? caughtOdd(g).filter((p) => g.r.guesses[p] === undefined)
  : [];

/** What a player's card says. The odd one in close mode gets a word too, and can't tell. */
export type Card = { kind: "word"; word: Word } | { kind: "odd"; category: string };
export function cardFor(g: OddOneOutGame, pid: string): Card | null {
  if (!isSeated(g, pid)) return null;
  const pair = pairOf(g);
  if (!isOdd(g, pid)) return { kind: "word", word: pair.main };
  return g.rules.mode === "close" ? { kind: "word", word: pair.close } : { kind: "odd", category: pair.category };
}

export const tally = (votes: Record<string, string>): Record<string, number> => Ballots.tallyRecord(Object.values(votes));

/** Top `k` vote-getters; a tie at the cut-off catches everyone tied. Nobody with zero votes is caught. */
export const whoIsCaught = (votes: Record<string, string>, k: number): string[] => Ballots.topK(Ballots.tally(Object.values(votes)), k);

function guessChoices(pairIdx: number, mode: Mode, rng: Rng): Word[] {
  const pair = WORD_PAIRS[pairIdx];
  const all = WORD_PAIRS.flatMap((p, i) => (i === pairIdx ? [] : [p.main, p.close]));
  const same = WORD_PAIRS.flatMap((p, i) => (i !== pairIdx && p.category === pair.category ? [p.main, p.close] : []));
  // In blank mode the close word is the best decoy. In close mode the odd one already knows it isn't theirs.
  const decoys = mode === "blank" ? [pair.close] : [];
  for (const w of [...shuffle(same, rng), ...shuffle(all, rng)]) {
    if (decoys.length >= CHOICES - 1) break;
    if (!decoys.some((d) => d.word === w.word)) decoys.push(w);
  }
  return shuffle([pair.main, ...decoys], rng);
}

function emptyRound(): Round {
  return { pair: 0, seated: [], odd: [], seen: [], turn: 0, deadline: null, votes: {}, caught: [], choices: [], guesses: {}, deltas: {}, voided: false };
}

// ---------- commands on the aggregate ----------

export function newGame(rules: Rules, players: readonly string[], rng: Rng, seen: Seen = []): OddOneOutGame {
  const g: OddOneOutGame = { rules, phase: "reveal", round: 0, scores: {}, used: seen.map(Number), r: emptyRound() };
  for (const p of players) g.scores[p] = 0;
  dealRound(g, players, rng);
  return g;
}

/** Deal a new round: a fresh pair, a shuffled clue order, and the odd ones (never first to speak). */
export function dealRound(g: OddOneOutGame, players: readonly string[], rng: Rng): void {
  if (players.length < MIN_PLAYERS) throw new Refusal(`Need at least ${MIN_PLAYERS} players`);
  const used = g.used.map(String);
  const [pair] = freshFirst(WORD_PAIRS.map((_, i) => i), String, used, rng);
  g.used = remember(used, [String(pair)]).map(Number);
  const seated = shuffle(players, rng);
  const odd = shuffle(seated, rng).slice(0, oddCountFor(seated.length, g.rules.oddCount));
  // The first speaker has nothing to listen to yet, so it's never an odd one: rotate to a regular.
  const first = seated.findIndex((p) => !odd.includes(p));
  const order = [...seated.slice(first), ...seated.slice(0, first)];
  for (const p of players) g.scores[p] ??= 0;
  g.round += 1;
  g.phase = "reveal";
  g.r = { ...emptyRound(), pair, seated: order, odd };
}

export function markSeen(g: OddOneOutGame, pid: string, now: number, present: Present): void {
  if (g.phase !== "reveal") return;
  if (!isSeated(g, pid)) throw new Refusal("You're in next round");
  if (!g.r.seen.includes(pid)) g.r.seen.push(pid);
  if (Ballots.allIn(g.r.seated, (p) => g.r.seen.includes(p), present)) beginClues(g, now, present);
}

export function beginClues(g: OddOneOutGame, now: number, present: Present): void {
  if (g.phase !== "reveal") throw new Refusal("Not now");
  g.phase = "clues";
  g.r.turn = 0;
  g.r.deadline = now + g.rules.clueSeconds * 1000;
  skipAsleep(g, now, present);
}

/** The speaker says they're done (or the helper skips them, or time ran out). */
export function nextClue(g: OddOneOutGame, now: number, present: Present): void {
  if (g.phase !== "clues") throw new Refusal("Not now");
  g.r.turn += 1;
  g.r.deadline = now + g.rules.clueSeconds * 1000;
  skipAsleep(g, now, present);
}

function skipAsleep(g: OddOneOutGame, now: number, present: Present): void {
  const end = totalTurns(g);
  while (g.r.turn < end && !present(g.r.seated[g.r.turn % g.r.seated.length])) g.r.turn += 1;
  if (g.r.turn >= end) openVoting(g);
}

export function openVoting(g: OddOneOutGame): void {
  g.phase = "vote";
  g.r.deadline = null;
}

export function tick(g: OddOneOutGame, now: number, present: Present): void {
  if (g.phase === "clues" && g.r.deadline !== null && now >= g.r.deadline) nextClue(g, now, present);
}

export const nextAlarm = (g: OddOneOutGame): number | null => (g.phase === "clues" ? g.r.deadline : null);

export function castVote(g: OddOneOutGame, voter: string, suspect: string, present: Present, rng: Rng): void {
  if (g.phase !== "vote") throw new Refusal("Voting isn't open");
  if (!isSeated(g, voter)) throw new Refusal("You're in next round");
  if (!isSeated(g, suspect)) throw new Refusal("They're not playing this round");
  if (voter === suspect) throw new Refusal("You can't vote for yourself!");
  g.r.votes[voter] = suspect;
  if (Ballots.allIn(g.r.seated, (p) => !!g.r.votes[p], present)) countVotes(g, rng);
}

export function countVotes(g: OddOneOutGame, rng: Rng): void {
  if (g.phase !== "vote") throw new Refusal("Not now");
  g.r.caught = whoIsCaught(g.r.votes, g.r.odd.length);
  if (caughtOdd(g).length) {
    g.phase = "guess";
    g.r.choices = guessChoices(g.r.pair, g.rules.mode, rng);
  } else settle(g);
}

export function guessWord(g: OddOneOutGame, pid: string, choice: number): void {
  if (g.phase !== "guess") throw new Refusal("Not now");
  if (!caughtOdd(g).includes(pid)) throw new Refusal("Only a caught odd one guesses");
  if (pid in g.r.guesses) throw new Refusal("You already guessed");
  if (!Number.isInteger(choice) || choice < 0 || choice >= g.r.choices.length) throw new Refusal("Pick one of the pictures");
  g.r.guesses[pid] = choice;
  if (Ballots.allIn(caughtOdd(g), Ballots.inBox(g.r.guesses))) settle(g);
}

/** Helper ends the guessing early: anyone who didn't pick just doesn't steal. */
export function endGuessing(g: OddOneOutGame): void {
  if (g.phase !== "guess") throw new Refusal("Not now");
  settle(g);
}

export const guessedRight = (g: OddOneOutGame, pid: string): boolean =>
  pid in g.r.guesses && g.r.choices[g.r.guesses[pid]]?.word === pairOf(g).main.word;

/** Score the round. Regular players: +1 for each vote on an odd one. Odd one: +3 escaped, +2 caught but stole it. */
function settle(g: OddOneOutGame): void {
  const d: Record<string, number> = {};
  const add = (p: string, n: number) => (d[p] = (d[p] ?? 0) + n);
  for (const p of g.r.seated) d[p] = 0;
  if (!g.r.voided) {
    for (const [voter, suspect] of Object.entries(g.r.votes)) if (!isOdd(g, voter) && isOdd(g, suspect)) add(voter, POINTS.spot);
    for (const o of g.r.odd) {
      if (!g.r.caught.includes(o)) add(o, POINTS.escape);
      else if (guessedRight(g, o)) add(o, POINTS.steal);
    }
  }
  for (const [p, n] of Object.entries(d)) g.scores[p] = (g.scores[p] ?? 0) + n;
  g.r.deltas = d;
  g.r.deadline = null;
  g.phase = "result";
}

export function nextRound(g: OddOneOutGame, players: readonly string[], rng: Rng): void {
  if (g.phase !== "result") throw new Refusal("Not now");
  if (g.round >= g.rules.rounds) { g.phase = "gameOver"; return; }
  dealRound(g, players, rng);
}

export function playAgain(g: OddOneOutGame, players: readonly string[], rng: Rng): void {
  if (g.phase !== "gameOver") throw new Refusal("Not now");
  g.round = 0;
  g.scores = {};
  dealRound(g, players, rng);
}

export function addPlayer(g: OddOneOutGame, pid: string): void {
  g.scores[pid] ??= 0; // sits out until the next deal
}

/** A player left the room mid-round. If every odd one is gone, the round is called off. */
export function removePlayer(g: OddOneOutGame, pid: string, now: number, present: Present, rng: Rng): void {
  delete g.scores[pid];
  if (!isSeated(g, pid)) return;
  const r = g.r;
  const idx = r.seated.indexOf(pid);
  const wasSpeaking = speaker(g) === pid;
  const lap = r.seated.length ? Math.floor(r.turn / r.seated.length) : 0;
  const pos = r.seated.length ? r.turn % r.seated.length : 0;
  r.seated.splice(idx, 1);
  r.odd = r.odd.filter((p) => p !== pid);
  r.seen = r.seen.filter((p) => p !== pid);
  r.caught = r.caught.filter((p) => p !== pid);
  delete r.guesses[pid];
  delete r.votes[pid];
  for (const [v, s] of Object.entries(r.votes)) if (s === pid) delete r.votes[v];
  // keep the same player speaking (or the next one, if the speaker left)
  r.turn = lap * r.seated.length + (idx < pos ? pos - 1 : pos);
  const live = g.phase === "reveal" || g.phase === "clues" || g.phase === "vote" || g.phase === "guess";
  if (!live) return;
  if (r.odd.length === 0 || r.seated.length < 2) {
    r.voided = true;
    settle(g);
    return;
  }
  if (g.phase === "reveal" && Ballots.allIn(r.seated, (p) => r.seen.includes(p), present)) beginClues(g, now, present);
  else if (g.phase === "clues") {
    if (wasSpeaking) r.deadline = now + g.rules.clueSeconds * 1000;
    skipAsleep(g, now, present);
  } else if (g.phase === "vote" && Ballots.allIn(r.seated, (p) => !!r.votes[p], present)) countVotes(g, rng);
  else if (g.phase === "guess" && Ballots.allIn(caughtOdd(g), Ballots.inBox(r.guesses))) settle(g);
}
