// Simon Says: the rules, with no room in sight.
//
// The TV calls a color ("Simon says tap red!" or just "Tap red!"). Every phone shows the same four
// big colored buttons. When Simon says, tap that color before the call closes; when he doesn't,
// keep your hands off. A wrong color, a slow tap or a tap Simon didn't ask for costs a life, and
// with no lives left you're out. Each call is a little faster than the last. Last one standing wins;
// if everyone left falls on the same call, they share the win.
//
// The game is an immutable value: every command returns the next Simon. The adapter (index.ts)
// keeps it in the room's mutable box.
import { Clock, refuse, refuseUnless, type Rng } from "../../kit";

export const COLORS = ["red", "blue", "yellow", "green"] as const;
export type Color = (typeof COLORS)[number];
export type Pace = "gentle" | "normal" | "fast";

export interface Rules {
  /** Misses you can take before you're out. */
  readonly lives: number;
  readonly pace: Pace;
  readonly readAloud: boolean;
}

export type Phase = "ready" | "call" | "result" | "gameOver";

/** Why a call cost you a life. */
export type Miss = "slow" | "wrong" | "tricked";

export interface Tap {
  readonly color: Color;
  /** How long after the call opened (paused time not counted). */
  readonly ms: number;
}

export interface Call {
  readonly n: number; // 1-based
  readonly color: Color;
  readonly simon: boolean;
  /** How long this call stays open. */
  readonly windowMs: number;
  readonly taps: Readonly<Record<string, Tap>>;
}

export interface Simon {
  readonly rules: Rules;
  readonly phase: Phase;
  /** Who started this game, in join order. Late joiners wait for the next one. */
  readonly seated: ReadonlyArray<string>;
  readonly lives: Readonly<Record<string, number>>;
  /** The call being played or just judged; null before the first. */
  readonly call: Call | null;
  /** The clock for whatever the phase is waiting on: the countdown, the call, the pause after it. */
  readonly timer: Clock.Timer;
  /** What the last judged call did to each player who lost a life. */
  readonly misses: Readonly<Record<string, Miss>>;
  /** The call each knocked-out player went out on. */
  readonly outOn: Readonly<Record<string, number>>;
  /** Calls in a row where Simon didn't say. */
  readonly tricks: number;
  readonly winners: ReadonlyArray<string>;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly present: (pid: string) => boolean;
}

export const MIN_PLAYERS = 2;
export const READY_MS = 4000;
/** The beat after a call: longer when someone lost a life, so the room can see who. */
export const RESULT_MS = 2600;
export const CLEAN_MS = 1500;
/** Every call after this many is the last: whoever's still standing shares the win. */
export const MAX_CALLS = 60;
/** The first calls are always "Simon says", so everyone gets the hang of it. */
export const WARMUP = 2;
export const SIMON_CHANCE = 0.68;
export const MAX_TRICKS = 2;

/** Call windows by pace: the first one, how much each call shrinks, and the shortest. */
export const PACE: Readonly<Record<Pace, { first: number; shrink: number; floor: number }>> = {
  gentle: { first: 5200, shrink: 0.94, floor: 3000 },
  normal: { first: 4200, shrink: 0.92, floor: 2300 },
  fast: { first: 3300, shrink: 0.9, floor: 1700 },
};

export const windowFor = (pace: Pace, n: number): number => {
  const p = PACE[pace];
  return Math.max(p.floor, Math.round(p.first * p.shrink ** (n - 1)));
};

export const alive = (g: Simon): string[] => g.seated.filter((pid) => (g.lives[pid] ?? 0) > 0);

const isAlive = (g: Simon, pid: string) => (g.lives[pid] ?? 0) > 0;

// ---------- setting up ----------

const begin = (rules: Rules, seated: ReadonlyArray<string>, env: Env): Simon => ({
  rules,
  phase: "ready",
  seated: [...seated],
  lives: Object.fromEntries(seated.map((pid) => [pid, rules.lives])),
  call: null,
  timer: Clock.running(env.now, READY_MS),
  misses: {},
  outOn: {},
  tricks: 0,
  winners: [],
});

export const start = (rules: Rules, seated: ReadonlyArray<string>, env: Env): Simon => {
  refuseUnless(seated.length >= MIN_PLAYERS, `Simon needs at least ${MIN_PLAYERS} players`);
  return begin(rules, seated, env);
};

/** The next call: a fresh color, and whether Simon says (never too many tricks in a row). */
export const nextCall = (g: Pick<Simon, "rules" | "call" | "tricks">, rng: Rng): Call => {
  const n = (g.call?.n ?? 0) + 1;
  const prev = g.call?.color;
  const choices = COLORS.filter((c) => c !== prev);
  const color = choices[Math.floor(rng() * choices.length)];
  const simon = n <= WARMUP || g.tricks >= MAX_TRICKS || rng() < SIMON_CHANCE;
  return { n, color, simon, windowMs: windowFor(g.rules.pace, n), taps: {} };
};

const open = (g: Simon, env: Env): Simon => {
  const call = nextCall(g, env.rng);
  return { ...g, phase: "call", call, timer: Clock.running(env.now, call.windowMs), misses: {}, tricks: call.simon ? 0 : g.tricks + 1 };
};

