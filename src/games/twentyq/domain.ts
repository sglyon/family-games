// Twenty Questions (team mode): the domain model.
//
// One player, the answerer, picks a secret thing on their phone. The other teams take turns
// asking one yes/no question each, out loud; the answerer taps Yes, No or Sort of, or "Got it!"
// when a guess is right. A right guess scores for the team that asked it (a bonus point inside
// the first half of the questions). If the questions (or the clock) run out, the answerer's
// team scores instead. Every team answers `rounds` times; most points wins.
//
// A single immutable aggregate: every command is a pure function from the old game to a new one,
// or a Rejected error the player sees. The room is reached only through the kit's Roster port.
import { Data, Result } from "effect";
import { type Seen, freshFirst, Clock, clip, int, bool, oneOf, options, Scores, shuffle, TeamTurns, type Roster as RoomRoster, type Rng } from "../../kit";
import { DECK_IDS, isCat, thingsIn, type CatId, type DeckId, type Thing } from "./things";

export const MAX_TEAMS = 4;
export const CHOICES = 3;
export const MAX_WORD = 30;

export type Phase = "pick" | "ask" | "reveal" | "gameOver";
export type Answer = "yes" | "no" | "sortof" | "right";

export interface Options {
  readonly questions: number;
  readonly minutes: number; // 0: no clock
  readonly rounds: number;
  readonly deck: DeckId;
  readonly hint: boolean; // everyone sees the category
  readonly ownThings: boolean; // the answerer may write their own secret
  readonly readAloud: boolean;
}

/** One question asked and answered. */
export interface Asked { readonly n: number; readonly team: number; readonly answer: Answer; readonly at: number }

export type Outcome =
  | { readonly kind: "guessed"; readonly team: number; readonly n: number; readonly points: number }
  | { readonly kind: "stumped"; readonly why: "questions" | "time" | "gaveUp"; readonly points: number }
  | { readonly kind: "left" };

export interface TwentyQ {
  readonly version: number;
  readonly phase: Phase;
  readonly opts: Options;
  readonly pile: ReadonlyArray<Thing>; // draw pile, top first
  readonly turn: TeamTurns.TeamTurn; // teamTurn = the answering team, giver = the answerer
  readonly choices: ReadonlyArray<Thing>;
  readonly secret: Thing | null;
  readonly asked: ReadonlyArray<Asked>;
  readonly askIdx: number; // which asking team is up (index into askingTeams)
  readonly timer: Clock.Timer;
  readonly nudgeAt: number | null;
  readonly outcome: Outcome | null;
  readonly scores: ReadonlyArray<number>; // per team
  readonly roundsTaken: ReadonlyArray<number>; // per team: times it has answered
}

// ---------- ports ----------

export type Roster = Pick<RoomRoster, "activeTeams" | "members" | "connected">;
export interface Env { readonly now: number; readonly roster: Roster; readonly random: Rng }
export interface Actor { readonly pid: string | null; readonly controller: boolean }

// ---------- commands ----------

export type Command =
  | { readonly _tag: "Choose"; readonly thingId: string }
  | { readonly _tag: "Write"; readonly word: string; readonly cat: string }
  | { readonly _tag: "Swap" }
  | { readonly _tag: "Answer"; readonly answer: Answer }
  | { readonly _tag: "Nudge" }
  | { readonly _tag: "Undo" }
  | { readonly _tag: "Pause" }
  | { readonly _tag: "GiveUp" }
  | { readonly _tag: "Next" }
  | { readonly _tag: "SkipAnswerer" }
  | { readonly _tag: "PlayAgain" };

export class Rejected extends Data.TaggedError("Rejected")<{ readonly message: string }> {}

