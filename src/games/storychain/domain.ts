// Story Chain: the domain model. Pure rules: every command takes the game and an Env (clock,
// randomness, who's in the room) and returns the next game, or refuses. No sockets, no room state.
//
// Ubiquitous language:
//   story    – a chain of lines written one at a time by its writers, in turn. Big rooms play
//              several stories at once, each with its own writers, so nobody waits long.
//   writers  – the players passing one story around, in pass order. Each player is in one story.
//   line     – one sentence a writer adds. While writing, a writer sees only the line before.
//   turn     – the writer holding the story right now. Sleeping phones are passed over.
//   spark    – a ready-made line a player can tap instead of typing. A turn that runs out of time
//              gets the first spark, so a story never stalls.
//   reading  – the TV shows and reads each finished story, one line at a time.
//   funniest – with two or more stories, everyone votes for the funniest one (never their own).
import { type Seen, freshFirst, Ballots, Clock, Collect, clip, refuse, shuffle, type Rng, type Roster } from "../../kit";
import { sparksFor, type Place } from "./sparks";

export interface Rules {
  /** Lines in each story (at least one per writer). */
  readonly lines: number;
  /** Most writers on one story; more players means more stories at once. */
  readonly perStory: number;
  /** Seconds per line; 0 means no clock (the helper can skip a stuck turn). */
  readonly seconds: number;
  readonly vote: boolean;
  readonly readAloud: boolean;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly roster: Pick<Roster, "ids" | "connected">;
  /** Sparks this room has already been offered (kit/memory.ts). */
  readonly seen?: Seen;
}

export type Phase = "write" | "read" | "vote" | "end";

export interface Line {
  readonly by: string;
  readonly text: string;
  /** Filled with a spark because the turn ran out (or was skipped). */
  readonly auto: boolean;
}

export interface Story {
  readonly id: number;
  readonly writers: ReadonlyArray<string>;
  readonly length: number;
  readonly lines: ReadonlyArray<Line>;
  /** Who is writing now; null once the story is done. */
  readonly turn: string | null;
  readonly timer: Clock.Timer;
  /** Tap-to-use lines for this turn. */
  readonly sparks: ReadonlyArray<string>;
}

export interface StoryChain {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly stories: ReadonlyArray<Story>;
  /** Index of the story on the TV while reading. */
  readonly show: number;
  /** When the story on show started (server ms); lines appear on beats after it. */
  readonly shownAt: number;
  readonly vote: Collect.Window<number>;
}

export const MIN_PLAYERS = 2;
export const MAX_LINE = 120;
export const SPARKS = 3;
const VOTE_MS = 45_000;
/** Reading beats: a pause for the title, then time to say each line. */
export const READ_LEAD_MS = 1800;
export const beatMs = (text: string): number => 1100 + 62 * text.length;

// ---------- reads ----------

export const isDone = (s: Story): boolean => s.turn === null;
export const storyOf = (g: StoryChain, pid: string): Story | undefined => g.stories.find((s) => s.writers.includes(pid));
export const storyHeldBy = (g: StoryChain, pid: string): Story | undefined => (g.phase === "write" ? g.stories.find((s) => s.turn === pid) : undefined);
export const placeOf = (s: Pick<Story, "lines" | "length">): Place => (s.lines.length === 0 ? "start" : s.lines.length >= s.length - 1 ? "end" : "middle");
export const lastLine = (s: Story): Line | undefined => s.lines[s.lines.length - 1];

/** Server times at which each line of the story on show appears (and is read aloud). */
export const readTimes = (s: Story, shownAt: number): number[] => {
  let at = shownAt + READ_LEAD_MS;
  return s.lines.map((l) => {
    const t = at;
    at += beatMs(l.text);
    return t;
  });
};
/** When the whole story on show has been read. */
export const readEnd = (s: Story, shownAt: number): number => s.lines.reduce((at, l) => at + beatMs(l.text), shownAt + READ_LEAD_MS);

/**
 * How many turns until `pid` holds their story again (0 = now), or null when they won't write in
 * it again. Assumes sleeping phones wake up, so it's a promise, not a schedule.
 */
export function turnsUntil(s: Story, pid: string): number | null {
  if (s.turn === null || !s.writers.includes(pid)) return null;
  const n = s.writers.length;
  const at = s.writers.indexOf(s.turn);
  const steps = (s.writers.indexOf(pid) - at + n) % n;
  return s.lines.length + steps < s.length ? steps : null;
}

// ---------- policies ----------