// ---------- judging ----------

/** What a call does to one standing player: null when they did the right thing. */
export const missOf = (call: Call, tap: Tap | undefined): Miss | null => {
  if (!call.simon) return tap ? "tricked" : null;
  if (!tap) return "slow";
  return tap.color === call.color ? null : "wrong";
};

const judge = (g: Simon, now: number): Simon => {
  const call = g.call!;
  const standing = alive(g);
  const misses: Record<string, Miss> = {};
  for (const pid of standing) {
    const m = missOf(call, call.taps[pid]);
    if (m) misses[pid] = m;
  }
  const lives = { ...g.lives };
  for (const pid of Object.keys(misses)) lives[pid] = Math.max(0, (lives[pid] ?? 0) - 1);
  const fell = standing.filter((pid) => lives[pid] === 0);
  const left = standing.filter((pid) => lives[pid] > 0);
  const outOn = { ...g.outOn, ...Object.fromEntries(fell.map((pid) => [pid, call.n])) };
  const judged = { ...g, lives, misses, outOn };
  if (left.length <= 1 || call.n >= MAX_CALLS) {
    // Last one standing; or everyone left fell together and shares it; or the clock on the whole game ran out.
    const winners = left.length ? left : fell;
    return { ...judged, phase: "gameOver", timer: Clock.stopped, winners };
  }
  return { ...judged, phase: "result", timer: Clock.running(now, Object.keys(misses).length ? RESULT_MS : CLEAN_MS) };
};

/** Everyone still standing (and awake) has tapped: no need to wait out the clock. */
const allIn = (g: Simon, present: (pid: string) => boolean): boolean => {
  const waiting = alive(g).filter((pid) => present(pid));
  return waiting.length > 0 && waiting.every((pid) => g.call!.taps[pid]);
};

// ---------- commands ----------

/** Apply an expired clock: the countdown opens the first call, a call gets judged, the pause moves on. */
export const tick = (g: Simon, env: Env): Simon => {
  if (!Clock.expired(g.timer, env.now)) return g;
  switch (g.phase) {
    case "ready":
    case "result":
      return open(g, env);
    case "call":
      return judge(g, env.now);
    case "gameOver":
      return g;
  }
};

export const tap = (g: Simon, pid: string, color: Color, env: Pick<Env, "now" | "present">): Simon => {
  refuseUnless(g.seated.includes(pid), "You're in the next game");
  refuseUnless(isAlive(g, pid), "You're out! Cheer everyone on");
  refuseUnless(COLORS.includes(color), "Tap one of the colors");
  if (g.phase === "ready") refuse("Wait for Simon!");
  refuseUnless(g.phase === "call", "Too late!");
  refuseUnless(!Clock.isPaused(g.timer), "Simon is taking a break");
  const call = g.call!;
  if (call.taps[pid]) return g; // first tap counts
  const left = Clock.remaining(g.timer, env.now) ?? 0;
  const next = { ...g, call: { ...call, taps: { ...call.taps, [pid]: { color, ms: Math.max(0, call.windowMs - left) } } } };
  return allIn(next, env.present) ? judge(next, env.now) : next;
};

export const togglePause = (g: Simon, now: number): Simon => {
  refuseUnless(g.phase !== "gameOver", "The game is over");
  return { ...g, timer: Clock.togglePause(g.timer, now) };
};

export const playAgain = (g: Simon, seated: ReadonlyArray<string>, env: Env): Simon => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  return start(g.rules, seated, env);
};

/** Someone left the room: they're out, and the game may be over. */
export const playerLeft = (g: Simon, pid: string, env: Env): Simon => {
  if (g.phase === "gameOver" || !isAlive(g, pid)) return g;
  const n = g.call?.n ?? 0;
  const next: Simon = { ...g, lives: { ...g.lives, [pid]: 0 }, outOn: { ...g.outOn, [pid]: n } };
  const left = alive(next);
  if (left.length <= 1) return { ...next, phase: "gameOver", timer: Clock.stopped, winners: left };
  return next.phase === "call" && allIn(next, env.present) ? judge(next, env.now) : next;
};

export const nextAlarm = (g: Simon): number | null => (g.phase === "gameOver" ? null : Clock.alarmAt(g.timer));

/** Final places: winners first, then whoever lasted longest. `score` is calls survived. */
export const standings = (g: Simon): Array<{ pid: string; score: number; place: number }> => {
  const lasted = (pid: string) => (g.winners.includes(pid) ? Infinity : (g.outOn[pid] ?? Infinity) - 1);
  // Winners who fell together on the last call survived the one before it.
  const survived = (pid: string) => (pid in g.outOn ? g.outOn[pid] - 1 : (g.call?.n ?? 0));
  const rows = [...g.seated].sort((a, b) => lasted(b) - lasted(a));
  let place = 0;
  let prev: number | null = null;
  return rows.map((pid, i) => {
    const l = lasted(pid);
    if (l !== prev) place = i + 1;
    prev = l;
    return { pid, score: Math.max(0, survived(pid)), place };
  });
};
