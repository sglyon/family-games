// The lobby's shared controls: which game is picked, its options, and what the TV is told to
// show. The TV and the ⭐ helper's phone both drive these through the room, so either one can run
// the whole night and both screens agree. Pure functions over the room's state; the room checks
// who is asking first.
import type { Opts } from "./protocol";
type OptValue = Opts[string];
import { refuse } from "./kit/refusal";
import type { TvCmd, TvState } from "./types";

export interface GameMeta { readonly id: string; readonly defaultOpts: Opts }
export type Pick = { readonly game: string; readonly opts: Opts };

export const NO_TV: TvState = { seq: 0, cmd: null, from: "tv", game: null, show: null, showGame: null, muted: false, audio: false };

/** The pick a room starts with (and rooms made before picks were shared). */
export const firstPick = (games: ReadonlyArray<GameMeta>): Pick => ({ game: games[0]?.id ?? "", opts: {} });

/** Pick a game. Option changes start over, from the options it last ran with. */
export const pickGame = (games: Readonly<Record<string, GameMeta>>, game: string): Pick =>
  games[game] ? { game, opts: {} } : refuse("Unknown game");

/** Change one option of the picked game. Only its own options, with a value of the same kind
 *  (the game clamps the value itself when it starts). */
export const setOpt = (games: Readonly<Record<string, GameMeta>>, pick: Pick, key: string, value: OptValue): Pick => {
  const g = games[pick.game] ?? refuse("Pick a game first");
  if (!Object.prototype.hasOwnProperty.call(g.defaultOpts, key)) refuse("That game has no such option");
  if (typeof g.defaultOpts[key] !== typeof value) refuse("That option doesn't take that");
  return { game: pick.game, opts: { ...pick.opts, [key]: value } };
};

/** The options a game starts with: its defaults, then what it last ran with, then the lobby's
 *  changes if it is the picked game, then anything the starter sent. */
export const startOpts = (g: GameMeta, last: Opts | undefined, pick: Pick | undefined, sent: Opts): Opts => ({
  ...g.defaultOpts,
  ...(last ?? {}),
  ...(pick?.game === g.id ? pick.opts : {}),
  ...sent,
});

/** A command for the TV. Every one gets a new `seq` (the TV plays each one from a phone once; its
 *  own reports it already did); `show` and `muted` track what the TV is showing now, so the
 *  helper's buttons can match it. */
export const tvCommand = (tv: TvState, cmd: TvCmd, game: string | null, games: Readonly<Record<string, GameMeta>>, from: TvState["from"] = "phone"): TvState => {
  const needsGame = cmd === "rules" || cmd === "teach";
  if (needsGame && (!game || !games[game])) refuse("Unknown game");
  const next = { ...tv, seq: tv.seq + 1, cmd, from, game: needsGame ? game : tv.showGame };
  switch (cmd) {
    case "rules":
    case "teach":
      return { ...next, show: cmd, showGame: game };
    case "close":
      return { ...next, show: null, showGame: null };
    case "next":
    case "back":
      return tv.show === "teach" ? next : refuse("Nothing is being taught on the TV");
    case "mute":
      return { ...next, muted: true };
    case "unmute":
      return { ...next, muted: false };
    case "audioOn":
    case "audioOff":
      return from === "tv" ? { ...next, audio: cmd === "audioOn" } : refuse("Only the TV can say that");
  }
};