type Decision = Result.Result<TwentyQ, Rejected>;
const reject = (message: string): Decision => Result.fail(new Rejected({ message }));
const evolve = (g: TwentyQ, patch: Partial<TwentyQ>): TwentyQ => ({ ...g, ...patch, version: g.version + 1 });
const accept = (g: TwentyQ, patch: Partial<TwentyQ>): Decision => Result.succeed(evolve(g, patch));
const unchanged = (g: TwentyQ): Decision => Result.succeed(g);

// ---------- options ----------

const spec = options({
  questions: oneOf([10, 15, 20], 20),
  minutes: oneOf([0, 3, 5, 8], 0),
  rounds: int(1, 5, 1),
  deck: oneOf(DECK_IDS, "mix"),
  hint: bool(true),
  ownThings: bool(true),
  readAloud: bool(true),
});
export const defaultOptions = spec.defaults;
export const clampOptions = (raw: Record<string, unknown>): Options => spec.parse(raw);

// ---------- pure helpers ----------

const setAt = <T>(xs: ReadonlyArray<T>, i: number, v: T): T[] => xs.map((x, k) => (k === i ? v : x));
const zeros = () => Array.from({ length: MAX_TEAMS }, () => 0);

/** The teams that ask while `answerTeam` answers: everyone else, or (one team only) the answerer's own team. */
export const askingTeams = (roster: Pick<Roster, "activeTeams">, answerTeam: number): number[] => {
  const all = roster.activeTeams();
  const others = all.filter((t) => t !== answerTeam);
  return others.length ? others : all.includes(answerTeam) ? [answerTeam] : [];
};

/** The team asking the next question, or null outside a round. */
export const askingTeam = (g: TwentyQ, roster: Pick<Roster, "activeTeams">): number | null => {
  if (g.phase !== "ask") return null;
  const ts = askingTeams(roster, g.turn.teamTurn);
  return ts.length ? ts[g.askIdx % ts.length] : null;
};

/** Is everyone else on one team with the answerer (so stumping them scores nothing)? */
const coOp = (roster: Pick<Roster, "activeTeams">, answerTeam: number) => !roster.activeTeams().some((t) => t !== answerTeam);

/** Deal `CHOICES` things off the pile, reshuffling the deck (minus `keep`) when it runs low. */
const deal = (g: Pick<TwentyQ, "pile" | "opts">, env: Env, keep: ReadonlyArray<Thing> = []): Pick<TwentyQ, "pile" | "choices"> => {
  let pile = g.pile;
  if (pile.length < CHOICES) {
    const out = new Set(keep.map((t) => t.id));
    pile = [...pile, ...shuffle(thingsIn(g.opts.deck).filter((t) => !out.has(t.id) && !pile.some((p) => p.id === t.id)), env.random)];
  }
  return { choices: pile.slice(0, CHOICES), pile: pile.slice(CHOICES) };
};

/** A new round: the answerer is picking, nothing asked yet. */
const freshRound = (g: TwentyQ, env: Env, turn: TeamTurns.TeamTurn): Partial<TwentyQ> => ({
  phase: "pick", turn, secret: null, asked: [], askIdx: 0, timer: Clock.stopped, nudgeAt: null, outcome: null,
  ...deal({ pile: [...g.pile, ...g.choices], opts: g.opts }, env),
});

const finishRound = (g: TwentyQ, outcome: Outcome): Partial<TwentyQ> => {
  const answerTeam = g.turn.teamTurn;
  const scores =
    outcome.kind === "guessed" ? setAt(g.scores, outcome.team, (g.scores[outcome.team] ?? 0) + outcome.points)
    : outcome.kind === "stumped" ? setAt(g.scores, answerTeam, (g.scores[answerTeam] ?? 0) + outcome.points)
    : g.scores;
  return {
    phase: "reveal", outcome, scores, timer: Clock.stopped, nudgeAt: null,
    roundsTaken: setAt(g.roundsTaken, answerTeam, (g.roundsTaken[answerTeam] ?? 0) + 1),
  };
};

