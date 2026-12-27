// Agent Grid: the domain model.
//
// A grid of picture or word cards sits on the TV. Each team has secret cards hidden in it; the
// rest belong to nobody, and one is the Alarm. Each team has a clue giver who sees the secret
// key on their phone. On a team's turn its clue giver gives a one-word clue and a number ("Ocean,
// two!"); the team then opens cards, one at a time, by tapping them on the TV or on their phones
// (first tap points, a second tap opens). Their own card: keep going, up to the number plus one.
// Nobody's card or another team's: the turn is over (and that team got a free card). The Alarm:
// the team skips its next turn, or is out of the round (an option). The first team to find all
// its cards wins the round. One team on its own plays together: find them all without the Alarm.
//
// A single immutable aggregate: every command is a pure function from the old game to a new one,
// or a Rejected error the player sees. The room is reached only through the kit's Roster port.
import { Data, Result } from "effect";
import { type Seen, freshFirst, Clock, bool, int, normalize, oneOf, options, shuffle, type Roster as RoomRoster, type Rng } from "../../kit";
import { DECK_IDS, deckOf, type CardFace, type DeckId } from "./cards";

export const MAX_TEAMS = 4;
export const MAX_CLUE = 24;
export const MAX_COUNT = 9;
export const SIZES = [16, 20, 25] as const;
export type Size = (typeof SIZES)[number];

export type Phase = "clue" | "guess" | "roundOver" | "gameOver";
/** Who a card belongs to: a team index, nobody, or the Alarm. */
export type Owner = number | "none" | "alarm";
export type AlarmRule = "skip" | "out";

export interface Options {
  readonly deck: DeckId;
  readonly size: Size;
  readonly rounds: number;
  readonly seconds: number; // guessing clock per turn; 0: none
  readonly alarm: AlarmRule;
  readonly typed: boolean; // clue givers type the clue word (off: they say it out loud, tap the number)
}

export interface Card {
  readonly id: number;
  readonly word: string;
  readonly emoji: string | null;
  readonly owner: Owner;
  /** The team that opened it, or null while it's face down. */
  readonly openedBy: number | null;
}

export interface Clue {
  readonly team: number;
  readonly giver: string;
  /** Empty when the clue was said out loud. */
  readonly word: string;
  readonly count: number;
  readonly at: number;
}

/** What the last opened card turned out to be, for the TV's big moment. */
export type Hit = "mine" | "theirs" | "none" | "alarm";
export interface Opened { readonly card: number; readonly team: number; readonly hit: Hit; readonly at: number }

export type RoundEnd =
  | { readonly kind: "found"; readonly team: number; readonly by: number } // `team` found its last card (opened by `by`)
  | { readonly kind: "alarm"; readonly team: number; readonly winner: number | null } // `team` set off the Alarm; `winner` is the last team standing (null playing together)
  | { readonly kind: "empty" }; // everyone left

export interface AgentGrid {
  readonly version: number;
  readonly phase: Phase;
  readonly opts: Options;
  readonly round: number; // 1-based
  readonly pile: ReadonlyArray<CardFace>; // faces not dealt yet
  readonly teams: ReadonlyArray<number>; // teams playing this round, in turn order (starter first)
  readonly cards: ReadonlyArray<Card>;
  readonly turnIdx: number; // index into teams
  readonly givers: Readonly<Record<number, string | null>>;
  readonly rotation: Readonly<Record<number, number>>; // per team: index of the last giver among its members
  readonly clue: Clue | null;
  readonly guessesLeft: number;
  readonly openedThisTurn: number;
  readonly pointed: number | null;
  readonly timer: Clock.Timer;
  readonly skipping: ReadonlyArray<number>; // teams that miss their next turn (Alarm, skip rule)
  readonly out: ReadonlyArray<number>; // teams out of this round (Alarm, out rule)
  readonly last: Opened | null;
  readonly clues: number; // clues given this round
  readonly end: RoundEnd | null;
  readonly wins: ReadonlyArray<number>; // rounds won, per team
  readonly starter: number; // team that started this round
}

// ---------- ports ----------

export type Roster = Pick<RoomRoster, "activeTeams" | "members" | "connected" | "deviceOf" | "ids">;
export interface Env { readonly now: number; readonly roster: Roster; readonly random: Rng }
export interface Actor { readonly pid: string | null; readonly controller: boolean; readonly team: number | null }

// ---------- commands ----------

