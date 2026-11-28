// Team turns: which team is up, and who on it gives (explains, acts, guesses) this turn.
// Shared by every team game (The Name Game, Charades, Thinking Cap). Pure: each function takes
// the current TeamTurn and returns the next one, so mutable and immutable games can both use it.
import type { Roster } from "./roster";
import type { Rng } from "./rng";

export interface TeamTurn {
  /** Team whose turn is next / now. */
  readonly teamTurn: number;
  /** Per team: index of its current giver among its members. */
  readonly rotation: Readonly<Record<number, number>>;
  readonly giver: string | null;
}

type TeamsOf = Pick<Roster, "activeTeams" | "members" | "connected">;

/**
 * Point `giver` at the current team's next player, preferring someone whose phone is awake.
 * `advance` moves past the current giver; `exclude` skips a player who is leaving.
 * If the current team has no players any more, the first active team is up instead.
 */
export const pickGiver = (roster: TeamsOf, t: TeamTurn, advance: boolean, exclude?: string): TeamTurn => {
  const teams = roster.activeTeams();
  if (teams.length === 0) return { ...t, giver: null };
  const team = teams.includes(t.teamTurn) ? t.teamTurn : teams[0];
  const members = roster.members(team).filter((p) => p !== exclude);
  if (members.length === 0) return { ...t, teamTurn: team, giver: null };
  const start = (t.rotation[team] ?? 0) + (advance ? 1 : 0);
  const at = (k: number) => (start + k) % members.length;
  let idx = at(0);
  for (let k = 0; k < members.length; k++)
    if (roster.connected(members[at(k)])) {
      idx = at(k);
      break;
    }
  return { teamTurn: team, rotation: { ...t.rotation, [team]: idx }, giver: members[idx] };
};

/** The active team after `team`, wrapping around. */
export const nextTeam = (roster: Pick<Roster, "activeTeams">, team: number): number => {
  const teams = roster.activeTeams();
  if (teams.length === 0) return team;
  return teams[(teams.indexOf(team) + 1) % teams.length];
};

/** Hand the turn to the next team and pick its next giver. */
export const passToNextTeam = (roster: TeamsOf, t: TeamTurn): TeamTurn =>
  pickGiver(roster, { ...t, teamTurn: nextTeam(roster, t.teamTurn) }, true);

/** A random active team (team 0 when nobody is on a team yet). */
export const randomTeam = (roster: Pick<Roster, "activeTeams">, rng: Rng = Math.random): number => {
  const teams = roster.activeTeams();
  return teams[Math.floor(rng() * Math.max(1, teams.length))] ?? 0;
};

export const noTurnYet: TeamTurn = { teamTurn: 0, rotation: {}, giver: null };
