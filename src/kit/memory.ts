// What a room has already been dealt, so a new game doesn't repeat the last one's cards. It lives in
// the room's state, not the game's: games come and go in an evening, the room stays.
import type { RoomState } from "../types";
import { shuffle, type Rng } from "./rng";

/** The cards dealt from one deck, longest ago first. Games change it with `remember`. */
export type Dealt = string[];

/** The room's memory of one deck. `deck` names it across every game, e.g. "doodle:silly". */
export const dealtFrom = (room: Pick<RoomState, "dealt">, deck: string): Dealt => ((room.dealt ??= {})[deck] ??= []);

/** The deck in the order to deal it: cards not seen yet, shuffled, then the seen ones, longest ago
 *  first. So nothing repeats until the deck runs out, and then the oldest cards come back first. */
export const freshFirst = <T>(cards: ReadonlyArray<T>, idOf: (card: T) => string, dealt: ReadonlyArray<string>, rng?: Rng): T[] => {
  const age = new Map(dealt.map((id, i) => [id, i]));
  const seen = cards.filter((c) => age.has(idOf(c))).sort((a, b) => age.get(idOf(a))! - age.get(idOf(b))!);
  return [...shuffle(cards.filter((c) => !age.has(idOf(c))), rng), ...seen];
};

/** These were just dealt: they are now the newest. */
export const remember = (dealt: Dealt, ids: ReadonlyArray<string>): void => {
  const now = new Set(ids);
  dealt.splice(0, dealt.length, ...dealt.filter((id) => !now.has(id)), ...now);
};