export type Command =
  | { readonly _tag: "Clue"; readonly word: string; readonly count: number }
  | { readonly _tag: "Tap"; readonly card: number }
  | { readonly _tag: "Stop" }
  | { readonly _tag: "Pause" }
  | { readonly _tag: "SkipGiver" }
  | { readonly _tag: "Next" }
  | { readonly _tag: "PlayAgain" };

export class Rejected extends Data.TaggedError("Rejected")<{ readonly message: string }> {}

type Decision = Result.Result<AgentGrid, Rejected>;
const reject = (message: string): Decision => Result.fail(new Rejected({ message }));
const evolve = (g: AgentGrid, patch: Partial<AgentGrid>): AgentGrid => ({ ...g, ...patch, version: g.version + 1 });
const accept = (g: AgentGrid, patch: Partial<AgentGrid>): Decision => Result.succeed(evolve(g, patch));
const unchanged = (g: AgentGrid): Decision => Result.succeed(g);

// ---------- options ----------

const spec = options({
  deck: oneOf(DECK_IDS, "pictures"),
  size: oneOf(SIZES, 20),
  rounds: int(1, 5, 1),
  seconds: oneOf([0, 60, 90, 120], 0),
  alarm: oneOf(["skip", "out"] as const, "skip"),
  typed: bool(true),
});
export const defaultOptions = spec.defaults;
export const clampOptions = (raw: Record<string, unknown>): Options => spec.parse(raw);

/** Columns on the board for a grid size: 4×4, 5×4, 5×5. */
export const colsOf = (size: number): number => (size === 16 ? 4 : 5);

// ---------- dealing ----------

/** How many cards each team gets: the starter one more. One team alone gets about 40%. */
export const cardsPerTeam = (size: number, teams: number): number[] => {
  if (teams <= 1) return [Math.floor(size * 0.4)];
  const base = Math.floor((size * 0.65) / teams);
  return Array.from({ length: teams }, (_, i) => base + (i === 0 ? 1 : 0));
};

/** Draw `n` faces off the pile, reshuffling the whole deck (minus what's drawn) when it runs low. */
const draw = (pile: ReadonlyArray<CardFace>, deck: DeckId, n: number, rng: Rng): { faces: CardFace[]; pile: CardFace[] } => {
  let p = [...pile];
  if (p.length < n) {
    const have = new Set(p.map((f) => f.word));
    p = [...p, ...shuffle(deckOf(deck).filter((f) => !have.has(f.word)), rng)];
  }
  return { faces: p.slice(0, n), pile: p.slice(n) };
};

/** A fresh grid for `teams` (starter first): their cards, nobody's cards and one Alarm, shuffled. */
export const deal = (faces: ReadonlyArray<CardFace>, teams: ReadonlyArray<number>, rng: Rng): Card[] => {
  const counts = cardsPerTeam(faces.length, teams.length);
  const owners: Owner[] = [...teams.flatMap((t, i) => Array.from({ length: counts[i] }, () => t as Owner)), "alarm"];
  while (owners.length < faces.length) owners.push("none");
  const shuffled = shuffle(owners, rng);
  return faces.map((f, id) => ({ id, word: f.word, emoji: f.emoji, owner: shuffled[id], openedBy: null }));
};

// ---------- clue givers ----------

/** Does this player's phone carry nobody else (so the secret key stays on one person's screen)? */
const soloPhone = (roster: Roster, pid: string) =>
  roster.deviceOf(pid) === pid && !roster.ids().some((o) => o !== pid && roster.deviceOf(o) === pid);

/**
 * The team's next clue giver after rotation index `from`: someone awake on their own phone if
 * possible (guests share a screen, and the clue giver's screen shows the whole key), then anyone
 * awake with a phone, then anyone. Returns the giver and their index for the rotation.
 */
export const nextGiver = (roster: Roster, team: number, from: number, exclude?: string): { pid: string | null; idx: number } => {
  const members = roster.members(team).filter((p) => p !== exclude);
  if (!members.length) return { pid: null, idx: from };
  const order = members.map((_, k) => (from + 1 + k) % members.length);
  const tests = [
    (p: string) => roster.connected(p) && soloPhone(roster, p),
    (p: string) => roster.connected(p) && roster.deviceOf(p) === p,
    (p: string) => roster.connected(p),
    () => true,
  ];
  for (const ok of tests) {
    const i = order.find((k) => ok(members[k]));
    if (i !== undefined) return { pid: members[i], idx: i };
  }
  return { pid: members[order[0]], idx: order[0] };
};

