// Thinking Cap: the domain model.
//
// One guesser holds their phone on their forehead so everyone else can see the card.
// Their team gives clues. Tilt the phone down when you get it, up to pass. Most cards
// in the time wins the turn; after every team has had its turns, most cards wins.
//
// The game is a single aggregate (one per room, saved with the room in one write).
// Every command is a pure function from the old game to a new one, or a Rejected
// error the player sees. Nothing here knows about sockets, storage, or the room's
// mutable state: the room is reached only through the Roster port below.
import { Data, Result } from "effect";
import { type Seen, freshFirst, Clock, int, Scores, oneOf, options, shuffle, TeamTurns, type Roster as RoomRoster, type Rng } from "../../kit";
import { DECK_IDS, deckById, type Card, type DeckId } from "./deck";

export const COUNTDOWN_MS = 3000; // "put it on your forehead" before the clock starts
export const MAX_TEAMS = 4;

export type Phase = "ready" | "turn" | "turnEnd" | "gameOver";
export type Verdict = "got" | "pass";

export interface Options { readonly turnSeconds: number; readonly turnsPerTeam: number; readonly deck: DeckId }

/** One card the guesser finished this turn. */
export interface Mark { readonly card: Card; readonly verdict: Verdict; readonly at: number }

export interface ThinkingCap {
  readonly version: number;
  readonly phase: Phase;
  readonly opts: Options;
  readonly pile: ReadonlyArray<Card>; // draw pile, top first
  readonly scores: ReadonlyArray<number>; // per team
  readonly turnsTaken: ReadonlyArray<number>; // per team
  readonly teamTurn: number;
  readonly rotation: Readonly<Record<number, number>>; // per team: index of the current guesser among its members
  readonly guesser: string | null;
  readonly card: Card | null;
  readonly startsAt: number | null; // end of the countdown
  readonly deadline: number | null;
  readonly pausedLeft: number | null;
  readonly marks: ReadonlyArray<Mark>; // this turn, oldest first
  readonly lastEnd: "time" | "host" | null;
}

// ---------- ports ----------

/** What the game needs to know about the people in the room (the kit's Roster port). */
export type Roster = Pick<RoomRoster, "activeTeams" | "members" | "teamOf" | "connected">;

export interface Env { readonly now: number; readonly roster: Roster; readonly random: Rng }

/** Who is asking: a player (or the TV, pid null), and whether they run the game. */
export interface Actor { readonly pid: string | null; readonly controller: boolean }

// ---------- commands ----------

export type Command =
  | { readonly _tag: "StartTurn" }
  | { readonly _tag: "Mark"; readonly cardId: string; readonly verdict: Verdict }
  | { readonly _tag: "Undo" }
  | { readonly _tag: "Pause" }
  | { readonly _tag: "EndTurn" }
  | { readonly _tag: "NextTurn" }
  | { readonly _tag: "SkipGuesser" }
  | { readonly _tag: "PlayAgain" };

export class Rejected extends Data.TaggedError("Rejected")<{ readonly message: string }> {}

type Decision = Result.Result<ThinkingCap, Rejected>;
const reject = (message: string): Decision => Result.fail(new Rejected({ message }));
const accept = (g: ThinkingCap, patch: Partial<ThinkingCap>): Decision => Result.succeed(evolve(g, patch));
const unchanged = (g: ThinkingCap): Decision => Result.succeed(g);

const evolve = (g: ThinkingCap, patch: Partial<ThinkingCap>): ThinkingCap => ({ ...g, ...patch, version: g.version + 1 });

// ---------- options ----------

const spec = options({ turnSeconds: int(15, 180, 60), turnsPerTeam: int(1, 10, 3), deck: oneOf(DECK_IDS, "mix") });
export const defaultOptions = spec.defaults;
export const clampOptions = (raw: Record<string, unknown>): Options => spec.parse(raw);

// ---------- pure helpers ----------

const setAt = <T>(xs: ReadonlyArray<T>, i: number, v: T): T[] => xs.map((x, k) => (k === i ? v : x));

