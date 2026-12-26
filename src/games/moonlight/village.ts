// Moonlight Village: the Village aggregate.
//
// One Village per room game. It owns every rule that must hold after each change:
// who holds which card, who is still in, what each player picked tonight, how the votes
// stand, and when a side has won. Commands are side-effect-free: each takes the current
// Village and returns the next one (or a RuleBroken refusal). Randomness comes from
// Effect's Random service so tests can seed it. Time is passed in as `now`.
//
// Who may *ask* for a command (the host screen, the helper phone) is not a game rule;
// the room adapter in ./index.ts checks that before calling in.
import { Effect, Schema } from "effect";
import { Ballots } from "../../kit";
import { type Ballot, type DealOptions, type Role, type Side, deal, foxChoice, tally, winner } from "./rules";

export class RuleBroken extends Schema.TaggedError<RuleBroken>()("RuleBroken", { message: Schema.String }) {}
const refuse = (message: string) => Effect.fail(new RuleBroken({ message }));

export interface VillageOptions extends DealOptions {
  /** Show a player's card to everyone when they go out. */
  readonly reveal: boolean;
  readonly nightSeconds: number;
  readonly daySeconds: number;
  readonly voteSeconds: number;
  /** The TV reads the story aloud. Client-side only, carried here so every screen agrees. */
  readonly narrator: boolean;
}

/** Why a player is out. */
export type OutReason = "caught" | "voted" | "left";

export interface Seat {
  readonly role: Role;
  readonly out: null | { readonly round: number; readonly why: OutReason };
}

export interface Peek {
  readonly round: number;
  readonly target: string;
  readonly fox: boolean;
}

export type Phase =
  | { readonly _tag: "Deal"; readonly ready: ReadonlyArray<string> }
  | {
      readonly _tag: "Night";
      readonly deadline: number;
      /** The night can't end before this, so a fast finish gives nothing away. */
      readonly opensAt: number;
      readonly picks: Readonly<Record<string, string>>;
    }
  | { readonly _tag: "Morning"; readonly caught: string | null; readonly saved: boolean; readonly won: Side | null }
  | { readonly _tag: "Day"; readonly deadline: number }
  | { readonly _tag: "Vote"; readonly deadline: number; readonly ballots: Readonly<Record<string, Ballot>> }
  | {
      readonly _tag: "Verdict";
      readonly chosen: string | null;
      readonly counts: ReadonlyArray<{ readonly target: Ballot; readonly votes: number }>;
      readonly ballots: Readonly<Record<string, Ballot>>;
      readonly won: Side | null;
    }
  | { readonly _tag: "Over"; readonly winner: Side };

export interface Village {
  readonly opts: VillageOptions;
  /** Seating order: everyone dealt in, in join order. */
  readonly order: ReadonlyArray<string>;
  readonly seats: Readonly<Record<string, Seat>>;
  /** Night number, from 1. */
  readonly round: number;
  /** Each owl's private notebook. */
  readonly peeks: Readonly<Record<string, ReadonlyArray<Peek>>>;
  /** The house each guard dog watched last night. A dog that skipped the night has no entry.
   *  Absent in rooms saved before this rule existed. */
  readonly guarded?: Readonly<Record<string, string>>;
  readonly phase: Phase;
}

/** Shortest possible night, in ms. */
export const MIN_NIGHT_MS = 12_000;

// ---------- reading ----------

export const isIn = (v: Village, pid: string) => v.seats[pid] !== undefined && v.seats[pid].out === null;
export const stillIn = (v: Village) => v.order.filter((id) => isIn(v, id));
export const roleOf = (v: Village, pid: string): Role | null => v.seats[pid]?.role ?? null;
/** Who has to tap something now: say they've seen their card, or vote. Never the night, since
 *  only some roles act then and a buzzing phone would give them away. */
export const waitingOn = (v: Village): string[] => {
  const ph = v.phase;
  if (ph._tag === "Deal") return v.order.filter((id) => v.seats[id] && !ph.ready.includes(id));
  if (ph._tag === "Vote") return stillIn(v).filter((id) => ph.ballots[id] === undefined);
  return [];
};
export const foxesIn = (v: Village) => stillIn(v).filter((id) => v.seats[id].role === "fox");

/** The house this dog watched last night, which it can't watch again tonight. */
export const lastGuarded = (v: Village, pid: string): string | null => v.guarded?.[pid] ?? null;

/** Who `pid` may point at tonight, given their card. */
export const nightTargets = (v: Village, pid: string): string[] => {
  const role = roleOf(v, pid);
  const others = stillIn(v).filter((id) => id !== pid);
  switch (role) {
    case "fox": return others.filter((id) => v.seats[id].role !== "fox");
    case "dog": return stillIn(v).filter((id) => id !== lastGuarded(v, pid)); // their own house is fine, but never the same one twice in a row
    case "owl": return others.filter((id) => !(v.peeks[pid] ?? []).some((p) => p.target === id));
    case "villager": return others;
    default: return [];
  }
};