const pickGivers = (roster: Roster, teams: ReadonlyArray<number>, rotation: Readonly<Record<number, number>>) => {
  const givers: Record<number, string | null> = {};
  const rot: Record<number, number> = { ...rotation };
  for (const t of teams) {
    const { pid, idx } = nextGiver(roster, t, rotation[t] ?? -1);
    givers[t] = pid;
    rot[t] = idx;
  }
  return { givers, rotation: rot };
};

// ---------- queries ----------

export const currentTeam = (g: AgentGrid): number | null => (g.phase === "clue" || g.phase === "guess" ? (g.teams[g.turnIdx] ?? null) : null);
export const giverOf = (g: AgentGrid, team: number | null): string | null => (team === null ? null : (g.givers[team] ?? null));
export const isGiver = (g: AgentGrid, pid: string | null): boolean => pid !== null && g.teams.some((t) => g.givers[t] === pid);
export const coOp = (g: Pick<AgentGrid, "teams">): boolean => g.teams.length === 1;

/** Cards a team still has to find. */
export const leftFor = (cards: ReadonlyArray<Card>, team: number): number => cards.filter((c) => c.owner === team && c.openedBy === null).length;

/** Every board word, normalized, and its singular, for the "that word is on the board" check. */
const boardWords = (cards: ReadonlyArray<Card>): string[] => cards.filter((c) => c.openedBy === null).map((c) => normalize(c.word));

/** Why a clue word isn't allowed, or null. One word; not a word on the board (or inside one). */
export const clueProblem = (word: string, cards: ReadonlyArray<Card>): string | null => {
  const w = normalize(word);
  if (!w) return null; // said out loud
  if (w.includes(" ")) return "Just one word!";
  const stem = (x: string) => x.replace(/(es|s)$/, "");
  for (const b of boardWords(cards)) {
    const parts = b.split(" ");
    if (b === w || stem(b) === stem(w) || parts.some((p) => p === w || stem(p) === stem(w))) return "That word is on the board! Try another.";
    if (w.length >= 4 && parts.some((p) => p.length >= 4 && (w.includes(p) || p.includes(w)))) return "That's too close to a word on the board!";
  }
  return null;
};

/** Teams still in this round that have players. */
const inPlay = (g: AgentGrid, roster: Roster): number[] =>
  g.teams.filter((t) => !g.out.includes(t) && roster.members(t).length > 0);

export const isFinalRound = (g: AgentGrid): boolean => g.round >= g.opts.rounds;

export const winners = (g: AgentGrid): number[] => {
  if (!g.teams.length) return [];
  const best = Math.max(...g.teams.map((t) => g.wins[t] ?? 0));
  return best > 0 ? g.teams.filter((t) => (g.wins[t] ?? 0) === best) : [];
};

// ---------- round flow ----------

const zeros = () => Array.from({ length: MAX_TEAMS }, () => 0);
const setAt = <T>(xs: ReadonlyArray<T>, i: number, v: T): T[] => xs.map((x, k) => (k === i ? v : x));

/** A new round's grid and givers. `starter` goes first (and gets the extra card). */
const newRound = (g: AgentGrid, env: Env, starter: number, round: number): Partial<AgentGrid> => {
  const active = env.roster.activeTeams().filter((t) => t < MAX_TEAMS);
  const first = active.includes(starter) ? starter : (active[0] ?? 0);
  const at = active.indexOf(first);
  const teams = at < 0 ? [first] : [...active.slice(at), ...active.slice(0, at)];
  const { faces, pile } = draw(g.pile, g.opts.deck, g.opts.size, env.random);
  return {
    phase: "clue", round, pile, teams, cards: deal(faces, teams, env.random), turnIdx: 0,
    ...pickGivers(env.roster, teams, g.rotation),
    clue: null, guessesLeft: 0, openedThisTurn: 0, pointed: null, timer: Clock.stopped,
    skipping: [], out: [], last: null, clues: 0, end: null, starter: first,
  };
};

const endRound = (g: AgentGrid, end: RoundEnd): Partial<AgentGrid> => {
  const winner = end.kind === "found" ? end.team : end.kind === "alarm" ? end.winner : null;
  return {
    phase: "roundOver", end, clue: null, pointed: null, timer: Clock.stopped, guessesLeft: 0,
    wins: winner === null ? g.wins : setAt(g.wins, winner, (g.wins[winner] ?? 0) + 1),
  };
};

