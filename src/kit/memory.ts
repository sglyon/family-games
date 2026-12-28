// What a room has already been dealt, so a new game doesn't repeat the last one's cards. It lives in
// the room's state, not the game's: games come and go in an evening, the room stays.
//
// A game with a deck does two things: it says what it has dealt (`GameModule.dealt`; the room writes
// that down on every save), and it orders its deck with `freshFirst(cards, idOf, seenIn(ctx, id))`.
import type { RoomCtx, RoomState } from "../types";
import { shuffle, type Rng } from "./rng";

/** Card ids a room has been dealt, longest ago first. */
export type Seen = ReadonlyArray<string>;

/** What this room has already been dealt in a game, whatever its options were at the time. */
export const seenIn = (ctx: { readonly state: Pick<RoomCtx["state"], "dealt"> }, game: string): Seen => ctx.state.dealt?.[game] ?? [];

/** The deck in the order to deal it: cards not seen yet, shuffled, then the seen ones, longest ago
 *  first. So nothing repeats until the deck runs out, and then the oldest cards come back first. */
export const freshFirst = <T>(cards: ReadonlyArray<T>, idOf: (card: T) => string, seen: Seen, rng?: Rng): T[] => {
  const age = new Map(seen.map((id, i) => [id, i]));
  const old = cards.filter((c) => age.has(idOf(c))).sort((a, b) => age.get(idOf(a))! - age.get(idOf(b))!);
  return [...shuffle(cards.filter((c) => !age.has(idOf(c))), rng), ...old];
};

/** `seen` once `ids` have been dealt too: they are the newest now. */
export const remember = (seen: Seen, ids: ReadonlyArray<string>): string[] => {
  const now = new Set(ids);
  return [...seen.filter((id) => !now.has(id)), ...now];
};

/** The room writes down what a game has dealt. */
export const noteDealt = (room: Pick<RoomState, "dealt">, game: string, ids: ReadonlyArray<string>): void => {
  if (ids.length) room.dealt = { ...room.dealt, [game]: remember(room.dealt?.[game] ?? [], ids) };
};
