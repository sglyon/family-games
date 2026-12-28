// Mind Dial: the domain model.
//
// Teams take turns. On a turn, one player (the clue-giver) sees a spectrum card ("Cold" to "Hot")
// and a secret spot on it, and says one clue out loud that belongs at that spot ("a bath").
// Their team turns a shared dial on their phones, everyone dragging the same needle, then locks it
// in. The other teams bet whether the secret spot is to the left or the right of the needle.
// The reveal scores the dialing team by how close the needle landed, and each betting team that
// called the side right gets a point. Every team gives clues `turns` times; most points wins.
//
// Positions run 0 (the left end) to 100 (the right end). A single immutable aggregate: every
// command is a pure function from the old game to a new one, or a Rejected error.
import { Data, Result } from "effect";
import { type Seen, freshFirst, Clock, bool, clip, int, oneOf, options, Scores, shuffle, TeamTurns, type Roster as RoomRoster, type Rng } from "../../kit";
import { cardsIn, DECK_IDS, type Card, type DeckId } from "./cards";

export const MAX_TEAMS = 4;
export const MAX_CLUE = 40;
/** Secret spots stay this far from the ends, so the scoring rings mostly fit on the dial. */
export const EDGE = 8;
/** Scoring rings, by how far the needle is from the secret spot: within `within`, `points`. */
export const RINGS = [
  { ring: "bullseye", within: 4, points: 4 },
  { ring: "close", within: 10, points: 3 },
  { ring: "near", within: 16, points: 2 },
] as const;
export const BET_SECONDS = 30;

export type Phase = "clue" | "dial" | "bet" | "reveal" | "gameOver";
export type Side = "left" | "right";
export type Ring = (typeof RINGS)[number]["ring"] | "miss";

export interface Options {
  readonly turns: number; // clue turns per team
  readonly seconds: number; // dial clock; 0 = none
  readonly bets: boolean;
  readonly deck: DeckId;
  readonly readAloud: boolean;
}

export interface TeamBet {
  readonly team: number;
  readonly left: number;
  readonly right: number;
  /** The team's call (its majority), or null on a tie or no votes. */
  readonly side: Side | null;
  /** The call matched the secret's side: a point. */
  readonly won: boolean;
}

export interface Outcome {
  readonly distance: number;
  readonly ring: Ring;
  readonly points: number;
  /** Where the secret spot is from the needle (null when the needle is right on it). */
  readonly side: Side | null;
  readonly bets: ReadonlyArray<TeamBet>;
}

export interface MindDial {
  readonly version: number;
  readonly phase: Phase;
  readonly opts: Options;
  readonly pile: ReadonlyArray<Card>; // draw pile, top first
  readonly turn: TeamTurns.TeamTurn; // teamTurn = the dialing team, giver = the clue-giver
  readonly turnNo: number; // 1-based count of turns played, for keys and the TV
  readonly card: Card;
  readonly target: number;
  readonly dial: number;
  readonly dialBy: string | null; // who moved the needle last
  readonly clue: string | null; // typed clue, when the giver wrote one
  readonly dialers: ReadonlyArray<string>; // who may turn the dial this turn
  readonly timer: Clock.Timer;
  readonly bets: Readonly<Record<string, Side>>;
  readonly outcome: Outcome | null;
  readonly scores: ReadonlyArray<number>;
  readonly turnsTaken: ReadonlyArray<number>;
}

// ---------- ports ----------

export type Roster = Pick<RoomRoster, "activeTeams" | "members" | "connected" | "ids" | "teamOf">;
export interface Env { readonly now: number; readonly roster: Roster; readonly random: Rng }
export interface Actor { readonly pid: string | null; readonly controller: boolean }

// ---------- commands ----------

export type Command =
  | { readonly _tag: "Said"; readonly text: string }
  | { readonly _tag: "Swap" }
  | { readonly _tag: "Turn"; readonly pos: number }
  | { readonly _tag: "Lock" }
  | { readonly _tag: "Bet"; readonly side: Side }
  | { readonly _tag: "Reveal" }
  | { readonly _tag: "Pause" }
  | { readonly _tag: "Next" }
  | { readonly _tag: "Skip" }
  | { readonly _tag: "PlayAgain" };

export class Rejected extends Data.TaggedError("Rejected")<{ readonly message: string }> {}