/** Hand the turn to the next team still in, using up a skip if they have one. */
const passTurn = (g: AgentGrid, env: Env): Partial<AgentGrid> => {
  const live = inPlay(g, env.roster);
  if (!live.length) return endRound(g, { kind: "empty" });
  let skipping = [...g.skipping];
  let idx = g.turnIdx;
  for (let k = 0; k < g.teams.length * 2; k++) {
    idx = (idx + 1) % g.teams.length;
    const t = g.teams[idx];
    if (!live.includes(t)) continue;
    if (skipping.includes(t) && live.length > 1) {
      skipping = skipping.filter((x) => x !== t);
      continue;
    }
    skipping = skipping.filter((x) => x !== t);
    break;
  }
  return { phase: "clue", turnIdx: idx, skipping, clue: null, guessesLeft: 0, openedThisTurn: 0, pointed: null, timer: Clock.stopped };
};

/** Open a card for the guessing team and work out what happens next. */
const open = (g: AgentGrid, card: Card, team: number, env: Env): Partial<AgentGrid> => {
  const cards = g.cards.map((c) => (c.id === card.id ? { ...c, openedBy: team } : c));
  const hit: Hit = card.owner === team ? "mine" : card.owner === "alarm" ? "alarm" : card.owner === "none" ? "none" : "theirs";
  const after: AgentGrid = { ...g, cards, last: { card: card.id, team, hit, at: env.now }, pointed: null, openedThisTurn: g.openedThisTurn + 1 };
  const base = { cards, last: after.last, pointed: null, openedThisTurn: after.openedThisTurn };

  // a team found its last card: whoever opened it, that team wins the round
  if (typeof card.owner === "number" && leftFor(cards, card.owner) === 0) return { ...base, ...endRound(after, { kind: "found", team: card.owner, by: team }) };

  if (hit === "alarm") {
    if (coOp(g)) return { ...base, ...endRound(after, { kind: "alarm", team, winner: null }) };
    if (g.opts.alarm === "out") {
      const out = [...g.out, team];
      const left = inPlay({ ...after, out }, env.roster);
      if (left.length === 1) return { ...base, out, ...endRound({ ...after, out }, { kind: "alarm", team, winner: left[0] }) };
      return { ...base, out, ...passTurn({ ...after, out }, env) };
    }
    const skipping = g.skipping.includes(team) ? g.skipping : [...g.skipping, team];
    return { ...base, ...passTurn({ ...after, skipping }, env) };
  }
  if (hit !== "mine") return { ...base, ...passTurn(after, env) };
  const guessesLeft = g.guessesLeft - 1;
  if (guessesLeft <= 0) return { ...base, guessesLeft: 0, ...passTurn(after, env) };
  return { ...base, guessesLeft };
};

// ---------- factory ----------

/** `seen`: cards from earlier games in this room (kit/memory.ts), dealt last. */
export const start = (opts: Options, env: Env, seen: Seen = []): AgentGrid => {
  const blank: AgentGrid = {
    version: 0, phase: "clue", opts, round: 1, pile: freshFirst(deckOf(opts.deck), (f) => f.word, seen, env.random), teams: [], cards: [], turnIdx: 0,
    givers: {}, rotation: {}, clue: null, guessesLeft: 0, openedThisTurn: 0, pointed: null, timer: Clock.stopped,
    skipping: [], out: [], last: null, clues: 0, end: null, wins: zeros(), starter: 0,
  };
  const teams = env.roster.activeTeams();
  const starter = teams[Math.floor(env.random() * Math.max(1, teams.length))] ?? 0;
  return evolve(blank, newRound(blank, env, starter, 1));
};

// ---------- the clock ----------

export const tick = (g: AgentGrid, env: Env): AgentGrid =>
  g.phase === "guess" && Clock.expired(g.timer, env.now) ? evolve(g, passTurn(g, env)) : g;

export const nextAlarm = (g: AgentGrid): number | null => (g.phase === "guess" ? Clock.alarmAt(g.timer) : null);

// ---------- command handling ----------

