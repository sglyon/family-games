// Secret Location: the domain model. Pure rules, no sockets, no room, no clock or randomness of its
// own (the caller passes `now`, an `Rng` and who's awake), so every rule is unit-testable.
//
// Ubiquitous language:
//   place      – the secret location this round. Every agent's card shows it, with a role.
//   agent      – a player who knows the place. Agents win by finding the spy.
//   spy        – a player whose card says "You're the spy". Spies win by blending in or naming the place.
//   role       – an agent's job at the place ("Lifeguard" at the Beach), for answering in character.
//   asker      – whoever asks the next question out loud. The person they ask asks next.
//   accusation – any seated player can call a vote once a round: "I think Leo is the spy!".
//                Everyone else votes yes or no; more than half saying yes means Leo is picked.
//   last vote  – when the clock runs out, everyone points at who they think the spy is.
//   guess      – a spy can stop the game at any time while questions are going, and name the place.
//
// The game is one aggregate (SecretLocGame). Every command below checks its own preconditions and
// throws Refusal for a user-facing "no"; the module (index.ts) only decides who may ask for it.
import { type Seen, remember, freshFirst, Ballots, Clock, pickOne, refuse, shuffle, type Rng } from "../../kit";
import { PLACES, deckOf, type DeckChoice, type Place, type Role } from "./places";

export type { Rng };
export type Present = (pid: string) => boolean;

export interface Rules {
  readonly deck: DeckChoice;
  readonly minutes: number;
  readonly spies: number; // 0 = pick from the table size
  readonly rounds: number;
}

export type Phase = "peek" | "ask" | "accuse" | "lastVote" | "reveal" | "gameOver";

export interface Accusation {
  readonly by: string;
  readonly suspect: string;
  votes: Record<string, boolean>; // voter -> "yes, it's the spy"
}

export type How =
  | "caught" // a vote picked a spy
  | "wrongPick" // a vote picked an agent
  | "guessed" // a spy named the place
  | "badGuess" // a spy named the wrong place
  | "escaped" // the last vote didn't land on anyone
  | "left"; // every spy left the game, nobody scores

export interface Outcome {
  readonly winner: "agents" | "spies" | "nobody";
  readonly how: How;
  readonly who: string | null; // the picked player, or the spy who guessed
  readonly by: string | null; // who called the winning vote
  readonly guess: number | null; // the place a spy guessed
}

export interface Round {
  place: number; // index into PLACES
  seated: string[];
  spies: string[];
  roles: Record<string, number>; // agent -> index into the place's roles
  seen: string[];
  asker: string | null;
  lastAsker: string | null; // who just asked the asker (no asking straight back)
  asked: number;
  timer: Clock.Timer;
  accusation: Accusation | null;
  accusers: string[]; // already called their vote this round
  lastVotes: Record<string, string>; // voter -> suspect
  outcome: Outcome | null;
  deltas: Record<string, number>;
}

export interface SecretLocGame {
  rules: Rules;
  deck: number[]; // the places in play, as PLACES indexes
  phase: Phase;
  round: number; // 1-based
  scores: Record<string, number>;
  used: number[]; // places already played in this room, longest ago first
  r: Round;
}

export const POINTS = { agent: 1, accuser: 1, spy: 2, guess: 4 } as const;
export const MIN_PLAYERS = 3;

// ---------- small pure helpers ----------

/** Spies for a table of n: 1 up to 12, 2 up to 24, then 3. At least three agents per spy. */
export function spyCountFor(n: number, asked: number): number {
  const auto = n <= 12 ? 1 : n <= 24 ? 2 : 3;
  const want = asked > 0 ? asked : auto;
  return Math.max(1, Math.min(want, Math.floor(n / 4) || 1));
}

export const placeOf = (g: SecretLocGame): Place => PLACES[g.r.place];
export const isSpy = (g: SecretLocGame, pid: string) => g.r.spies.includes(pid);
export const isSeated = (g: SecretLocGame, pid: string) => g.r.seated.includes(pid);
export const roleOf = (g: SecretLocGame, pid: string): Role | null => {
  const i = g.r.roles[pid];
  return i === undefined ? null : placeOf(g).roles[i];
};
export const roundMs = (g: SecretLocGame) => g.rules.minutes * 60_000;

