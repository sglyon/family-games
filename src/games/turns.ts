// Shared team-turn engine: who acts or explains next, team rotation, pause, small utils.
// Used by every team game (The Name Game, Charades).
import type { RoomCtx } from "../types";

export interface TeamTurns {
  teamTurn: number; // team whose turn is next / now
  rotation: Record<number, number>; // per-team giver pointer
  giver: string | null;
}

export interface Timed {
  deadline: number | null;
  pausedLeft: number | null;
}

export function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function rid() {
  return crypto.randomUUID().slice(0, 8);
}

export function clampInt(v: unknown, lo: number, hi: number, d: number) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
}

/** Point `giver` at the current team's next player, preferring someone whose phone is awake. */
export function pickGiver(ctx: RoomCtx, s: TeamTurns, advance: boolean): void {
  const teams = ctx.activeTeams();
  if (teams.length === 0) { s.giver = null; return; }
  if (!teams.includes(s.teamTurn)) s.teamTurn = teams[0];
  const team = s.teamTurn;
  const members = ctx.playersOnTeam(team);
  let idx = s.rotation[team] ?? 0;
  if (advance) idx++;
  for (let k = 0; k < members.length; k++) {
    const p = members[(idx + k) % members.length];
    if (ctx.connected(p.id)) { s.rotation[team] = (idx + k) % members.length; s.giver = p.id; return; }
  }
  s.rotation[team] = idx % members.length;
  s.giver = members[s.rotation[team]].id;
}

export function nextTeam(ctx: RoomCtx, s: TeamTurns) {
  const teams = ctx.activeTeams();
  if (teams.length === 0) return;
  const i = teams.indexOf(s.teamTurn);
  s.teamTurn = teams[(i + 1) % teams.length];
}

export function randomTeam(ctx: RoomCtx): number {
  const teams = ctx.activeTeams();
  return teams[Math.floor(Math.random() * Math.max(1, teams.length))] ?? 0;
}

/** Pause or resume a running turn clock. */
export function togglePause(s: Timed, now: number) {
  if (s.pausedLeft === null && s.deadline) {
    s.pausedLeft = Math.max(0, s.deadline - now);
    s.deadline = now + 24 * 3600_000; // parked far away while paused
  } else if (s.pausedLeft !== null) {
    s.deadline = now + s.pausedLeft;
    s.pausedLeft = null;
  }
}

/** Server-clock deadline as clients should see it (none while paused). */
export const shownDeadline = (s: Timed) => (s.pausedLeft !== null ? null : s.deadline);