/** Split players into the fewest stories of at most `per` writers, sizes as even as possible. */
export const formStories = (pids: ReadonlyArray<string>, per: number): string[][] => {
  if (!pids.length) return [];
  const count = Math.ceil(pids.length / Math.max(1, per));
  const out: string[][] = Array.from({ length: count }, () => []);
  pids.forEach((p, i) => out[i % count].push(p));
  return out;
};

/**
 * The next writer after `after` (or the first, when null): the next awake phone in pass order,
 * never the same writer twice running unless they're alone. Everyone asleep: just the next one.
 */
export function nextWriter(writers: ReadonlyArray<string>, after: string | null, connected: (pid: string) => boolean): string | null {
  const n = writers.length;
  if (!n) return null;
  const from = after === null ? 0 : (writers.indexOf(after) + 1) % n;
  const order = Array.from({ length: n }, (_, k) => writers[(from + k) % n]);
  const others = n > 1 && after !== null ? order.filter((p) => p !== after) : order;
  return others.find(connected) ?? others[0];
}

/** Sparks for a turn: ones this story hasn't used yet, and the room hasn't been offered if possible. */
export function pickSparks(place: Place, used: ReadonlyArray<string>, rng: Rng, seen: Seen = []): string[] {
  const all = sparksFor(place);
  const fresh = all.filter((t) => !used.includes(t));
  return freshFirst(fresh.length >= SPARKS ? fresh : all, (t) => t, seen, rng).slice(0, SPARKS);
}

// ---------- commands ----------

const turnTimer = (rules: Rules, now: number): Clock.Timer => (rules.seconds > 0 ? Clock.running(now, rules.seconds * 1000) : Clock.stopped);

/** Hand the story to its next writer, or finish it. */
function pass(s: Story, rules: Rules, env: Env): Story {
  if (s.lines.length >= s.length || !s.writers.length) return { ...s, turn: null, timer: Clock.stopped, sparks: [] };
  const turn = nextWriter(s.writers, s.turn, env.roster.connected);
  return { ...s, turn, timer: turnTimer(rules, env.now), sparks: pickSparks(placeOf(s), s.lines.map((l) => l.text), env.rng, env.seen) };
}

const emptyVote = (): Collect.Window<number> => Collect.open<number>([], 0, null);

export function newGame(rules: Rules, env: Env): StoryChain {
  const players = env.roster.ids();
  if (players.length < MIN_PLAYERS) refuse(`Need at least ${MIN_PLAYERS} players`);
  const groups = formStories(shuffle(players, env.rng), rules.perStory);
  const stories = groups.map((writers, id) =>
    pass({ id, writers, length: Math.max(rules.lines, writers.length), lines: [], turn: null, timer: Clock.stopped, sparks: [] }, rules, env),
  );
  return { rules, phase: "write", stories, show: 0, shownAt: env.now, vote: emptyVote() };
}

const withStory = (g: StoryChain, s: Story): StoryChain => ({ ...g, stories: g.stories.map((x) => (x.id === s.id ? s : x)) });

/** Writing is over once every story is done: start reading (stories nobody wrote in are dropped). */
function maybeRead(g: StoryChain, env: Env): StoryChain {
  if (g.phase !== "write" || !g.stories.every(isDone)) return g;
  const stories = g.stories.filter((s) => s.lines.length > 0).map((s, id) => ({ ...s, id }));
  return stories.length ? { ...g, phase: "read", stories, show: 0, shownAt: env.now } : { ...g, phase: "end", stories };
}

/** The writer holding a story adds their line, and it moves on. */
export function addLine(g: StoryChain, pid: string, raw: string, env: Env): StoryChain {
  if (g.phase !== "write") refuse("The stories are finished!");
  const s = storyHeldBy(g, pid);
  if (!s) refuse(storyOf(g, pid) ? "Not your turn yet. Hold tight!" : "You'll be in the next story");
  const text = clip(raw.replace(/\s+/g, " "), MAX_LINE);
  if (!text) refuse("Write a line first");
  return maybeRead(withStory(g, pass({ ...s, lines: [...s.lines, { by: pid, text, auto: false }] }, g.rules, env)), env);
}

/** Fill a stuck turn with its first spark and move on (the clock ran out, or the helper skipped). */
function fill(g: StoryChain, s: Story, env: Env): StoryChain {
  if (s.turn === null) return g;
  const text = s.sparks[0] ?? pickSparks(placeOf(s), [], env.rng)[0];
  return withStory(g, pass({ ...s, lines: [...s.lines, { by: s.turn, text, auto: true }] }, g.rules, env));
}