/** Who `pid` may vote for today. */
export const voteTargets = (v: Village, pid: string): string[] => stillIn(v).filter((id) => id !== pid);

const everyoneIn = (v: Village, done: Readonly<Record<string, unknown>>) => Ballots.allIn(stillIn(v), Ballots.inBox(done));

const result = (v: Village): Side | null => winner(stillIn(v).map((id) => v.seats[id].role));

const withPhase = (v: Village, phase: Phase): Village => ({ ...v, phase });

const sendOut = (v: Village, pid: string, why: OutReason): Village => ({
  ...v,
  seats: { ...v.seats, [pid]: { ...v.seats[pid], out: { round: v.round, why } } },
});

const without = <A>(r: Readonly<Record<string, A>>, pid: string): Record<string, A> => {
  const { [pid]: _, ...rest } = r;
  return rest;
};

// ---------- commands ----------

/** Deal a fresh village. */
export const create = Effect.fnUntraced(function* (ids: ReadonlyArray<string>, opts: VillageOptions) {
  if (ids.length < 4) return yield* refuse("Moonlight Village needs at least 4 players");
  const roles = yield* deal(ids, opts);
  const seats: Record<string, Seat> = Object.fromEntries(ids.map((id) => [id, { role: roles[id], out: null }]));
  return { opts, order: [...ids], seats, round: 0, peeks: {}, guarded: {}, phase: { _tag: "Deal", ready: [] } } satisfies Village as Village;
});

/** A player has looked at their card. */
export const markReady = (v: Village, pid: string): Effect.Effect<Village, RuleBroken> => {
  if (v.phase._tag !== "Deal") return refuse("Cards are already dealt");
  if (!v.seats[pid]) return refuse("You're watching this game");
  if (v.phase.ready.includes(pid)) return Effect.succeed(v);
  return Effect.succeed(withPhase(v, { _tag: "Deal", ready: [...v.phase.ready, pid] }));
};

/** Night falls: from the deal, or after a verdict. */
export const beginNight = (v: Village, now: number): Effect.Effect<Village, RuleBroken> => {
  if (v.phase._tag !== "Deal" && v.phase._tag !== "Verdict") return refuse("It's not time for night yet");
  if (v.phase._tag === "Verdict" && v.phase.won) return refuse("The game is over");
  const ms = v.opts.nightSeconds * 1000;
  return Effect.succeed({
    ...v,
    round: v.round + 1,
    phase: { _tag: "Night", deadline: now + ms, opensAt: now + Math.min(ms, MIN_NIGHT_MS), picks: {} },
  });
};

/** A player points at someone in the night. Owls see the card right away, and can't take it back. */
export const pick = (v: Village, pid: string, target: string): Effect.Effect<Village, RuleBroken> => {
  const ph = v.phase;
  if (ph._tag !== "Night") return refuse("It's not night");
  if (!isIn(v, pid)) return refuse("You're out, so you can just watch");
  const role = v.seats[pid].role;
  if (role === "owl" && pid in ph.picks) return refuse("You already peeked tonight");
  if (!nightTargets(v, pid).includes(target)) return refuse("You can't pick them");
  const picked = withPhase(v, { ...ph, picks: { ...ph.picks, [pid]: target } });
  if (role !== "owl") return Effect.succeed(picked);
  const peek: Peek = { round: v.round, target, fox: v.seats[target].role === "fox" };
  return Effect.succeed({ ...picked, peeks: { ...v.peeks, [pid]: [...(v.peeks[pid] ?? []), peek] } });
};

/** Morning comes: the foxes' pick is out, unless a dog was guarding them. */
export const endNight = Effect.fnUntraced(function* (v: Village) {
  const ph = v.phase;
  if (ph._tag !== "Night") return yield* refuse("It's not night");
  const foxPicks = foxesIn(v).flatMap((id) => (ph.picks[id] ? [ph.picks[id]] : []));
  const target = yield* foxChoice(foxPicks);
  const guarded = Object.fromEntries(stillIn(v).flatMap((id) => (v.seats[id].role === "dog" && ph.picks[id] ? [[id, ph.picks[id]]] : [])));
  const saved = target !== null && Object.values(guarded).includes(target);
  const caught = target !== null && !saved ? target : null;
  const next = caught ? sendOut(v, caught, "caught") : v;
  return withPhase({ ...next, guarded }, { _tag: "Morning", caught, saved, won: result(next) });
});

/** Everyone wakes up and talks it over. */
export const startDay = (v: Village, now: number): Effect.Effect<Village, RuleBroken> => {
  if (v.phase._tag !== "Morning") return refuse("It's not morning");
  if (v.phase.won) return refuse("The game is over");
  return Effect.succeed(withPhase(v, { _tag: "Day", deadline: now + v.opts.daySeconds * 1000 }));
};