/** Who votes on an accusation: everyone seated but the suspect (the caller already said yes). */
export const jurors = (g: SecretLocGame, a: Accusation): string[] => g.r.seated.filter((p) => p !== a.suspect);
export const yesCount = (a: Accusation) => Object.values(a.votes).filter(Boolean).length;
/** More than half the jurors say yes. */
export const passes = (g: SecretLocGame, a: Accusation) => yesCount(a) * 2 > jurors(g, a).length;

/** What a seated player's card says. */
export type Card = { kind: "agent"; place: number; role: Role } | { kind: "spy" };
export function cardFor(g: SecretLocGame, pid: string): Card | null {
  if (!isSeated(g, pid)) return null;
  if (isSpy(g, pid)) return { kind: "spy" };
  return { kind: "agent", place: g.r.place, role: roleOf(g, pid)! };
}

/** Players the game is waiting on right now (for the shared-phone nudge). */
export function waitingOn(g: SecretLocGame, present: Present): string[] {
  const r = g.r;
  switch (g.phase) {
    case "peek": return Ballots.waitingOn(r.seated, (p) => r.seen.includes(p), present);
    case "ask": return r.asker && present(r.asker) ? [r.asker] : [];
    case "accuse": return r.accusation ? Ballots.waitingOn(jurors(g, r.accusation), (p) => p in r.accusation!.votes || p === r.accusation!.by, present) : [];
    case "lastVote": return Ballots.waitingOn(r.seated, Ballots.inBox(r.lastVotes), present);
    default: return [];
  }
}

function emptyRound(): Round {
  return {
    place: 0, seated: [], spies: [], roles: {}, seen: [], asker: null, lastAsker: null, asked: 0, timer: Clock.stopped,
    accusation: null, accusers: [], lastVotes: {}, outcome: null, deltas: {},
  };
}

// ---------- commands on the aggregate ----------

export function newGame(rules: Rules, players: readonly string[], rng: Rng, seen: Seen = []): SecretLocGame {
  const g: SecretLocGame = { rules, deck: deckOf(rules.deck), phase: "peek", round: 0, scores: {}, used: seen.map(Number), r: emptyRound() };
  for (const p of players) g.scores[p] = 0;
  deal(g, players, rng);
  return g;
}

/** A new round: a fresh place, new spies, and a role for every agent (spread out, then repeated). */
export function deal(g: SecretLocGame, players: readonly string[], rng: Rng): void {
  if (players.length < MIN_PLAYERS) refuse(`Need at least ${MIN_PLAYERS} players`);
  const used = g.used.map(String);
  const [place] = freshFirst(g.deck, String, used, rng);
  g.used = remember(used, [String(place)]).map(Number);
  const seated = shuffle(players, rng);
  const spies = seated.slice(0, spyCountFor(seated.length, g.rules.spies));
  const agents = shuffle(seated.filter((p) => !spies.includes(p)), rng);
  const jobs = shuffle(PLACES[place].roles.map((_, i) => i), rng);
  const roles = Object.fromEntries(agents.map((p, i) => [p, jobs[i % jobs.length]]));
  for (const p of players) g.scores[p] ??= 0;
  g.round += 1;
  g.phase = "peek";
  g.r = { ...emptyRound(), place, seated: shuffle(seated, rng), spies, roles };
}

export function markSeen(g: SecretLocGame, pid: string, now: number, present: Present, rng: Rng): void {
  if (g.phase !== "peek") return;
  if (!isSeated(g, pid)) refuse("You're in next round");
  if (!g.r.seen.includes(pid)) g.r.seen.push(pid);
  if (Ballots.allIn(g.r.seated, (p) => g.r.seen.includes(p), present)) beginAsking(g, now, present, rng);
}

/** Questions start. The first asker is an agent, so the spy isn't put on the spot straight away. */
export function beginAsking(g: SecretLocGame, now: number, present: Present, rng: Rng): void {
  if (g.phase !== "peek") refuse("Not now");
  const agents = g.r.seated.filter((p) => !isSpy(g, p));
  const awake = agents.filter(present);
  g.phase = "ask";
  g.r.asker = pickOne(awake.length ? awake : agents, rng);
  g.r.timer = Clock.running(now, roundMs(g));
}