export function skipTurn(g: StoryChain, storyId: number, env: Env): StoryChain {
  if (g.phase !== "write") refuse("Not writing right now");
  const s = g.stories.find((x) => x.id === storyId);
  if (!s || isDone(s)) refuse("That story is finished");
  return maybeRead(fill(g, s, env), env);
}

/** On to the next story, then the vote (or the end). */
export function readNext(g: StoryChain, env: Env): StoryChain {
  if (g.phase !== "read") refuse("Not reading right now");
  if (g.show + 1 < g.stories.length) return { ...g, show: g.show + 1, shownAt: env.now };
  if (g.rules.vote && g.stories.length >= 2) {
    const ms = g.rules.seconds > 0 ? VOTE_MS : null;
    return settle({ ...g, phase: "vote", vote: Collect.open<number>(env.roster.ids(), env.now, ms) }, env);
  }
  return { ...g, phase: "end" };
}

export function readAgain(g: StoryChain, env: Env): StoryChain {
  if (g.phase !== "read") refuse("Not reading right now");
  return { ...g, shownAt: env.now };
}

/** A player votes for the funniest story. Not their own; they can change it until the vote closes. */
export function voteFunniest(g: StoryChain, pid: string, storyId: number, env: Env): StoryChain {
  if (g.phase !== "vote") refuse("Voting is closed");
  const s = g.stories.find((x) => x.id === storyId);
  if (!s) refuse("That story isn't here");
  if (s.writers.includes(pid) || s.lines.some((l) => l.by === pid)) refuse("That's your story! Pick another one.");
  return settle({ ...g, vote: Collect.put(g.vote, pid, storyId, "You can vote next game") }, env);
}

export function closeVote(g: StoryChain): StoryChain {
  if (g.phase !== "vote") refuse("Not voting right now");
  return { ...g, phase: "end" };
}

export function playAgain(g: StoryChain, env: Env): StoryChain {
  if (g.phase !== "end") refuse("The stories aren't finished yet");
  return newGame(g.rules, env);
}

/** Apply whatever the clocks or a full ballot box have decided. */
export function settle(g: StoryChain, env: Env): StoryChain {
  if (g.phase === "write") {
    let next = g;
    for (const s of g.stories) if (s.turn !== null && Clock.expired(s.timer, env.now)) next = fill(next, s, env);
    return maybeRead(next, env);
  }
  if (g.phase === "vote" && Collect.isClosed(g.vote, env.now, env.roster.connected)) return { ...g, phase: "end" };
  return g;
}

export const nextAlarm = (g: StoryChain): number | null =>
  g.phase === "write" ? Clock.earliest(...g.stories.map((s) => Clock.alarmAt(s.timer))) : g.phase === "vote" ? Collect.alarmAt(g.vote) : null;

// ---------- the room changes ----------

/** Someone joined mid-game: while writing, they join the story with the fewest writers that's still going. */
export function playerJoined(g: StoryChain, pid: string): StoryChain {
  if (g.phase !== "write" || storyOf(g, pid)) return g;
  const open = g.stories.filter((s) => !isDone(s));
  if (!open.length) return g;
  const s = open.reduce((a, b) => (b.writers.length < a.writers.length ? b : a));
  const writers = [...s.writers, pid];
  return withStory(g, { ...s, writers, length: Math.max(s.length, writers.length) });
}

/** Someone left: their lines stay, they leave the pass order, and a story they held moves on. */
export function playerLeft(g: StoryChain, pid: string, env: Env): StoryChain {
  if (g.phase === "vote") return settle({ ...g, vote: Collect.unseat(g.vote, pid) }, env);
  if (g.phase !== "write") return g;
  const s = storyOf(g, pid);
  if (!s) return g;
  const at = s.writers.indexOf(pid);
  const writers = s.writers.filter((p) => p !== pid);
  let next: Story = { ...s, writers };
  if (s.turn === pid) {
    // hand it to whoever sat after them
    const prev = writers.length ? writers[(at - 1 + writers.length) % writers.length] : null;
    next = pass({ ...next, turn: prev }, g.rules, env);
  }
  if (!writers.length) next = { ...next, turn: null, timer: Clock.stopped, sparks: [] };
  return maybeRead(withStory(g, next), env);
}

// ---------- results ----------

export const tallyOf = (g: StoryChain): Record<string, number> => Ballots.tallyRecord(Collect.entries(g.vote).map(([, id]) => String(id)));

/** The funniest stories (all of them on a tie); none without a vote. */
export const funniest = (g: StoryChain): number[] =>
  g.phase === "end" ? Ballots.mostVoted(Ballots.tally(Collect.entries(g.vote).map(([, id]) => id))) : [];