export const decide = (g: AgentGrid, cmd: Command, actor: Actor, env: Env): Decision => {
  const team = currentTeam(g);
  const giver = giverOf(g, team);
  const guesser = actor.pid === null ? actor.controller : actor.team === team && actor.pid !== giver && !isGiver(g, actor.pid);
  switch (cmd._tag) {
    case "Clue": {
      if (g.phase !== "clue" || team === null) return reject("Not now");
      if (actor.pid === null || actor.pid !== giver) return reject("Only the clue giver can do that");
      const word = cmd.word.trim().slice(0, MAX_CLUE);
      if (g.opts.typed && !word) return reject("Type your clue word first");
      const problem = clueProblem(word, g.cards);
      if (problem) return reject(problem);
      const count = Math.round(cmd.count);
      if (!Number.isFinite(count) || count < 1 || count > MAX_COUNT) return reject("Pick a number");
      return accept(g, {
        phase: "guess", clue: { team, giver, word, count, at: env.now }, guessesLeft: count + 1, openedThisTurn: 0, pointed: null,
        clues: g.clues + 1, timer: g.opts.seconds > 0 ? Clock.running(env.now, g.opts.seconds * 1000) : Clock.stopped,
      });
    }
    case "Tap": {
      if (g.phase !== "guess" || team === null) return reject("Not now");
      if (!guesser && !actor.controller) return reject(isGiver(g, actor.pid) ? "Clue givers can't pick! Let your team guess." : "It's not your team's turn");
      if (isGiver(g, actor.pid)) return reject("Clue givers can't pick! Let your team guess.");
      if (Clock.isPaused(g.timer)) return reject("Paused");
      const card = g.cards.find((c) => c.id === cmd.card);
      if (!card || card.openedBy !== null) return unchanged(g); // a stale tap
      if (g.pointed !== card.id) return accept(g, { pointed: card.id });
      return accept(g, open(g, card, team, env));
    }
    case "Stop": {
      if (g.phase !== "guess") return reject("Not now");
      if (!guesser && !actor.controller && !(actor.pid !== null && actor.pid === giver)) return reject("It's not your team's turn");
      return accept(g, passTurn(g, env));
    }
    case "Pause": {
      if (!actor.controller || g.phase !== "guess") return reject("Not allowed");
      if (g.timer.deadline === null && g.timer.pausedLeft === null) return unchanged(g);
      return accept(g, { timer: Clock.togglePause(g.timer, env.now) });
    }
    case "SkipGiver": {
      if (!actor.controller || g.phase !== "clue" || team === null) return reject("Not allowed");
      const { pid, idx } = nextGiver(env.roster, team, g.rotation[team] ?? -1);
      return accept(g, { givers: { ...g.givers, [team]: pid }, rotation: { ...g.rotation, [team]: idx } });
    }
    case "Next": {
      if (g.phase !== "roundOver") return reject("Not now");
      if (!actor.controller && !isGiver(g, actor.pid)) return reject("Not allowed");
      if (isFinalRound(g)) return accept(g, { phase: "gameOver" });
      const teams = env.roster.activeTeams();
      const nextStarter = teams.length ? teams[(teams.indexOf(g.starter) + 1) % teams.length] : g.starter;
      return accept(g, newRound(g, env, nextStarter, g.round + 1));
    }
    case "PlayAgain": {
      if (!actor.controller || g.phase !== "gameOver") return reject("Not allowed");
      const reset: AgentGrid = { ...g, wins: zeros() };
      const teams = env.roster.activeTeams();
      const nextStarter = teams.length ? teams[(teams.indexOf(g.starter) + 1) % teams.length] : g.starter;
      return accept(reset, { wins: zeros(), ...newRound(reset, env, nextStarter, 1) });
    }
  }
};

/** A player is leaving. A clue giver is replaced; a team with nobody left is passed over. */
export const playerLeft = (g: AgentGrid, pid: string, env: Env): AgentGrid => {
  const t = g.teams.find((x) => g.givers[x] === pid);
  let next = g;
  if (t !== undefined) {
    const { pid: p, idx } = nextGiver(env.roster, t, g.rotation[t] ?? -1, pid);
    next = evolve(next, { givers: { ...g.givers, [t]: p }, rotation: { ...g.rotation, [t]: idx } });
  }
  if (next.phase !== "clue" && next.phase !== "guess") return next;
  // the roster still lists the leaver; treat their team as empty if they were its only member
  const roster: Roster = { ...env.roster, members: (team) => env.roster.members(team).filter((p) => p !== pid) };
  const live = inPlay(next, roster);
  if (!live.length) return evolve(next, endRound(next, { kind: "empty" }));
  const cur = currentTeam(next);
  if (cur !== null && !live.includes(cur)) return evolve(next, passTurn(next, { ...env, roster }));
  return next;
};