type Decision = Result.Result<MindDial, Rejected>;
const reject = (message: string): Decision => Result.fail(new Rejected({ message }));
const evolve = (g: MindDial, patch: Partial<MindDial>): MindDial => ({ ...g, ...patch, version: g.version + 1 });
const accept = (g: MindDial, patch: Partial<MindDial>): Decision => Result.succeed(evolve(g, patch));
const unchanged = (g: MindDial): Decision => Result.succeed(g);

// ---------- options ----------

const spec = options({
  turns: int(1, 4, 2),
  seconds: oneOf([0, 60, 90, 120], 90),
  bets: bool(true),
  deck: oneOf(DECK_IDS, "kids"),
  readAloud: bool(true),
});
export const defaultOptions = spec.defaults;
export const clampOptions = (raw: Record<string, unknown>): Options => spec.parse(raw);

// ---------- pure rules ----------

const setAt = <T>(xs: ReadonlyArray<T>, i: number, v: T): T[] => xs.map((x, k) => (k === i ? v : x));
const zeros = () => Array.from({ length: MAX_TEAMS }, () => 0);
export const clampPos = (n: number): number => Math.min(100, Math.max(0, Math.round(Number.isFinite(n) ? n : 50)));

/** The ring and points for a needle `distance` away from the secret spot. */
export const score = (distance: number): { ring: Ring; points: number } => {
  const r = RINGS.find((x) => distance <= x.within);
  return r ? { ring: r.ring, points: r.points } : { ring: "miss", points: 0 };
};

/** Who turns the dial: the giver's teammates, or (a team of one) everyone else in the room. */
export const dialersFor = (roster: Roster, team: number, giver: string | null): string[] => {
  const mates = roster.members(team).filter((p) => p !== giver);
  return mates.length ? mates : roster.ids().filter((p) => p !== giver);
};

/** Is the dial in the giver's team's hands (so the other teams can bet against it)? */
const teamDials = (g: Pick<MindDial, "dialers" | "turn">, roster: Roster) => g.dialers.every((p) => roster.teamOf(p) === g.turn.teamTurn);

/** The teams that bet this turn: every other active team, when bets are on and the dial is the team's own. */
export const bettingTeams = (g: Pick<MindDial, "dialers" | "turn" | "opts">, roster: Roster): number[] =>
  g.opts.bets && teamDials(g, roster) ? roster.activeTeams().filter((t) => t !== g.turn.teamTurn) : [];

/** Players who may bet: members of the betting teams. */
export const bettors = (g: Pick<MindDial, "dialers" | "turn" | "opts">, roster: Roster): string[] =>
  bettingTeams(g, roster).flatMap((t) => [...roster.members(t)]);

/** Where the secret is from the needle. */
export const sideOf = (target: number, dial: number): Side | null => (target < dial ? "left" : target > dial ? "right" : null);

const tallyBets = (g: MindDial, roster: Roster, side: Side | null): TeamBet[] =>
  bettingTeams(g, roster).map((team) => {
    const votes = roster.members(team).map((p) => g.bets[p]).filter((v): v is Side => v !== undefined);
    const left = votes.filter((v) => v === "left").length;
    const right = votes.length - left;
    const call: Side | null = left > right ? "left" : right > left ? "right" : null;
    return { team, left, right, side: call, won: call !== null && call === side };
  });

const randomTarget = (rng: Rng) => EDGE + Math.floor(rng() * (101 - 2 * EDGE));

/** Draw the next card, reshuffling the deck (minus the card in hand) when the pile is empty. */
const draw = (pile: ReadonlyArray<Card>, deck: DeckId, rng: Rng, keep?: Card): { card: Card; pile: Card[] } => {
  const p = pile.length ? [...pile] : shuffle(cardsIn(deck).filter((c) => c.id !== keep?.id), rng);
  return { card: p[0], pile: p.slice(1) };
};

/** A new turn: the clue-giver has a fresh card and secret spot, the needle back in the middle. */
const freshTurn = (g: Pick<MindDial, "pile" | "opts" | "turnNo" | "card">, env: Env, turn: TeamTurns.TeamTurn): Partial<MindDial> => ({
  phase: "clue", turn, turnNo: g.turnNo + 1, ...draw(g.pile, g.opts.deck, env.random, g.card),
  target: randomTarget(env.random), dial: 50, dialBy: null, clue: null, dialers: dialersFor(env.roster, turn.teamTurn, turn.giver),
  timer: Clock.stopped, bets: {}, outcome: null,
});

