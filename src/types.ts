import type { Option } from "effect";
import type { GameView, Opts } from "./protocol";

export interface Player {
  id: string;
  token: string;
  name: string;
  avatar: string;
  team: number | null;
  joinedAt: number;
}

export interface Team { name: string; emoji: string; color: string }

export const TEAM_PRESETS: Team[] = [
  { name: "Tigers", emoji: "🐯", color: "#e2572b" },
  { name: "Sharks", emoji: "🦈", color: "#2f8f83" },
  { name: "Frogs", emoji: "🐸", color: "#7a9a2a" },
  { name: "Unicorns", emoji: "🦄", color: "#a14a8c" },
];

export interface RoomState {
  code: string;
  createdAt: number;
  lastActivity: number;
  hostToken: string;
  players: Record<string, Player>;
  order: string[]; // join order
  vip: string | null; // a player who can run the game from their phone
  teamCount: number;
  gameId: string | null;
  game: unknown;
  lastGameOpts: Record<string, Opts>;
}

export type Actor = { kind: "host" } | { kind: "player"; pid: string };
export type Viewer = Actor;

/** What a game sees of the room. */
export interface RoomCtx {
  now: number;
  state: RoomState;
  isController(a: Actor): boolean;
  playersOnTeam(team: number): Player[];
  activeTeams(): number[]; // teams that currently have players
  connected(pid: string): boolean;
}

export class ActionError extends Error {}

export interface GameModule<S = any, A extends { a: string } = any> {
  id: string;
  title: string;
  emoji: string;
  blurb: string;
  minPlayers: number;
  defaultOpts: Opts;
  /** Decodes this game's actions (scope "game") off the wire. Only the running game's decoder is used. */
  decodeAct(u: unknown): Option.Option<A>;
  start(ctx: RoomCtx, opts: Opts): S;
  /** Mutates state. Throw ActionError for a user-facing refusal. */
  action(ctx: RoomCtx, s: S, actor: Actor, msg: A): void;
  /** Called on every action and alarm before anything else, to apply expired timers. */
  tick(ctx: RoomCtx, s: S): void;
  /** Next wall-clock ms the game needs tick() called, or null. */
  nextAlarm(s: S): number | null;
  /** A player joined (possibly mid-game). */
  onJoin?(ctx: RoomCtx, s: S, pid: string): void;
  onLeave?(ctx: RoomCtx, s: S, pid: string): void;
  view(ctx: RoomCtx, s: S, viewer: Viewer): GameView;
}
