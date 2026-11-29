// Two Truths and a Lie: the domain model. Pure rules, no sockets and no room. The caller passes an
// Env (the clock, randomness, who's in the room and who's awake), so every rule is unit-testable.
//
// Ubiquitous language:
//   set       – three short statements a player writes about themselves, one of them made up.
//   the lie   – the made-up statement in a set.
//   telling   – one player's set on the big screen while everyone else votes. Each set is told once.
//   teller    – the player whose set is up. They don't vote on their own set.
//   spot      – a vote on the lie: +1 to the voter.
//   fool      – a vote on a true statement: +1 to the teller.
//
// The game is one immutable aggregate (TwoTruths). Every command takes the current value and
// returns the next one, refusing (kit `refuse`) for a user-facing "no".
import { Collect, normalize, refuse, refuseUnless, Scores, shuffle, type Rng } from "../../kit";

export const MIN_PLAYERS = 3;
export const MAX_STATEMENT = 90;
export const POINTS = { spot: 1, fool: 1 } as const;

export interface Rules {
  /** Seconds to write a set; 0 = no clock (the host starts when everyone's in). */
  readonly writeSeconds: number;
  /** Seconds to vote on each set; 0 = no clock. */
  readonly voteSeconds: number;
  /** Whether the TV reads each set aloud (read by the client; kept here so the view can show it). */
  readonly readAloud: boolean;
}

export type Statements = readonly [string, string, string];
export type Choice = 0 | 1 | 2;

/** What a player hands in while writing: three statements in the order they wrote them, and which is the lie. */
export interface Entry {
  readonly statements: Statements;
  readonly lie: Choice;
}

/** A set ready for the big screen: statements shuffled so the lie's position gives nothing away. */
export interface Telling {
  readonly teller: string;
  readonly statements: Statements;
  readonly lie: Choice;
}

export type Phase = "write" | "vote" | "reveal" | "gameOver";

export interface TwoTruths {
  readonly rules: Rules;
  /** Counts games played in this room session (1, 2, ...), so phones can keep a fresh draft per game. */
  readonly edition: number;
  readonly phase: Phase;
  readonly writing: Collect.Window<Entry>;
  /** Sets still to be told, in order. */
  readonly queue: ReadonlyArray<Telling>;
  /** The set on screen now (vote and reveal). */
  readonly current: Telling | null;
  /** How many sets have come up so far, counting the current one, and how many there are in all. */
  readonly told: number;
  readonly total: number;
  readonly ballots: Collect.Window<Choice>;
  readonly scores: Scores.Points;
  /** Points won on the current set, once revealed. */
  readonly deltas: Scores.Points;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  /** Everyone in the room, in join order. */
  readonly ids: ReadonlyArray<string>;
  /** Is this phone awake? Sleeping phones aren't waited for. */
  readonly present: (pid: string) => boolean;
}

const ms = (seconds: number): number | null => (seconds > 0 ? seconds * 1000 : null);
const closedWindow = <T>(): Collect.Window<T> => Collect.open<T>([], 0, null);

// ---------- policies ----------

/** Check a set a phone sent and tidy it up, or refuse with what to fix. */
export function checkEntry(raw: ReadonlyArray<string>, lie: number): Entry {
  refuseUnless(raw.length === 3, "Write three things");
  const statements = raw.map((s) => s.replace(/\s+/g, " ").trim().slice(0, MAX_STATEMENT));
  refuseUnless(statements.every((s) => normalize(s).length > 0), "Fill in all three");
  refuseUnless(new Set(statements.map(normalize)).size === 3, "Make all three different");
  refuseUnless(lie === 0 || lie === 1 || lie === 2, "Pick which one is the lie");
  return { statements: statements as unknown as Statements, lie: lie as Choice };
}

/** Shuffle a set's statements and follow the lie to its new spot. */
export function deal(teller: string, e: Entry, rng: Rng): Telling {
  const order = shuffle([0, 1, 2] as Choice[], rng);
  return { teller, statements: order.map((i) => e.statements[i]) as unknown as Statements, lie: order.indexOf(e.lie) as Choice };
}

/** Points for one telling: +1 per voter who spotted the lie, +1 to the teller for each voter fooled. */
export function score(t: Telling, votes: Readonly<Record<string, Choice>>): Record<string, number> {
  const d: Record<string, number> = { [t.teller]: 0 };
  for (const [voter, choice] of Object.entries(votes)) {
    if (choice === t.lie) d[voter] = (d[voter] ?? 0) + POINTS.spot;
    else {
      d[voter] = d[voter] ?? 0;
      d[t.teller] += POINTS.fool;
    }
  }
  return d;
}

// ---------- commands ----------

export function start(rules: Rules, env: Env, edition = 1): TwoTruths {
  refuseUnless(env.ids.length >= MIN_PLAYERS, `Need at least ${MIN_PLAYERS} players`);
  return {
    rules,
    edition,
    phase: "write",
    writing: Collect.open(env.ids, env.now, ms(rules.writeSeconds)),
    queue: [],
    current: null,
    told: 0,
    total: 0,
    ballots: closedWindow(),
    scores: Object.fromEntries(env.ids.map((p) => [p, 0])),
    deltas: {},
  };
}

export function submit(g: TwoTruths, pid: string, statements: ReadonlyArray<string>, lie: number, env: Env): TwoTruths {
  if (g.phase !== "write") refuse("Writing is over");
  const writing = Collect.put(g.writing, pid, checkEntry(statements, lie), "You'll play next game");
  return maybeCloseWriting({ ...g, writing }, env);
}

/** Take your set back to change it. */
export function unsubmit(g: TwoTruths, pid: string): TwoTruths {
  if (g.phase !== "write") refuse("Writing is over");
  return { ...g, writing: Collect.take(g.writing, pid) };
}