const reveal = (g: MindDial, env: Env): Partial<MindDial> => {
  const distance = Math.abs(g.dial - g.target);
  const { ring, points } = score(distance);
  const side = sideOf(g.target, g.dial);
  const bets = tallyBets(g, env.roster, side);
  let scores = setAt(g.scores, g.turn.teamTurn, (g.scores[g.turn.teamTurn] ?? 0) + points);
  for (const b of bets) if (b.won) scores = setAt(scores, b.team, (scores[b.team] ?? 0) + 1);
  return {
    phase: "reveal", timer: Clock.stopped, outcome: { distance, ring, points, side, bets }, scores,
    turnsTaken: setAt(g.turnsTaken, g.turn.teamTurn, (g.turnsTaken[g.turn.teamTurn] ?? 0) + 1),
  };
};

/** The needle is locked: bets open if anyone can bet, else straight to the reveal. */
const lock = (g: MindDial, env: Env): Partial<MindDial> =>
  bettingTeams(g, env.roster).length
    ? { phase: "bet", bets: {}, timer: g.opts.seconds > 0 ? Clock.running(env.now, BET_SECONDS * 1000) : Clock.stopped }
    : reveal(g, env);

/** Everyone who can bet (and whose phone is awake) has. */
const allBet = (g: MindDial, roster: Roster) => {
  const who = bettors(g, roster).filter((p) => roster.connected(p));
  return who.length > 0 && who.every((p) => g.bets[p] !== undefined);
};

export const isFinalTurn = (g: MindDial, roster: Pick<Roster, "activeTeams">): boolean =>
  roster.activeTeams().every((t) => (g.turnsTaken[t] ?? 0) >= g.opts.turns);

// ---------- factory ----------

/** `seen`: cards from earlier games in this room (kit/memory.ts), dealt last. */
export const start = (opts: Options, env: Env, seen: Seen = []): MindDial => {
  const pile = freshFirst(cardsIn(opts.deck), (c) => c.id, seen, env.random);
  const blank: MindDial = {
    version: 0, phase: "clue", opts, pile: pile.slice(1), turn: TeamTurns.noTurnYet, turnNo: 0, card: pile[0], target: 50,
    dial: 50, dialBy: null, clue: null, dialers: [], timer: Clock.stopped, bets: {}, outcome: null, scores: zeros(), turnsTaken: zeros(),
  };
  const turn = TeamTurns.pickGiver(env.roster, { ...TeamTurns.noTurnYet, teamTurn: TeamTurns.randomTeam(env.roster, env.random) }, false);
  return evolve(blank, { ...freshTurn({ ...blank, pile }, env, turn), turnNo: 1 });
};

// ---------- the clock ----------

export const tick = (g: MindDial, env: Env): MindDial => {
  if (!Clock.expired(g.timer, env.now)) return g;
  if (g.phase === "dial") return evolve(g, lock(g, env));
  if (g.phase === "bet") return evolve(g, reveal(g, env));
  return g;
};

export const nextAlarm = (g: MindDial): number | null => (g.phase === "dial" || g.phase === "bet" ? Clock.alarmAt(g.timer) : null);

// ---------- command handling ----------