/** The asker says who they asked. That player answers, then asks the next question. */
export function askWho(g: SecretLocGame, asker: string, target: string): void {
  if (g.phase !== "ask") refuse("Not now");
  if (g.r.asker !== asker) refuse("It's not your turn to ask");
  if (!isSeated(g, target)) refuse("They're not playing this round");
  if (target === asker) refuse("Ask someone else!");
  if (target === g.r.lastAsker && g.r.seated.length > 2) refuse("No asking straight back! Pick someone else.");
  g.r.lastAsker = asker;
  g.r.asker = target;
  g.r.asked += 1;
}

/** The helper hands the question to someone else (the asker's phone fell asleep, or they're stuck). */
export function newAsker(g: SecretLocGame, present: Present, rng: Rng): void {
  if (g.phase !== "ask") refuse("Not now");
  const others = g.r.seated.filter((p) => p !== g.r.asker);
  const awake = others.filter(present);
  g.r.lastAsker = null;
  g.r.asker = pickOne(awake.length ? awake : others, rng);
}

export function togglePause(g: SecretLocGame, now: number): void {
  if (g.phase !== "ask") refuse("Not now");
  g.r.timer = Clock.togglePause(g.r.timer, now);
}

/** "I think it's Leo!" The clock stops while everyone votes. */
export function accuse(g: SecretLocGame, by: string, suspect: string, now: number): void {
  if (g.phase !== "ask") refuse("You can only call a vote while questions are going");
  if (!isSeated(g, by)) refuse("You're in next round");
  if (!isSeated(g, suspect)) refuse("They're not playing this round");
  if (by === suspect) refuse("You can't pick yourself!");
  if (g.r.accusers.includes(by)) refuse("You already called a vote this round");
  g.r.accusers.push(by);
  g.r.accusation = { by, suspect, votes: { [by]: true } };
  g.r.timer = Clock.pause(g.r.timer, now);
  g.phase = "accuse";
}

export function voteOnAccusation(g: SecretLocGame, voter: string, yes: boolean, now: number, present: Present): void {
  const a = g.r.accusation;
  if (g.phase !== "accuse" || !a) refuse("There's no vote right now");
  if (!isSeated(g, voter)) refuse("You're in next round");
  if (voter === a.suspect) refuse("Everyone else is voting on you!");
  if (voter === a.by) refuse("You called this vote, so you already said yes");
  a.votes[voter] = yes;
  if (Ballots.allIn(jurors(g, a), Ballots.inBox(a.votes), present)) closeAccusation(g, now);
}

/** Count the accusation: picked means the round ends; not picked means questions carry on. */
export function closeAccusation(g: SecretLocGame, now: number): void {
  const a = g.r.accusation;
  if (g.phase !== "accuse" || !a) refuse("There's no vote right now");
  if (passes(g, a)) {
    const caught = isSpy(g, a.suspect);
    return settle(g, { winner: caught ? "agents" : "spies", how: caught ? "caught" : "wrongPick", who: a.suspect, by: a.by, guess: null });
  }
  g.r.accusation = null;
  g.phase = "ask";
  g.r.timer = Clock.resume(g.r.timer, now);
}

/** A spy names the place. Right: the spies win. Wrong: the agents do. */
export function spyGuess(g: SecretLocGame, spy: string, place: number): void {
  if (g.phase !== "ask") refuse("You can guess while questions are going");
  if (!isSpy(g, spy)) refuse("Only the spy can guess the place");
  if (!g.deck.includes(place)) refuse("Pick one of the places");
  const right = place === g.r.place;
  settle(g, { winner: right ? "spies" : "agents", how: right ? "guessed" : "badGuess", who: spy, by: null, guess: place });
}

/** Time's up: everyone points at a suspect. */
export function openLastVote(g: SecretLocGame): void {
  if (g.phase !== "ask") refuse("Not now");
  g.phase = "lastVote";
  g.r.timer = Clock.stopped;
}

export function castLastVote(g: SecretLocGame, voter: string, suspect: string, present: Present): void {
  if (g.phase !== "lastVote") refuse("Voting isn't open");
  if (!isSeated(g, voter)) refuse("You're in next round");
  if (!isSeated(g, suspect)) refuse("They're not playing this round");
  if (voter === suspect) refuse("You can't vote for yourself!");
  g.r.lastVotes[voter] = suspect;
  if (Ballots.allIn(g.r.seated, Ballots.inBox(g.r.lastVotes), present)) countLastVote(g);
}

