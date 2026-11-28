// Collecting something secret from every seated player (an answer, a vote, a drawing, "I've seen
// my card") and counting votes. A phase usually closes when everyone still awake is in, or when
// its clock runs out; these are the pieces for that test and for the count.

/** Seated players we are still waiting on. Asleep phones (present false) aren't waited for. */
export const waitingOn = (
  seated: ReadonlyArray<string>,
  isIn: (pid: string) => boolean,
  present: (pid: string) => boolean = () => true,
): string[] => seated.filter((p) => !isIn(p) && present(p));

/** Everyone seated (and awake) is in. True for an empty table. */
export const allIn = (
  seated: ReadonlyArray<string>,
  isIn: (pid: string) => boolean,
  present: (pid: string) => boolean = () => true,
): boolean => waitingOn(seated, isIn, present).length === 0;

/** "Has handed in" for a ballot box keyed by player id. */
export const inBox =
  (box: Readonly<Record<string, unknown>>) =>
  (pid: string): boolean =>
    pid in box;

export interface Count<T> {
  readonly target: T;
  readonly votes: number;
}

/** Votes per target, most first (ties keep first-voted order). */
export const tally = <T>(votes: Iterable<T>): Count<T>[] => {
  const m = new Map<T, number>();
  for (const v of votes) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].map(([target, n]) => ({ target, votes: n })).sort((a, b) => b.votes - a.votes);
};

/** The same count as a plain record, for views. */
export const tallyRecord = (votes: Iterable<string>): Record<string, number> => {
  const t: Record<string, number> = {};
  for (const v of votes) t[v] = (t[v] ?? 0) + 1;
  return t;
};

/** The single clear leader, or null on a tie or when nobody voted. */
export const clearLeader = <T>(counts: ReadonlyArray<Count<T>>): T | null => {
  const [top, second] = counts;
  return !top || (second && second.votes === top.votes) ? null : top.target;
};

/** The top `k` vote-getters; a tie at the cut-off takes everyone tied. Nobody with zero votes. */
export const topK = <T>(counts: ReadonlyArray<Count<T>>, k: number): T[] => {
  if (!counts.length || k <= 0) return [];
  const cut = counts[Math.min(k, counts.length) - 1].votes;
  return counts.filter((c) => c.votes >= cut && c.votes > 0).map((c) => c.target);
};

/** Everyone tied for the most votes (all of them on a tie, [] when nobody voted). */
export const mostVoted = <T>(counts: ReadonlyArray<Count<T>>): T[] => topK(counts, 1);
