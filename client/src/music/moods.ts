// Which music fits a game state: pure, so it can be tested without a browser.
export type Bed = "off" | "lobby" | "think" | "tense" | "night";
export type StingKind = "reveal" | "fanfare";
/** `track` pins a particular track id (a game's own theme); left out, the bed's pool rotates. */
export interface Music { readonly bed: Bed; readonly intensity: number; readonly track?: string }

/** The countdown takes over for a clock's last this-many seconds. */
export const TENSE_SECS = 15;

const REVEALS = new Set(["reveal", "verdict", "roundOver"]);
const ENDS = new Set(["gameOver", "over", "end", "final"]);
const CALM = new Set([...REVEALS, ...ENDS, "result", "turnEnd", "roundEnd", "review", "read", "morning", "ready", "setup", "deal"]);

interface Phased { readonly phase: string; readonly deadline?: number | null; readonly turnMs?: number }

/** Short clocks (Word Chain's turns, Simon's calls) stay calm: a countdown every few seconds is noise. */
const LONG_CLOCK_MS = 25_000;

/** The default bed for a game state at server time `now`. */
export const bedFor = (g: Phased, now: number): Music => {
  if (ENDS.has(g.phase)) return { bed: "lobby", intensity: 0 };
  if (g.phase === "night") return { bed: "night", intensity: 0 };
  const left = g.deadline != null ? (g.deadline - now) / 1000 : Infinity;
  const long = g.turnMs == null || g.turnMs === 0 || g.turnMs >= LONG_CLOCK_MS;
  if (!CALM.has(g.phase) && long && left > 0 && left <= TENSE_SECS) return { bed: "tense", intensity: 1 - left / TENSE_SECS };
  return { bed: "think", intensity: 0 };
};

/** The default sting when the phase changes. */
export const stingFor = (prev: Phased | null, next: Phased): StingKind | null => {
  if (!prev || prev.phase === next.phase) return null;
  if (ENDS.has(next.phase)) return "fanfare";
  if (REVEALS.has(next.phase)) return "reveal";
  return null;
};