/** Choose who guesses for the team whose turn it is, preferring a phone that is awake. */
const withGuesser = (g: ThinkingCap, env: Env, advance: boolean, exclude?: string): Pick<ThinkingCap, "teamTurn" | "rotation" | "guesser"> => {
  const t = TeamTurns.pickGiver(env.roster, { teamTurn: g.teamTurn, rotation: g.rotation, giver: g.guesser }, advance, exclude);
  return { teamTurn: t.teamTurn, rotation: t.rotation, guesser: t.giver };
};

/** Draw the top card, reshuffling the whole deck (minus cards on the table) when the pile runs out. */
const draw = (g: ThinkingCap, env: Env, onTable: ReadonlyArray<Card>): Pick<ThinkingCap, "card" | "pile"> => {
  let pile = g.pile;
  if (pile.length === 0) {
    const used = new Set(onTable.map((c) => c.id));
    pile = shuffle(deckById(g.opts.deck).cards.filter((c) => !used.has(c.id)), env.random);
  }
  return { card: pile[0] ?? null, pile: pile.slice(1) };
};

const teamOfActor = (env: Env, pid: string | null) => (pid === null ? null : env.roster.teamOf(pid));

/** The guesser, their teammates (the clue givers), and whoever runs the game can judge a card. */
const canJudge = (g: ThinkingCap, env: Env, a: Actor) =>
  a.controller || (a.pid !== null && (a.pid === g.guesser || teamOfActor(env, a.pid) === g.teamTurn));

export const isFinalTurn = (g: ThinkingCap, env: Env): boolean =>
  env.roster.activeTeams().every((t) => (g.turnsTaken[t] ?? 0) >= g.opts.turnsPerTeam);

const finishTurn = (g: ThinkingCap, why: "time" | "host"): Partial<ThinkingCap> => ({
  phase: "turnEnd",
  pile: g.card ? [...g.pile, g.card] : g.pile, // the unfinished card goes back under the pile
  card: null,
  startsAt: null,
  deadline: null,
  pausedLeft: null,
  lastEnd: why,
  turnsTaken: setAt(g.turnsTaken, g.teamTurn, (g.turnsTaken[g.teamTurn] ?? 0) + 1),
});

// ---------- factory ----------

/** `seen`: cards from earlier games in this room (kit/memory.ts), dealt last. */
export const start = (opts: Options, env: Env, seen: Seen = []): ThinkingCap => {
  const teams = env.roster.activeTeams();
  const zero = Array.from({ length: MAX_TEAMS }, () => 0);
  const blank: ThinkingCap = {
    version: 0, phase: "ready", opts,
    pile: freshFirst(deckById(opts.deck).cards, (c) => c.id, seen, env.random),
    scores: zero, turnsTaken: zero, rotation: {},
    teamTurn: teams[Math.floor(env.random() * teams.length)] ?? 0,
    guesser: null, card: null, startsAt: null, deadline: null, pausedLeft: null, marks: [], lastEnd: null,
  };
  return { ...blank, ...withGuesser(blank, env, false) };
};

// ---------- the clock ----------

/** Apply an expired timer. Called before every command and on every alarm. */
export const tick = (g: ThinkingCap, now: number): ThinkingCap =>
  g.phase === "turn" && Clock.expired(g, now) ? evolve(g, finishTurn(g, "time")) : g;

/** When the room must wake the game up next. */
export const nextAlarm = (g: ThinkingCap): number | null => (g.phase === "turn" ? Clock.alarmAt(g) : null);

// ---------- command handling ----------