/** One clear leader is picked. A tie (or no votes) means the spies got away. */
export function countLastVote(g: SecretLocGame): void {
  if (g.phase !== "lastVote") refuse("Not now");
  const top = Ballots.clearLeader(Ballots.tally(Object.values(g.r.lastVotes)));
  if (top === null) return settle(g, { winner: "spies", how: "escaped", who: null, by: null, guess: null });
  const caught = isSpy(g, top);
  settle(g, { winner: caught ? "agents" : "spies", how: caught ? "caught" : "wrongPick", who: top, by: null, guess: null });
}

export function tick(g: SecretLocGame, now: number): void {
  if (g.phase === "ask" && Clock.expired(g.r.timer, now)) openLastVote(g);
}

export const nextAlarm = (g: SecretLocGame): number | null => (g.phase === "ask" ? Clock.alarmAt(g.r.timer) : null);

/** Score the round. Agents win: 1 each, +1 for whoever called the vote. Spies win: 2 each, 4 for naming the place. */
function settle(g: SecretLocGame, o: Outcome): void {
  const d: Record<string, number> = Object.fromEntries(g.r.seated.map((p) => [p, 0]));
  if (o.winner === "agents") {
    for (const p of g.r.seated) if (!isSpy(g, p)) d[p] += POINTS.agent;
    if (o.by && !isSpy(g, o.by)) d[o.by] += POINTS.accuser;
  } else if (o.winner === "spies") {
    for (const s of g.r.spies) d[s] = o.how === "guessed" && s === o.who ? POINTS.guess : POINTS.spy;
  }
  for (const [p, n] of Object.entries(d)) g.scores[p] = (g.scores[p] ?? 0) + n;
  g.r.deltas = d;
  g.r.outcome = o;
  g.r.accusation = null;
  g.r.timer = Clock.stopped;
  g.phase = "reveal";
}

export function nextRound(g: SecretLocGame, players: readonly string[], rng: Rng): void {
  if (g.phase !== "reveal") refuse("Not now");
  if (g.round >= g.rules.rounds) {
    g.phase = "gameOver";
    return;
  }
  deal(g, players, rng);
}

export function playAgain(g: SecretLocGame, players: readonly string[], rng: Rng): void {
  if (g.phase !== "gameOver") refuse("Not now");
  g.round = 0;
  g.scores = {};
  deal(g, players, rng);
}

export function addPlayer(g: SecretLocGame, pid: string): void {
  g.scores[pid] ??= 0; // sits out until the next deal
}

/** A player left mid-round. If every spy is gone the round is called off. */
export function removePlayer(g: SecretLocGame, pid: string, now: number, present: Present, rng: Rng): void {
  delete g.scores[pid];
  if (!isSeated(g, pid)) return;
  const r = g.r;
  r.seated = r.seated.filter((p) => p !== pid);
  r.spies = r.spies.filter((p) => p !== pid);
  r.seen = r.seen.filter((p) => p !== pid);
  delete r.roles[pid];
  delete r.lastVotes[pid];
  for (const [v, s] of Object.entries(r.lastVotes)) if (s === pid) delete r.lastVotes[v];
  if (r.lastAsker === pid) r.lastAsker = null;
  if (g.phase === "reveal" || g.phase === "gameOver") return;
  if (r.spies.length === 0 || r.seated.length < 2) return settle(g, { winner: "nobody", how: "left", who: null, by: null, guess: null });
  switch (g.phase) {
    case "peek":
      if (Ballots.allIn(r.seated, (p) => r.seen.includes(p), present)) beginAsking(g, now, present, rng);
      return;
    case "ask":
      if (r.asker === pid) newAsker(g, present, rng);
      return;
    case "accuse": {
      const a = r.accusation!;
      if (a.suspect === pid || a.by === pid) {
        r.accusation = null;
        g.phase = "ask";
        r.timer = Clock.resume(r.timer, now);
        if (r.asker === pid) newAsker(g, present, rng);
        return;
      }
      delete a.votes[pid];
      if (r.asker === pid) r.asker = pickOne(r.seated, rng);
      if (Ballots.allIn(jurors(g, a), Ballots.inBox(a.votes), present)) closeAccusation(g, now);
      return;
    }
    case "lastVote":
      if (Ballots.allIn(r.seated, Ballots.inBox(r.lastVotes), present)) countLastVote(g);
      return;
  }
}
