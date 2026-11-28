// What each game contributes to the client. view.ts owns the shell (lobby, top bar, footer,
// player menu) and hands the in-game area to the module whose `kind` matches the server view.
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { Message, Model } from "../main";

export type H = HtmlBuilder<Message>;
export type SetOpt = (key: string) => (v: P.Opts[string]) => Message;

/** Sounds (TV) and buzzes (phones), declared by a game and played by main.ts. */
export type Cue =
  | { readonly kind: "beep"; readonly freq: number; readonly dur: number; readonly wave: OscillatorType; readonly vol: number }
  | { readonly kind: "buzz"; readonly pattern: ReadonlyArray<number> }
  | { readonly kind: "say"; readonly text: string } // read one line aloud now
  | { readonly kind: "speak"; readonly lines: ReadonlyArray<{ readonly text: string; readonly at: number }> }; // lines at server-clock times
export interface CueCtx { onTv: boolean; me: P.PlayerView | null; state: P.State }

export interface GameUi<V extends P.GameView> {
  /** What to play when the server state changes. prev is null on the game's first state. */
  cues?(prev: V | null, next: V, ctx: CueCtx): Cue[];
  /** Everyone plays alone: the lobby shows one list instead of team sheets. */
  teamless?: boolean;
  /** The game's board-game piece, drawn for the lobby picker. */
  piece(h: H, size: string): Html;
  /** Option controls for the TV lobby, given the merged options. */
  lobbyOpts(h: H, o: P.Opts, set: SetOpt): Html[];
  /** TV in-game: [main area, footer controls, footer hint]. */
  tv(m: Model, h: H, s: P.State, g: V): [Html, Html[], string];
  /** Phone in-game: [main column, sticky footer]. */
  phone(m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]];
  /** Extra buttons for the ⭐ helper's phone. */
  helper(m: Model, h: H, s: P.State, g: V): Html[];
}

export type GameUis = { [K in P.GameView["kind"]]: GameUi<Extract<P.GameView, { kind: K }>> };
