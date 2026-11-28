// Scoreboards. Player games keep points by player id; team games keep a number per team index.

export type Points = Readonly<Record<string, number>>;

/** Points with `n` more for `pid` (a new record). */
export const addPoints = (points: Points, pid: string, n: number): Record<string, number> => ({ ...points, [pid]: (points[pid] ?? 0) + n });

export interface Standing {
  readonly pid: string;
  readonly score: number;
  /** 1 for the best; ties share a place (1, 1, 3). */
  readonly place: number;
}

/** Everyone in `ids`, best first; ties share a place and keep `ids` order. */
export const standings = (points: Points, ids: ReadonlyArray<string>): Standing[] => {
  const rows = ids.map((pid) => ({ pid, score: points[pid] ?? 0 })).sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, place: rows.findIndex((x) => x.score === r.score) + 1 }));
};

/** The ones in `among` with the top score (several on a tie). */
export const leaders = <K>(among: ReadonlyArray<K>, scoreOf: (k: K) => number): K[] => {
  if (!among.length) return [];
  const max = Math.max(...among.map(scoreOf));
  return among.filter((k) => scoreOf(k) === max);
};

/** Per-team totals of player points, for `teamCount` teams. */
export const teamTotals = (points: Points, ids: ReadonlyArray<string>, teamOf: (pid: string) => number | null, teamCount: number): number[] =>
  Array.from({ length: teamCount }, (_, t) => ids.filter((id) => teamOf(id) === t).reduce((a, id) => a + (points[id] ?? 0), 0));

/** A per-team score list padded or cut to `teamCount`. */
export const perTeam = (scores: ReadonlyArray<number>, teamCount: number): number[] =>
  Array.from({ length: teamCount }, (_, t) => scores[t] ?? 0);