export const decide = (g: ThinkingCap, cmd: Command, actor: Actor, env: Env): Decision => {
  const now = env.now;
  const isGuesser = actor.pid !== null && actor.pid === g.guesser;
  switch (cmd._tag) {
    case "StartTurn": {
      if (g.phase !== "ready") return reject("Not ready yet");
      if (!isGuesser && !actor.controller) return reject("It's not your turn");
      if (g.guesser === null) return reject("Nobody on that team");
      const startsAt = now + COUNTDOWN_MS;
      return accept(g, {
        phase: "turn", ...draw(g, env, []), marks: [], startsAt,
        deadline: startsAt + g.opts.turnSeconds * 1000, pausedLeft: null, lastEnd: null,
      });
    }
    case "Mark": {
      if (g.phase !== "turn") return reject("Not now");
      if (!canJudge(g, env, actor)) return reject("Only the guessing team can do that");
      if (g.pausedLeft !== null) return reject("Paused");
      if (g.card === null || g.card.id !== cmd.cardId) return unchanged(g); // a late tilt or a double tap
      if (g.startsAt !== null && now < g.startsAt) return unchanged(g); // still counting down
      const mark: Mark = { card: g.card, verdict: cmd.verdict, at: now };
      const marks = [...g.marks, mark];
      const scores = cmd.verdict === "got" ? setAt(g.scores, g.teamTurn, (g.scores[g.teamTurn] ?? 0) + 1) : g.scores;
      return accept(g, { marks, scores, ...draw(g, env, marks.map((m) => m.card)) });
    }
    case "Undo": {
      if (g.phase !== "turn") return reject("Not now");
      if (!canJudge(g, env, actor)) return reject("Only the guessing team can do that");
      const last = g.marks[g.marks.length - 1];
      if (!last) return unchanged(g);
      return accept(g, {
        marks: g.marks.slice(0, -1),
        scores: last.verdict === "got" ? setAt(g.scores, g.teamTurn, g.scores[g.teamTurn] - 1) : g.scores,
        card: last.card,
        pile: g.card ? [g.card, ...g.pile] : g.pile,
      });
    }
    case "Pause": {
      if (!actor.controller || g.phase !== "turn") return reject("Not allowed");
      if (!Clock.isPaused(g)) {
        if (g.deadline === null) return unchanged(g);
        if (g.startsAt !== null && now < g.startsAt) return reject("Wait for the countdown");
        return accept(g, Clock.pause(g, now));
      }
      return accept(g, Clock.resume(g, now));
    }
    case "EndTurn": {
      if (!actor.controller || g.phase !== "turn") return reject("Not allowed");
      return accept(g, finishTurn(g, "host"));
    }
    case "NextTurn": {
      if (g.phase !== "turnEnd") return reject("Not now");
      if (!actor.controller && !canJudge(g, env, actor)) return reject("Not allowed");
      if (isFinalTurn(g, env)) return accept(g, { phase: "gameOver" });
      const teams = env.roster.activeTeams();
      const i = teams.indexOf(g.teamTurn);
      const nextTeam = teams[(i + 1) % teams.length] ?? g.teamTurn;
      // a team that has played all its turns sits out while the others catch up
      const order = [...teams.slice(i + 1), ...teams.slice(0, i + 1)];
      const behind = order.find((t) => (g.turnsTaken[t] ?? 0) < g.opts.turnsPerTeam) ?? nextTeam;
      const moved = { ...g, teamTurn: behind };
      return accept(g, { phase: "ready", marks: [], lastEnd: null, ...withGuesser(moved, env, true) });
    }
    case "SkipGuesser": {
      if (!actor.controller || g.phase !== "ready") return reject("Not allowed");
      return accept(g, withGuesser(g, env, true));
    }
    case "PlayAgain": {
      if (!actor.controller || g.phase !== "gameOver") return reject("Not allowed");
      const zero = Array.from({ length: MAX_TEAMS }, () => 0);
      const reset = { ...g, scores: zero, turnsTaken: zero, marks: [], lastEnd: null };
      const teams = env.roster.activeTeams();
      const i = teams.indexOf(g.teamTurn);
      return accept(g, { ...reset, phase: "ready", ...withGuesser({ ...reset, teamTurn: teams[(i + 1) % teams.length] ?? 0 }, env, true) });
    }
  }
};

/** A player is leaving the room (kicked). Keep the game playable. */
export const playerLeft = (g: ThinkingCap, pid: string, env: Env): ThinkingCap => {
  if (g.guesser !== pid) return g;
  if (g.phase === "turn") return evolve(g, { ...finishTurn(g, "host"), ...withGuesser(g, env, false, pid) });
  return evolve(g, withGuesser(g, env, false, pid));
};

// ---------- queries ----------

export const winners = (g: ThinkingCap, teams: ReadonlyArray<number>): number[] => Scores.leaders(teams, (t) => g.scores[t] ?? 0);