const stumped = (g: TwentyQ, env: Env, why: "questions" | "time" | "gaveUp"): Partial<TwentyQ> =>
  finishRound(g, { kind: "stumped", why, points: coOp(env.roster, g.turn.teamTurn) ? 0 : 1 });

/** Points for a right guess on question `n`: one, plus one inside the first half. */
export const guessPoints = (n: number, questions: number): number => (n <= Math.floor(questions / 2) ? 2 : 1);

export const isFinalRound = (g: TwentyQ, roster: Pick<Roster, "activeTeams">): boolean =>
  roster.activeTeams().every((t) => (g.roundsTaken[t] ?? 0) >= g.opts.rounds);

const startAsking = (g: TwentyQ, secret: Thing, now: number): Partial<TwentyQ> => ({
  phase: "ask", secret, choices: [], asked: [], askIdx: 0, nudgeAt: null,
  pile: [...g.pile, ...g.choices.filter((c) => c.id !== secret.id)],
  timer: g.opts.minutes > 0 ? Clock.running(now, g.opts.minutes * 60_000) : Clock.stopped,
});

// ---------- factory ----------

/** `seen`: cards from earlier games in this room (kit/memory.ts), dealt last. */
export const start = (opts: Options, env: Env, seen: Seen = []): TwentyQ => {
  const blank: TwentyQ = {
    version: 0, phase: "pick", opts, pile: freshFirst(thingsIn(opts.deck), (t) => t.id, seen, env.random), turn: TeamTurns.noTurnYet,
    choices: [], secret: null, asked: [], askIdx: 0, timer: Clock.stopped, nudgeAt: null, outcome: null,
    scores: zeros(), roundsTaken: zeros(),
  };
  const turn = TeamTurns.pickGiver(env.roster, { ...TeamTurns.noTurnYet, teamTurn: TeamTurns.randomTeam(env.roster, env.random) }, false);
  return evolve(blank, freshRound(blank, env, turn));
};

// ---------- the clock ----------

export const tick = (g: TwentyQ, env: Env): TwentyQ =>
  g.phase === "ask" && Clock.expired(g.timer, env.now) ? evolve(g, stumped(g, env, "time")) : g;

export const nextAlarm = (g: TwentyQ): number | null => (g.phase === "ask" ? Clock.alarmAt(g.timer) : null);

// ---------- command handling ----------