export const decide = (g: MindDial, cmd: Command, actor: Actor, env: Env): Decision => {
  const isGiver = actor.pid !== null && actor.pid === g.turn.giver;
  const isDialer = actor.pid !== null && g.dialers.includes(actor.pid);
  switch (cmd._tag) {
    case "Said": {
      if (g.phase !== "clue") return reject("Not now");
      if (!isGiver) return reject("Only the clue-giver can do that");
      const clue = clip(cmd.text, MAX_CLUE) || null;
      return accept(g, { phase: "dial", clue, timer: g.opts.seconds > 0 ? Clock.running(env.now, g.opts.seconds * 1000) : Clock.stopped });
    }
    case "Swap": {
      if (g.phase !== "clue") return reject("Not now");
      if (!isGiver && !actor.controller) return reject("Only the clue-giver can do that");
      return accept(g, { ...draw(g.pile, g.opts.deck, env.random, g.card), target: randomTarget(env.random) });
    }
    case "Turn": {
      if (g.phase !== "dial") return reject("Not now");
      if (!isDialer) return reject(isGiver ? "Your team turns the dial. Just watch!" : "It's not your team's turn");
      if (Clock.isPaused(g.timer)) return reject("Paused");
      const dial = clampPos(cmd.pos);
      return dial === g.dial && g.dialBy === actor.pid ? unchanged(g) : accept(g, { dial, dialBy: actor.pid });
    }
    case "Lock": {
      if (g.phase !== "dial") return reject("Not now");
      if (!isDialer && !actor.controller) return reject("Only the team turning the dial can lock it");
      return accept(g, lock(g, env));
    }
    case "Bet": {
      if (g.phase !== "bet") return reject("Not now");
      if (actor.pid === null || !bettors(g, env.roster).includes(actor.pid)) return reject("Only the other teams bet");
      const next = { ...g, bets: { ...g.bets, [actor.pid]: cmd.side } };
      return allBet(next, env.roster) ? accept(g, { bets: next.bets, ...reveal(next, env) }) : accept(g, { bets: next.bets });
    }
    case "Reveal": {
      if (g.phase !== "bet") return reject("Not now");
      if (!actor.controller) return reject("Only the host or helper can do that");
      return accept(g, reveal(g, env));
    }
    case "Pause": {
      if (!actor.controller || (g.phase !== "dial" && g.phase !== "bet")) return reject("Not allowed");
      if (g.timer.deadline === null && g.timer.pausedLeft === null) return unchanged(g);
      return accept(g, { timer: Clock.togglePause(g.timer, env.now) });
    }
    case "Next": {
      if (g.phase !== "reveal") return reject("Not now");
      if (!actor.controller && !isGiver) return reject("Not allowed");
      if (isFinalTurn(g, env.roster)) return accept(g, { phase: "gameOver" });
      const teams = env.roster.activeTeams();
      const i = teams.indexOf(g.turn.teamTurn);
      const order = [...teams.slice(i + 1), ...teams.slice(0, i + 1)];
      const up = order.find((t) => (g.turnsTaken[t] ?? 0) < g.opts.turns) ?? TeamTurns.nextTeam(env.roster, g.turn.teamTurn);
      return accept(g, freshTurn(g, env, TeamTurns.pickGiver(env.roster, { ...g.turn, teamTurn: up }, true)));
    }
    case "Skip": {
      if (!actor.controller || g.phase !== "clue") return reject("Not allowed");
      const turn = TeamTurns.pickGiver(env.roster, g.turn, true);
      return accept(g, { turn, dialers: dialersFor(env.roster, turn.teamTurn, turn.giver) });
    }
    case "PlayAgain": {
      if (!actor.controller || g.phase !== "gameOver") return reject("Not allowed");
      const reset: MindDial = { ...g, scores: zeros(), turnsTaken: zeros(), turnNo: g.turnNo };
      return accept(reset, { ...freshTurn(reset, env, TeamTurns.passToNextTeam(env.roster, g.turn)), scores: zeros(), turnsTaken: zeros() });
    }
  }
};

/** A player joined mid-turn: a teammate of the dialing team can help turn the dial. */
export const playerJoined = (g: MindDial, env: Env): MindDial =>
  g.phase === "clue" || g.phase === "dial"
    ? evolve(g, { dialers: dialersFor(env.roster, g.turn.teamTurn, g.turn.giver) })
    : g;

/** A player is leaving. If it's the clue-giver before they've said their clue, someone else on the team gives it. */
export const playerLeft = (g: MindDial, pid: string, env: Env): MindDial => {
  const dialers = g.dialers.filter((p) => p !== pid);
  if (g.turn.giver === pid && g.phase === "clue") {
    const turn = TeamTurns.pickGiver(env.roster, g.turn, false, pid);
    return evolve(g, { turn, dialers: dialersFor(env.roster, turn.teamTurn, turn.giver).filter((p) => p !== pid) });
  }
  return dialers.length === g.dialers.length ? g : evolve(g, { dialers });
};

// ---------- queries ----------

/** Who the game is waiting on right now. */
export const waitingOn = (g: MindDial, roster: Roster): string[] => {
  switch (g.phase) {
    case "clue": return g.turn.giver ? [g.turn.giver] : [];
    case "dial": return [...g.dialers];
    case "bet": return bettors(g, roster).filter((p) => g.bets[p] === undefined);
    default: return [];
  }
};

export const winners = (g: MindDial, teams: ReadonlyArray<number>): number[] => Scores.leaders(teams, (t) => g.scores[t] ?? 0);
