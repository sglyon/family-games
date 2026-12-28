// What each game contributes to the client. view.ts owns the shell (lobby, top bar, footer,
// player menu) and hands the in-game area to the module whose `kind` matches the server view.
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { VoiceId } from "../../../src/kit/howto";
import type { Message, Model } from "../main";
import type { Music, StingKind } from "../music";
import type { PhoneCue } from "../phone-sound";

export type H = HtmlBuilder<Message>;
export type SetOpt = (key: string) => (v: P.Opts[string]) => Message;

/** Sounds (TV) and buzzes (phones), declared by a game and played by main.ts. */
export type Cue =
  | { readonly kind: "beep"; readonly freq: number; readonly dur: number; readonly wave: OscillatorType; readonly vol: number }
  | { readonly kind: "buzz"; readonly pattern: ReadonlyArray<number> }
  | { readonly kind: "say"; readonly text: string; readonly voice?: VoiceId } // read one line aloud now (host voice unless named)
  | { readonly kind: "speak"; readonly lines: ReadonlyArray<{ readonly text: string; readonly at: number }> } // lines at server-clock times
  | { readonly kind: "sting"; readonly sting: StingKind } // a musical one-shot on the TV
  | { readonly kind: "phone"; readonly cue: PhoneCue } // a subtle sound + haptic on phones (see phone-sound.ts)
  // dance-floor music on the TV that stops dead at a server-clock instant (music/floor.ts); null stops it now
  | { readonly kind: "floor"; readonly song: { readonly key: string; readonly track: number; readonly tempo: number; readonly startAt: number; readonly stopAt: number } | null };
export interface CueCtx { onTv: boolean; me: P.PlayerView | null; state: P.State }

export interface GameUi<V extends P.GameView> {
  /** What to play when the server state changes. prev is null on the game's first state. */
  cues?(prev: V | null, next: V, ctx: CueCtx): Cue[];
  /** TV background music for this state at server time `now`. Leave out (or return undefined)
   *  for the default from music/index.ts: think, a countdown over a long clock's last 15s, lobby at the end. */
  music?(g: V, now: number): Music | undefined;
  /** This game's own themes, by bed: a track id from music/tracks.ts (e.g. { think: "wheel" }).
   *  Beds left out rotate through the shared pools in music/index.ts. */
  tracks?: Partial<Record<"lobby" | "think" | "tense" | "night", string>>;
  /** The sting when the state changes: null for none, undefined for the default (reveal / game over). */
  sting?(prev: V | null, next: V): StingKind | null | undefined;
  /** Phones stay silent in this game (haptics only): Simon Says, where a sound would give the game away. */
  quietPhone?: boolean;
  /** Everyone plays alone: the lobby shows one list instead of team sheets. A function when an option decides. */
  teamless?: boolean | ((o: P.Opts) => boolean);
  /** What will really happen when `players` can't have what the options ask for; null when they can. */
  lobbyNote?(o: P.Opts, players: number): string | null;
  /** The game's board-game piece, drawn for the lobby picker. */
  piece(h: H, size: string): Html;
  /** Option controls for the TV lobby, given the merged options. */
  lobbyOpts(h: H, o: P.Opts, set: SetOpt): Html[];
  /** TV in-game: [main area, footer controls, footer hint]. */
  tv(m: Model, h: H, s: P.State, g: V): [Html, Html[], string];
  /** Phone in-game: [main column, sticky footer]. */
  phone(m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]];
  /** Buttons for the ⭐ helper's phone: every in-game button `tv` has (the TV may be a display nobody
   *  touches). The shell adds rules / Teach me / sound on the TV and Quit. */
  helper(m: Model, h: H, s: P.State, g: V): Html[];
  /** Those buttons stay folded behind a "Helper" button; only the `go` one shows beside it. When the
   *  game is waiting on one of the folded ones, say what for: the button lights up and reads this. */
  helperNeeds?(g: V): string | null;
}

export type GameUis = { [K in P.GameView["kind"]]: GameUi<Extract<P.GameView, { kind: K }>> };
