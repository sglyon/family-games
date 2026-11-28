// A pausable countdown, as a value. Deadlines are server wall-clock ms; the room calls the game's
// tick() when the earliest alarm passes, and clients count down locally from `deadline`.
// While paused, `deadline` is null and `pausedLeft` holds the time that was left.

export interface Timer {
  readonly deadline: number | null;
  readonly pausedLeft: number | null;
}

export const stopped: Timer = { deadline: null, pausedLeft: null };

export const running = (now: number, ms: number): Timer => ({ deadline: now + ms, pausedLeft: null });

export const isPaused = (t: Timer): boolean => t.pausedLeft !== null;

export const pause = (t: Timer, now: number): Timer =>
  t.pausedLeft !== null || t.deadline === null ? t : { deadline: null, pausedLeft: Math.max(0, t.deadline - now) };

export const resume = (t: Timer, now: number): Timer =>
  t.pausedLeft === null ? t : { deadline: now + t.pausedLeft, pausedLeft: null };

export const togglePause = (t: Timer, now: number): Timer => (isPaused(t) ? resume(t, now) : pause(t, now));

/** Running and past its deadline. */
export const expired = (t: Timer, now: number): boolean => t.pausedLeft === null && t.deadline !== null && now >= t.deadline;

/** Time left, or null when no clock is set. */
export const remaining = (t: Timer, now: number): number | null =>
  t.pausedLeft !== null ? t.pausedLeft : t.deadline === null ? null : Math.max(0, t.deadline - now);

/** When the room must wake the game: the deadline while running, never while paused. */
export const alarmAt = (t: Timer): number | null => (t.pausedLeft === null ? t.deadline : null);

/** The earliest of several optional alarms (for nextAlarm with more than one clock). */
export const earliest = (...ts: ReadonlyArray<number | null | undefined>): number | null => {
  const xs = ts.filter((t): t is number => typeof t === "number");
  return xs.length ? Math.min(...xs) : null;
};