export const decide = (g: TwentyQ, cmd: Command, actor: Actor, env: Env): Decision => {
  const now = env.now;
  const isAnswerer = actor.pid !== null && actor.pid === g.turn.giver;
  switch (cmd._tag) {
    case "Choose": {
      if (g.phase !== "pick") return reject("Not now");
      if (!isAnswerer) return reject("Only the answerer picks");
      const thing = g.choices.find((c) => c.id === cmd.thingId);
      if (!thing) return unchanged(g); // a stale tap after a swap
      return accept(g, startAsking(g, thing, now));
    }
    case "Write": {
      if (g.phase !== "pick") return reject("Not now");
      if (!isAnswerer) return reject("Only the answerer picks");
      if (!g.opts.ownThings) return reject("Pick one of the cards");
      const word = clip(cmd.word, MAX_WORD);
      if (!word) return reject("Write something first");
      if (!isCat(cmd.cat)) return reject("Is it an animal, food, person, thing or place?");
      const thing: Thing = { id: `own-${g.version}`, emoji: "✏️", word, cat: cmd.cat as CatId };
      return accept(g, startAsking(g, thing, now));
    }
    case "Swap": {
      if (g.phase !== "pick") return reject("Not now");
      if (!isAnswerer && !actor.controller) return reject("Only the answerer picks");
      // the old choices go under the pile, so a small deck still cycles through everything
      return accept(g, deal({ pile: [...g.pile, ...g.choices], opts: g.opts }, env, g.choices));
    }
    case "Answer": {
      if (g.phase !== "ask") return reject("Not now");
      if (!isAnswerer) return reject("Only the answerer can answer");
      if (Clock.isPaused(g.timer)) return reject("Paused");
      const team = askingTeam(g, env.roster);
      if (team === null) return reject("Nobody is asking");
      const asked = [...g.asked, { n: g.asked.length + 1, team, answer: cmd.answer, at: now }];
      const next = { ...g, asked };
      if (cmd.answer === "right")
        return accept(g, { asked, ...finishRound(next, { kind: "guessed", team, n: asked.length, points: guessPoints(asked.length, g.opts.questions) }) });
      if (asked.length >= g.opts.questions) return accept(g, { asked, ...stumped(next, env, "questions") });
      return accept(g, { asked, askIdx: g.askIdx + 1, nudgeAt: null });
    }
    case "Nudge": {
      if (g.phase !== "ask") return reject("Not now");
      if (!isAnswerer && !actor.controller) return reject("Only the answerer can do that");
      return accept(g, { nudgeAt: now });
    }
    case "Undo": {
      if (g.phase !== "ask") return reject("Not now");
      if (!isAnswerer && !actor.controller) return reject("Only the answerer can do that");
      if (!g.asked.length) return unchanged(g);
      return accept(g, { asked: g.asked.slice(0, -1), askIdx: Math.max(0, g.askIdx - 1), nudgeAt: null });
    }
    case "Pause": {
      if (!actor.controller || g.phase !== "ask") return reject("Not allowed");
      if (g.timer.deadline === null && g.timer.pausedLeft === null) return unchanged(g); // no clock
      return accept(g, { timer: Clock.togglePause(g.timer, now) });
    }
    case "GiveUp": {
      if (g.phase !== "ask") return reject("Not now");
      if (!actor.controller) return reject("Only the host or helper can do that");
      return accept(g, stumped(g, env, "gaveUp"));
    }
    case "Next": {
      if (g.phase !== "reveal") return reject("Not now");
      if (!actor.controller && !isAnswerer) return reject("Not allowed");
      if (isFinalRound(g, env.roster)) return accept(g, { phase: "gameOver" });
      // the next team that still has rounds to answer
      const teams = env.roster.activeTeams();
      const i = teams.indexOf(g.turn.teamTurn);
      const order = [...teams.slice(i + 1), ...teams.slice(0, i + 1)];
      const behind = order.find((t) => (g.roundsTaken[t] ?? 0) < g.opts.rounds) ?? TeamTurns.nextTeam(env.roster, g.turn.teamTurn);
      return accept(g, freshRound(g, env, TeamTurns.pickGiver(env.roster, { ...g.turn, teamTurn: behind }, true)));
    }
    case "SkipAnswerer": {
      if (!actor.controller || g.phase !== "pick") return reject("Not allowed");
      return accept(g, { turn: TeamTurns.pickGiver(env.roster, g.turn, true) });
    }
    case "PlayAgain": {
      if (!actor.controller || g.phase !== "gameOver") return reject("Not allowed");
      const reset: TwentyQ = { ...g, scores: zeros(), roundsTaken: zeros() };
      return accept(reset, { ...freshRound(reset, env, TeamTurns.passToNextTeam(env.roster, g.turn)), scores: zeros(), roundsTaken: zeros() });
    }
  }
};

/** A player is leaving the room. If it's the answerer, the round ends (nobody scores) or a new answerer picks. */
export const playerLeft = (g: TwentyQ, pid: string, env: Env): TwentyQ => {
  if (g.turn.giver !== pid) return g;
  if (g.phase === "ask") return evolve(g, { ...finishRound(g, { kind: "left" }), turn: TeamTurns.pickGiver(env.roster, g.turn, false, pid) });
  return evolve(g, { turn: TeamTurns.pickGiver(env.roster, g.turn, false, pid) });
};

// ---------- queries ----------

export const winners = (g: TwentyQ, teams: ReadonlyArray<number>): number[] => Scores.leaders(teams, (t) => g.scores[t] ?? 0);
