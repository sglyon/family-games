// A submission window: every seated player hands in one thing in secret (an answer, a fake
// definition, a vote, a prediction), and the window closes when everyone awake is in or its clock
// runs out. The building block for "everyone answers, then reveal" rounds.
//
//   phase: "write", window: Collect.open(roster.ids(), now, opts.seconds * 1000)
//   on submit:  s.window = Collect.put(s.window, asker.player(), answer)
//   in tick:    if (Collect.isClosed(s.window, now, roster.connected)) reveal(s)
//   nextAlarm:  Collect.alarmAt(s.window)
import { allIn, inBox, waitingOn } from "./ballots";
import * as Clock from "./clock";
import { refuse } from "./refusal";

export interface Window<T> {
  /** Who is asked, in order. Late joiners are not seated until the next window. */
  readonly seated: ReadonlyArray<string>;
  readonly box: Readonly<Record<string, T>>;
  readonly timer: Clock.Timer;
}

/** Open a window for `seated`; `ms` null means no clock (closes only when everyone is in). */
export const open = <T>(seated: ReadonlyArray<string>, now: number, ms: number | null): Window<T> => ({
  seated: [...seated],
  box: {},
  timer: ms === null ? Clock.stopped : Clock.running(now, ms),
});

export const has = <T>(w: Window<T>, pid: string): boolean => pid in w.box;

/** Hand in (or replace) a player's entry. */
export const put = <T>(w: Window<T>, pid: string, value: T, notSeated = "You're not in this round"): Window<T> =>
  w.seated.includes(pid) ? { ...w, box: { ...w.box, [pid]: value } } : refuse(notSeated);

/** Take a player's entry back. */
export const take = <T>(w: Window<T>, pid: string): Window<T> => {
  if (!(pid in w.box)) return w;
  const { [pid]: _, ...box } = w.box;
  return { ...w, box };
};

/** A player left the room: stop waiting for them and drop their entry. */
export const unseat = <T>(w: Window<T>, pid: string): Window<T> => ({ ...take(w, pid), seated: w.seated.filter((p) => p !== pid) });

/** Seated players still to hand in (asleep phones aren't waited for). */
export const waiting = <T>(w: Window<T>, present?: (pid: string) => boolean): string[] => waitingOn(w.seated, inBox(w.box), present);

/** Everyone awake is in, or time is up. */
export const isClosed = <T>(w: Window<T>, now: number, present?: (pid: string) => boolean): boolean =>
  Clock.expired(w.timer, now) || allIn(w.seated, inBox(w.box), present);

export const alarmAt = <T>(w: Window<T>): number | null => Clock.alarmAt(w.timer);

/** Entries in seat order. */
export const entries = <T>(w: Window<T>): Array<readonly [string, T]> => w.seated.flatMap((p) => (p in w.box ? [[p, w.box[p]] as const] : []));
