// The Roster port: everything a game may know about the people in the room, as one read-only
// interface. Domains take a Roster (or the Pick of it they need) instead of the room's mutable
// state, so tests can hand them a plain fake (see ./testing.ts).
import type { RoomCtx } from "../types";

export interface Roster {
  /** Player ids, in join order. */
  readonly ids: () => ReadonlyArray<string>;
  /** Is this player's phone awake right now? */
  readonly connected: (pid: string) => boolean;
  readonly name: (pid: string) => string;
  readonly avatar: (pid: string) => string;
  readonly teamOf: (pid: string) => number | null;
  /** Player ids on a team, in join order. */
  readonly members: (team: number) => ReadonlyArray<string>;
  /** Teams that have at least one player, in board order. */
  readonly activeTeams: () => ReadonlyArray<number>;
}

export const rosterOf = (ctx: RoomCtx): Roster => ({
  ids: () => ctx.state.order.filter((id) => ctx.state.players[id]),
  connected: (pid) => ctx.connected(pid),
  name: (pid) => ctx.state.players[pid]?.name ?? "?",
  avatar: (pid) => ctx.state.players[pid]?.avatar ?? "❔",
  teamOf: (pid) => ctx.state.players[pid]?.team ?? null,
  members: (team) => ctx.playersOnTeam(team).map((p) => p.id),
  activeTeams: () => ctx.activeTeams(),
});