/** The host stops waiting for stragglers. */
export function startTelling(g: TwoTruths, env: Env): TwoTruths {
  if (g.phase !== "write") refuse("Not now");
  if (!Collect.entries(g.writing).length) refuse("Nobody has written theirs yet");
  return closeWriting(g, env);
}

function maybeCloseWriting(g: TwoTruths, env: Env): TwoTruths {
  if (g.phase !== "write" || !Collect.isClosed(g.writing, env.now, env.present)) return g;
  // Time ran out with nothing handed in: stop the clock and wait for the first set.
  if (!Collect.entries(g.writing).length) return { ...g, writing: { ...g.writing, timer: { deadline: null, pausedLeft: null } } };
  return closeWriting(g, env);
}

function closeWriting(g: TwoTruths, env: Env): TwoTruths {
  const sets = shuffle(Collect.entries(g.writing), env.rng).map(([pid, e]) => deal(pid, e, env.rng));
  return tellNext({ ...g, queue: sets, told: 0, total: sets.length }, env);
}

/** Put the next set up for a vote, or end the game when every set has been told. */
function tellNext(g: TwoTruths, env: Env): TwoTruths {
  const queue = g.queue.filter((t) => env.ids.includes(t.teller));
  const [current, ...rest] = queue;
  if (!current) return { ...g, phase: "gameOver", queue: [], current: null, ballots: closedWindow(), deltas: {} };
  const voters = env.ids.filter((p) => p !== current.teller);
  const next: TwoTruths = {
    ...g,
    phase: "vote",
    queue: rest,
    current,
    told: g.told + 1,
    total: g.told + queue.length,
    ballots: Collect.open(voters, env.now, ms(g.rules.voteSeconds)),
    deltas: {},
  };
  return maybeCloseVote(next, env);
}

export function vote(g: TwoTruths, pid: string, choice: number, env: Env): TwoTruths {
  if (g.phase !== "vote" || !g.current) refuse("Voting isn't open");
  if (pid === g.current.teller) refuse("No voting on your own!");
  refuseUnless(choice === 0 || choice === 1 || choice === 2, "Pick one of the three");
  const ballots = Collect.put(g.ballots, pid, choice as Choice, "You can vote on the next one");
  return maybeCloseVote({ ...g, ballots }, env);
}

function maybeCloseVote(g: TwoTruths, env: Env): TwoTruths {
  return g.phase === "vote" && Collect.isClosed(g.ballots, env.now, env.present) ? reveal(g) : g;
}

/** The host stops the vote early. */
export function revealNow(g: TwoTruths): TwoTruths {
  if (g.phase !== "vote") refuse("Not now");
  return reveal(g);
}

function reveal(g: TwoTruths): TwoTruths {
  const t = g.current!;
  const deltas = score(t, g.ballots.box);
  const scores = Object.entries(deltas).reduce<Scores.Points>((s, [p, n]) => Scores.addPoints(s, p, n), g.scores);
  return { ...g, phase: "reveal", scores, deltas, ballots: { ...g.ballots, timer: { deadline: null, pausedLeft: null } } };
}

export function next(g: TwoTruths, env: Env): TwoTruths {
  if (g.phase !== "reveal") refuse("Not now");
  return tellNext(g, env);
}

export function playAgain(g: TwoTruths, env: Env): TwoTruths {
  if (g.phase !== "gameOver") refuse("Not now");
  return start(g.rules, env, g.edition + 1);
}

export function tick(g: TwoTruths, env: Env): TwoTruths {
  if (g.phase === "write") return maybeCloseWriting(g, env);
  if (g.phase === "vote") return maybeCloseVote(g, env);
  return g;
}

export function nextAlarm(g: TwoTruths): number | null {
  if (g.phase === "write") return Collect.alarmAt(g.writing);
  if (g.phase === "vote") return Collect.alarmAt(g.ballots);
  return null;
}

/** Someone joined mid-game: they can still write if writing is open, and vote from the next set. */
export function join(g: TwoTruths, pid: string): TwoTruths {
  const scores = { ...g.scores, [pid]: g.scores[pid] ?? 0 };
  if (g.phase === "write" && !g.writing.seated.includes(pid)) return { ...g, scores, writing: { ...g.writing, seated: [...g.writing.seated, pid] } };
  return { ...g, scores };
}

/** Someone left the room: drop their set and their votes; if their set is being voted on, move on. */
export function leave(g: TwoTruths, pid: string, roomEnv: Env): TwoTruths {
  const env: Env = { ...roomEnv, ids: roomEnv.ids.filter((p) => p !== pid) }; // the room drops them after this
  const { [pid]: _, ...scores } = g.scores;
  const base: TwoTruths = {
    ...g,
    scores,
    writing: Collect.unseat(g.writing, pid),
    ballots: Collect.unseat(g.ballots, pid),
    queue: g.queue.filter((t) => t.teller !== pid),
  };
  if (g.phase === "write") return maybeCloseWriting(base, env);
  if (g.phase === "vote" && g.current?.teller === pid) return tellNext({ ...base, told: g.told - 1 }, env);
  if (g.phase === "vote") return maybeCloseVote(base, env);
  return base;
}

// ---------- reads ----------

export const isTeller = (g: TwoTruths, pid: string | null): boolean => pid !== null && g.current?.teller === pid;
export const votersOn = (g: TwoTruths, choice: Choice): string[] => Collect.entries(g.ballots).filter(([, c]) => c === choice).map(([p]) => p);
export const standings = (g: TwoTruths, ids: ReadonlyArray<string>) => Scores.standings(g.scores, ids.filter((p) => p in g.scores));
