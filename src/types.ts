import type { Option } from "effect";
import type { GameView, Opts } from "./protocol";
import type { PushSub } from "./push/webpush";
import type { ApnsSub } from "./push/apns";
import type { AlbumContent } from "./albums/protocol";

export interface Player {
  id: string;
  token: string;
  name: string;
  avatar: string;
  team: number | null;
  joinedAt: number;
  /** A guest: a player without a phone, carried by this player's device. Absent or null for phone players. */
  hostedBy?: string | null;
}

export interface Team { name: string; emoji: string; color: string }

export const TEAM_PRESETS: Team[] = [
  { name: "Unicorns", emoji: "🦄", color: "#a14a8c" },
  { name: "Sharks", emoji: "🦈", color: "#2f8f83" },
  { name: "Tigers", emoji: "🐯", color: "#e2572b" },
  { name: "Frogs", emoji: "🐸", color: "#7a9a2a" },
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
  /** The lobby's picked game and the option changes on top of its last-used ones. Set from the
   *  TV or the helper's phone, so both show the same pick (absent in rooms made before this). */
  pick?: { game: string; opts: Opts };
  /** What the TV was last told to show or do (from the helper's phone, or the TV itself). The TV
   *  plays each new `seq` once; `show` and `muted` are what it is showing now, for the helper. */
  tv?: TvState;
  /** Each phone's Web Push subscription, by its owner's pid (absent in rooms made before pushes). */
  push?: Record<string, PushSub | ApnsSub>;
  /** Who the game was last waiting on, and when each phone was last pinged. */
  pushLog?: { waiting: string[]; sent: Record<string, number> };
  /** Cards already dealt in this room, by game id, longest ago first (see kit/memory.ts; absent in
   *  rooms made before it, and until a game that deals from a deck starts). */
  dealt?: Record<string, string[]>;
  /** Ids of the blobs (photos) stored for the running game; see BlobStore. */
  blobs?: string[];
  /** Albums saved from this room's games, oldest first (see GameModule.keepsake). */
  albums?: KeptAlbum[];
}

/** An album this room has saved. The album itself is its own Durable Object (src/albums/). */
export interface KeptAlbum {
  id: string;
  key: string;
  run: string;
  rev: number; // the last Keepsake.rev saved; 0 = not saved yet
  playedAt: number;
  for: string[]; // who was in the room: their phones get the id and key
  gone?: boolean; // someone deleted it: don't offer it, don't save it again
}

export type TvCmd = "rules" | "teach" | "close" | "next" | "back" | "mute" | "unmute" | "audioOn" | "audioOff";
export interface TvState { seq: number; cmd: TvCmd | null; from: "tv" | "phone"; game: string | null; show: "rules" | "teach" | null; showGame: string | null; muted: boolean; audio: boolean }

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
  /** Room storage for big binary things a game keeps out of its state (Photo Hunt's photos). */
  blobs?: BlobStore;
}

/** Bytes the room keeps beside the game state, private to the room. A game holds only the ids.
 *  The room deletes every blob the running game no longer lists in `GameModule.blobs`, all of
 *  them when the game ends, and the whole room's storage when the room expires. */
export interface BlobStore {
  /** Store an image and get its id (unguessable; screens load it from /api/photo/<room>/<id>). */
  put(bytes: Uint8Array, type: "image/jpeg"): string;
}


/** Something a game wants kept after the room is gone. */
export interface Keepsake {
  /** This playthrough: the same for every rev of one album. */
  run: string;
  /** Goes up when there is more to keep; the room saves each rev once. */
  rev: number;
  content(): AlbumContent;
}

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
  /** Mutates state. Throw a Refusal (kit `refuse`) for a user-facing "no". */
  action(ctx: RoomCtx, s: S, actor: Actor, msg: A): void;
  /** An action nobody else needs to hear about yet (a draft kept for later): the room saves it,
   *  but skips tick() and the broadcast, so a phone streaming drafts doesn't re-send every
   *  screen. Optional; any action not listed broadcasts as usual. */
  quiet?(msg: A): boolean;
  /** Called on every action and alarm before anything else, to apply expired timers. */
  tick(ctx: RoomCtx, s: S): void;
  /** Next wall-clock ms the game needs tick() called, or null. */
  nextAlarm(s: S): number | null;
  /** Players who need to do something right now (answer, take their turn). Optional: phones that
   *  carry guests badge the guests listed here, so the grown-up knows whose turn it is. */
  waitingOn?(ctx: RoomCtx, s: S): ReadonlyArray<string>;
  /** A player joined (possibly mid-game). Guests added from a phone arrive here too. */
  onJoin?(ctx: RoomCtx, s: S, pid: string): void;
  onLeave?(ctx: RoomCtx, s: S, pid: string): void;
  /** Blob ids (see BlobStore) the game still uses. Any other blob it stored is deleted. */
  blobs?(s: S): ReadonlyArray<string>;
  /** Ids of the deck cards dealt so far, oldest first: the whole game's, or just those out now (the
   *  room asks on every save and adds them up). The room remembers them after the game, and the next
   *  one deals the others first (kit/memory.ts). Leave out cards still hidden in a pile, and
   *  any that were only offered, if those may come up again. */
  dealt?(s: S): ReadonlyArray<string>;
  /** What to keep as an album right now, or null while there is nothing finished. */
  keepsake?(ctx: RoomCtx, s: S): Keepsake | null;
  view(ctx: RoomCtx, s: S, viewer: Viewer): GameView;
}
