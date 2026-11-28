// Moonlight Village: the rules that don't depend on time or who is asking.
// Side-effect-free policies over plain values, so they can be tested on their own.
import { Effect, Random } from "effect";

/** The secret card each villager is dealt. */
export type Role = "fox" | "owl" | "dog" | "villager";

export const ROLES: ReadonlyArray<Role> = ["fox", "owl", "dog", "villager"];

/** The two sides. Owls and dogs are on the village's side. */
export type Side = "foxes" | "village";
export const sideOf = (r: Role): Side => (r === "fox" ? "foxes" : "village");

export interface DealOptions {
  /** 0 means "pick for me". */
  readonly foxes: number;
  readonly owl: boolean;
  readonly dog: boolean;
}

/** How many foxes a village of `n` gets: about one in four, always fewer than everyone else. */
export const foxCount = (n: number, asked: number): number => {
  const auto = Math.max(1, Math.floor(n / 4));
  const want = asked > 0 ? asked : auto;
  const cap = Math.max(1, Math.ceil(n / 2) - 1); // foxes must start outnumbered
  return Math.min(want, cap);
};

/** The deck for `n` players, before shuffling. Helpers join from 5 players up. */
export const deckFor = (n: number, o: DealOptions): Role[] => {
  const deck: Role[] = Array.from({ length: foxCount(n, o.foxes) }, () => "fox" as const);
  if (o.owl && n >= 5) deck.push("owl");
  if (o.dog && n >= 5) deck.push("dog");
  while (deck.length < n) deck.push("villager");
  return deck;
};

/** Deal one card to each player id, at random. */
export const deal = (ids: ReadonlyArray<string>, o: DealOptions): Effect.Effect<Record<string, Role>> =>
  Random.shuffle(deckFor(ids.length, o)).pipe(
    Effect.map((cards) => Object.fromEntries(ids.map((id, i) => [id, cards[i]]))),
  );

export type Ballot = string | "skip";

export interface Tally {
  /** Votes per target (player id or "skip"), largest first. */
  readonly counts: ReadonlyArray<{ readonly target: Ballot; readonly votes: number }>;
  /** The single clear leader, or null on a tie / when "skip" leads. */
  readonly chosen: string | null;
}

/** Count a set of ballots. Only a single, clear leader is chosen; ties and "skip" pick nobody. */
export const tally = (ballots: Readonly<Record<string, Ballot>>): Tally => {
  const m = new Map<Ballot, number>();
  for (const b of Object.values(ballots)) m.set(b, (m.get(b) ?? 0) + 1);
  const counts = [...m.entries()].map(([target, votes]) => ({ target, votes })).sort((a, b) => b.votes - a.votes);
  const top = counts[0];
  const tie = counts.length > 1 && counts[1].votes === top.votes;
  return { counts, chosen: !top || tie || top.target === "skip" ? null : top.target };
};

/** The foxes' choice at night: the most-picked target, ties broken at random. */
export const foxChoice = (picks: ReadonlyArray<string>): Effect.Effect<string | null> => {
  if (picks.length === 0) return Effect.succeed(null);
  const m = new Map<string, number>();
  for (const p of picks) m.set(p, (m.get(p) ?? 0) + 1);
  const best = Math.max(...m.values());
  const tied = [...m.entries()].filter(([, v]) => v === best).map(([k]) => k);
  return tied.length === 1
    ? Effect.succeed(tied[0])
    : Random.nextIntBetween(0, tied.length, { halfOpen: true }).pipe(Effect.map((i) => tied[i]));
};

/** Who has won, given the roles still in the game. */
export const winner = (inGame: ReadonlyArray<Role>): Side | null => {
  const foxes = inGame.filter((r) => r === "fox").length;
  if (foxes === 0) return "village";
  if (foxes >= inGame.length - foxes) return "foxes";
  return null;
};