/** Talking is over: time to vote. */
export const callVote = (v: Village, now: number): Effect.Effect<Village, RuleBroken> => {
  if (v.phase._tag !== "Day") return refuse("It's not daytime");
  return Effect.succeed(withPhase(v, { _tag: "Vote", deadline: now + v.opts.voteSeconds * 1000, ballots: {} }));
};

/** A player votes (and may change their mind until the vote closes). The last vote closes it. */
export const vote = (v: Village, pid: string, ballot: Ballot): Effect.Effect<Village, RuleBroken> => {
  const ph = v.phase;
  if (ph._tag !== "Vote") return refuse("It's not time to vote");
  if (!isIn(v, pid)) return refuse("You're out, so you can just watch");
  if (ballot !== "skip" && !voteTargets(v, pid).includes(ballot)) return refuse("You can't vote for them");
  const next = withPhase(v, { ...ph, ballots: { ...ph.ballots, [pid]: ballot } });
  return everyoneIn(next, { ...ph.ballots, [pid]: ballot }) ? closeVote(next) : Effect.succeed(next);
};

/** Count the votes. A clear leader is out; a tie or "skip" sends nobody out. */
export const closeVote = (v: Village): Effect.Effect<Village, RuleBroken> => {
  const ph = v.phase;
  if (ph._tag !== "Vote") return refuse("It's not time to vote");
  const t = tally(ph.ballots);
  const next = t.chosen ? sendOut(v, t.chosen, "voted") : v;
  return Effect.succeed(withPhase(next, { _tag: "Verdict", chosen: t.chosen, counts: t.counts, ballots: ph.ballots, won: result(next) }));
};

/** Show who won, after the last morning or verdict. */
export const finish = (v: Village): Effect.Effect<Village, RuleBroken> => {
  const ph = v.phase;
  if ((ph._tag === "Morning" || ph._tag === "Verdict") && ph.won) return Effect.succeed(withPhase(v, { _tag: "Over", winner: ph.won }));
  return refuse("Nobody has won yet");
};

/** Skip the rest of the current timer. */
export const hurry = (v: Village, now: number) => {
  switch (v.phase._tag) {
    case "Night": return endNight(v);
    case "Day": return callVote(v, now);
    case "Vote": return closeVote(v);
    default: return refuse("Nothing to hurry");
  }
};

/** The one button for "keep going", whatever is on screen. */
export const advance = (v: Village, now: number): Effect.Effect<Village, RuleBroken> => {
  const ph = v.phase;
  switch (ph._tag) {
    case "Deal": return beginNight(v, now);
    case "Morning": return ph.won ? finish(v) : startDay(v, now);
    case "Verdict": return ph.won ? finish(v) : beginNight(v, now);
    case "Over": return refuse("The game is over");
    default: return hurry(v, now);
  }
};

/** A player left the room (or was removed). Their card is shown, and the game goes on. */
export const leave = (v: Village, pid: string): Effect.Effect<Village> => {
  if (!isIn(v, pid)) return Effect.succeed(v);
  const out = sendOut(v, pid, "left");
  const ph = out.phase;
  const phase: Phase =
    ph._tag === "Night" ? { ...ph, picks: without(ph.picks, pid) }
    : ph._tag === "Vote" ? { ...ph, ballots: without(ph.ballots, pid) }
    : ph._tag === "Deal" ? { ...ph, ready: ph.ready.filter((x) => x !== pid) }
    : ph;
  const won = result(out);
  if (won && ph._tag !== "Over") return Effect.succeed(withPhase(out, { _tag: "Over", winner: won }));
  return Effect.succeed(withPhase(out, phase));
};

/** Apply whatever the clock says is due. */
export const tick = (v: Village, now: number): Effect.Effect<Village, RuleBroken> => {
  const ph = v.phase;
  switch (ph._tag) {
    case "Night":
      return now >= ph.deadline || (now >= ph.opensAt && everyoneIn(v, ph.picks)) ? endNight(v) : Effect.succeed(v);
    case "Day":
      return now >= ph.deadline ? callVote(v, now) : Effect.succeed(v);
    case "Vote":
      return now >= ph.deadline || everyoneIn(v, ph.ballots) ? closeVote(v) : Effect.succeed(v);
    default:
      return Effect.succeed(v);
  }
};

/** When the clock next needs to look at this village. */
export const nextAlarm = (v: Village): number | null => {
  const ph = v.phase;
  switch (ph._tag) {
    case "Night": return everyoneIn(v, ph.picks) ? ph.opensAt : ph.deadline;
    case "Day": return ph.deadline;
    case "Vote": return everyoneIn(v, ph.ballots) ? 1 : ph.deadline; // 1: due now (someone left)
    default: return null;
  }
};
