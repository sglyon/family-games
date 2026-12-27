// Freeze Dance: the rules, with no room in sight.
//
// The TV plays dance music. At a moment only the server knows, it stops dead. Everyone freezes
// and taps FREEZE on their phone. Whoever taps while the music is still playing moved too soon;
// the slowest to freeze (one of them, or the slowest few in a big room) were still dancing. Each
// song is a little shorter and a little faster than the last. Last dancer standing wins.
//
// Fair timing: the server picks the stop time and tells only the TV, ahead of time, so the TV
// cuts the music at that exact moment by its synced clock. Each tap carries the phone's own
// synced-clock time of the tap (`sentAt`), so a phone on slow Wi-Fi isn't judged late; the
// server trusts that time only within MAX_COMP of when the tap actually arrived.
//
// Kids without phones (guests on a grown-up's phone) dance on the honor system: the judge (the
// TV or the helper's phone) marks them out after each stop. In "judge" mode nobody taps at all.
//
// The game is an immutable value: every command returns the next Freeze.
import { refuse, refuseUnless, type Rng } from "../../kit";

export type Pace = "gentle" | "normal" | "fast";
export type Mode = "phones" | "judge";
/** How many of the slowest go out each stop. auto: one, or a fifth of a big room. */
export type Cut = "auto" | "one" | "few";

export interface Rules {
  /** phones: everyone with a phone taps FREEZE. judge: a grown-up watches and picks who's out. */
  readonly mode: Mode;
  readonly pace: Pace;
  /** How many of the slowest go out each stop: one, or a few (a fifth of the room) in a big room. */
  readonly cut: Cut;
  readonly lives: number;
  readonly readAloud: boolean;
}

export type Phase = "ready" | "dance" | "result" | "gameOver";

/** Why a stop cost you a life. */
export type Miss = "early" | "slow" | "judged";

export interface Song {
  readonly n: number; // 1-based
  /** Server-clock times: the music starts, stops dead, and the last moment a freeze counts. */
  readonly startAt: number;
  readonly stopAt: number;
  readonly windowMs: number;
  /** Playback speed of the music (rounds speed up). */
  readonly tempo: number;
  /** Which dance track (the client picks a song by this). */
  readonly track: number;
  /** When each phone player froze, on the server clock (latency compensated). */
  readonly taps: Readonly<Record<string, number>>;
  /** Every phone player froze before the stop: judge right at the stop, no need to wait. */
  readonly full: boolean;
}

export interface Freeze {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly seated: ReadonlyArray<string>;
  /** Lives at the start of the current song; `lives` is that minus this song's misses. */
  readonly before: Readonly<Record<string, number>>;
  readonly lives: Readonly<Record<string, number>>;
  readonly song: Song | null;
  /** Phase deadline (ready countdown, result pause); null when waiting on the judge. */
  readonly deadline: number | null;
  readonly misses: Readonly<Record<string, Miss>>;
  /** Nobody could be put out fairly (everyone moved): play the song again. */
  readonly redo: boolean;
  readonly outOn: Readonly<Record<string, number>>;
  readonly winners: ReadonlyArray<string>;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  readonly present: (pid: string) => boolean;
  /** A player without a phone (carried on someone else's): judged by the grown-up, not by taps. */
  readonly guest: (pid: string) => boolean;
}

export const MIN_PLAYERS = 2;
export const READY_MS = 4500;
/** The gap between the music starting and the state reaching the TV, so it starts on time. */
export const LEAD_MS = 400;
/** A tap's own clock is trusted this far before its arrival, and no further. */
export const MAX_COMP = 600;
/** Taps still in flight when the window shuts get this long to land. */
export const GRACE_MS = 350;
/** Judge mode: how long everyone holds the statue before the judge picks. */
export const HOLD_MS = 3000;
export const RESULT_MS = 3800;
export const CLEAN_MS = 2400;
export const MAX_SONGS = 40;
export const TRACKS = 4;

/** Song lengths (ms) by pace: shortest and longest for the first song, how fast both shrink,
 *  and the floor; plus how long you get to freeze, and its floor. */
export const PACE: Readonly<Record<Pace, { lo: number; hi: number; shrink: number; floLo: number; floHi: number; win: number; winFloor: number }>> = {
  gentle: { lo: 8000, hi: 17000, shrink: 0.9, floLo: 4000, floHi: 8500, win: 3000, winFloor: 2000 },
  normal: { lo: 6000, hi: 14000, shrink: 0.88, floLo: 3000, floHi: 6500, win: 2500, winFloor: 1600 },
  fast: { lo: 4500, hi: 10500, shrink: 0.86, floLo: 2500, floHi: 5000, win: 2000, winFloor: 1300 },
};

export const songLength = (pace: Pace, n: number, rng: Rng): number => {
  const p = PACE[pace];
  const k = p.shrink ** (n - 1);
  const lo = Math.max(p.floLo, p.lo * k), hi = Math.max(p.floHi, p.hi * k);
  return Math.round(lo + rng() * (hi - lo));
};
export const windowFor = (pace: Pace, n: number): number => Math.max(PACE[pace].winFloor, Math.round(PACE[pace].win * 0.96 ** (n - 1)));
export const tempoFor = (n: number): number => Math.min(1.3, 1 + 0.03 * (n - 1));

/** When a tap happened, on the server clock: the phone's own (synced) stamp, trusted only
 *  between MAX_COMP before arrival and arrival itself. No stamp: arrival. */
export const tapTime = (arrival: number, sentAt: number | undefined): number =>
  sentAt === undefined || !Number.isFinite(sentAt) ? arrival : Math.min(arrival, Math.max(arrival - MAX_COMP, sentAt));

export const alive = (g: Pick<Freeze, "seated" | "lives">): string[] => g.seated.filter((pid) => (g.lives[pid] ?? 0) > 0);
const startedAlive = (g: Freeze): string[] => g.seated.filter((pid) => (g.before[pid] ?? 0) > 0);

/** When the dance phase is over: the freeze window (plus grace), or the statue hold. */
export const endOf = (g: Freeze): number => {
  const s = g.song!;
  return g.rules.mode === "judge" ? s.stopAt + HOLD_MS : s.stopAt + s.windowMs + GRACE_MS;
};

/** Players whose freeze is judged by their tap: phone players still in, awake (or already tapped). */
export const tappers = (g: Freeze, env: Pick<Env, "present" | "guest">): string[] =>
  g.rules.mode === "judge" ? [] : startedAlive(g).filter((pid) => !env.guest(pid) && (env.present(pid) || pid in (g.song?.taps ?? {})));

/** Players the judge decides on: in judge mode everyone, otherwise the kids without phones. */
export const judged = (g: Freeze, guest: (pid: string) => boolean): string[] =>
  startedAlive(g).filter((pid) => g.rules.mode === "judge" || guest(pid));

// ---------- setting up ----------

export const start = (rules: Rules, seated: ReadonlyArray<string>, env: Pick<Env, "now">): Freeze => {
  refuseUnless(seated.length >= MIN_PLAYERS, `Freeze Dance needs at least ${MIN_PLAYERS} dancers`);
  const lives = Object.fromEntries(seated.map((pid) => [pid, rules.lives]));
  return {
    rules, phase: "ready", seated: [...seated], before: lives, lives, song: null,
    deadline: env.now + READY_MS, misses: {}, redo: false, outOn: {}, winners: [],
  };
};

const nextSong = (g: Freeze, env: Env): Freeze => {
  const prev = g.song;
  const n = g.redo && prev ? prev.n : (prev?.n ?? 0) + 1;
  const startAt = env.now + LEAD_MS;
  const track = prev && !g.redo ? (prev.track + 1) % TRACKS : (prev?.track ?? Math.floor(env.rng() * TRACKS));
  const song: Song = {
    n, startAt, stopAt: startAt + songLength(g.rules.pace, n, env.rng), windowMs: windowFor(g.rules.pace, n),
    tempo: tempoFor(n), track, taps: {}, full: false,
  };
  return { ...g, phase: "dance", song, before: g.lives, misses: {}, redo: false, deadline: null };
};

// ---------- judging ----------

/** How many of the slowest go out, with `n` tapping. "few" is always at least two, but never everyone. */
export const slowestOut = (n: number, cut: Cut): number => {
  const fifth = Math.floor(n / 5);
  return cut === "one" ? 1 : Math.max(1, cut === "auto" ? fifth : Math.min(n - 1, Math.max(2, fifth)));
};

/** Who goes out on this stop, by the taps: everyone who froze before the music stopped, everyone
 *  who never froze (or froze after the window), and the slowest of the rest (`slowestOut` of
 *  them). Pure, so it can be tested on its own. */
export const outsOf = (song: Pick<Song, "stopAt" | "windowMs" | "taps">, players: ReadonlyArray<string>, cut: Cut): Record<string, Miss> => {
  const misses: Record<string, Miss> = {};
  const closes = song.stopAt + song.windowMs;
  const ok: Array<[string, number]> = [];
  let never = 0;
  for (const pid of players) {
    const at = song.taps[pid];
    if (at === undefined || at > closes) { misses[pid] = "slow"; never++; }
    else if (at < song.stopAt) misses[pid] = "early";
    else ok.push([pid, at]);
  }
  const k = slowestOut(players.length, cut);
  ok.sort((a, b) => b[1] - a[1]); // slowest first
  const more = Math.max(0, k - never);
  // ties with the last one out go out with them
  const cutoff = more > 0 && ok.length ? ok[Math.min(more, ok.length) - 1][1] : Infinity;
  for (const [pid, at] of ok) if (at >= cutoff) misses[pid] = "slow";
  return misses;
};

/** Apply a set of misses to the lives at the start of the song. */
const withMisses = (g: Freeze, misses: Readonly<Record<string, Miss>>): Freeze => {
  const lives: Record<string, number> = { ...g.before };
  for (const pid of Object.keys(misses)) lives[pid] = Math.max(0, (lives[pid] ?? 0) - 1);
  return { ...g, misses, lives };
};

const fastest = (song: Song, players: ReadonlyArray<string>): string | null => {
  let best: string | null = null;
  for (const pid of players) {
    const at = song.taps[pid];
    if (at === undefined || at < song.stopAt || at > song.stopAt + song.windowMs) continue;
    if (best === null || at < song.taps[best]) best = pid;
  }
  return best;
};

/** Is the result waiting on a grown-up? Judge mode, or kids without phones still dancing. */
export const needsJudge = (g: Freeze, guest: (pid: string) => boolean): boolean => judged(g, guest).length > 0;

const judge = (g: Freeze, env: Env): Freeze => {
  const song = g.song!;
  const players = tappers(g, env);
  let next = withMisses(g, outsOf(song, players, g.rules.cut));
  if (alive(next).length === 0) {
    // Everyone would be out. Keep the fastest fair freeze in; if there wasn't one, nobody's out.
    const best = fastest(song, players);
    const misses = { ...next.misses };
    if (best) delete misses[best];
    next = best ? withMisses(next, misses) : { ...withMisses(next, {}), redo: true };
  }
  const wait = needsJudge(next, env.guest) ? null : env.now + (Object.keys(next.misses).length ? RESULT_MS : CLEAN_MS);
  return { ...next, phase: "result", deadline: wait };
};

/** Leave the result: knock out who's out, then the next song or the end. */
const settle = (g: Freeze, env: Env): Freeze => {
  const n = g.song?.n ?? 0;
  const fell = startedAlive(g).filter((pid) => (g.lives[pid] ?? 0) === 0);
  const outOn = { ...g.outOn, ...Object.fromEntries(fell.map((pid) => [pid, n])) };
  const left = alive(g);
  if (left.length === 0) return { ...g, outOn, phase: "gameOver", deadline: null, winners: fell }; // the judge put everyone out: they share it
  if (left.length === 1 || n >= MAX_SONGS) return { ...g, outOn, phase: "gameOver", deadline: null, winners: left };
  return nextSong({ ...g, outOn }, env);
};

const allIn = (g: Freeze, env: Pick<Env, "present" | "guest">): boolean => {
  const ps = tappers(g, env);
  return ps.length > 0 && ps.every((pid) => pid in g.song!.taps);
};

// ---------- commands ----------

export const tick = (g: Freeze, env: Env): Freeze => {
  switch (g.phase) {
    case "ready":
      return g.deadline !== null && env.now >= g.deadline ? nextSong(g, env) : g;
    case "dance": {
      const s = g.song!;
      const done = env.now >= endOf(g) || (env.now >= s.stopAt && allIn(g, env));
      return done ? judge(g, env) : g;
    }
    case "result":
      return g.deadline !== null && env.now >= g.deadline ? settle(g, env) : g;
    case "gameOver":
      return g;
  }
};

export const nextAlarm = (g: Freeze): number | null => {
  switch (g.phase) {
    case "ready":
    case "result":
      return g.deadline;
    case "dance":
      return g.song!.full ? g.song!.stopAt : endOf(g);
    case "gameOver":
      return null;
  }
};

/** A phone player taps FREEZE. `sentAt` is the phone's synced-clock time of the tap. */
export const freeze = (g: Freeze, pid: string, sentAt: number | undefined, env: Env): Freeze => {
  refuseUnless(g.seated.includes(pid), "You're in the next game");
  refuseUnless((g.before[pid] ?? 0) > 0, "You're out! Keep dancing anyway");
  refuseUnless(g.rules.mode === "phones", "No tapping this game: freeze like a statue!");
  refuseUnless(!env.guest(pid), "The judge is watching you: just freeze!");
  if (g.phase === "ready") refuse("Wait for the music!");
  if (g.phase !== "dance") return g; // a late double-tap: nothing to do
  const song = g.song!;
  if (pid in song.taps) return g; // first tap counts
  const at = tapTime(env.now, sentAt);
  const taps = { ...song.taps, [pid]: at };
  const next = { ...g, song: { ...song, taps } };
  if (!allIn(next, env)) return next;
  return env.now >= song.stopAt ? judge(next, env) : { ...next, song: { ...next.song, full: true } };
};

/** The judge marks a player out on this stop (or takes it back). */
export const mark = (g: Freeze, pid: string, env: Pick<Env, "now" | "guest">): Freeze => {
  refuseUnless(g.phase === "result", "Wait until the music stops");
  refuseUnless((g.before[pid] ?? 0) > 0, "They're already out");
  const misses: Record<string, Miss> = { ...g.misses };
  if (pid in misses) delete misses[pid];
  else misses[pid] = g.rules.mode === "judge" || env.guest(pid) ? "judged" : "slow";
  // The judge is on it now: wait for "Next song" instead of moving on by itself.
  return { ...withMisses(g, misses), redo: false, deadline: null };
};

/** The judge is done: on to the next song. */
export const next = (g: Freeze, env: Env): Freeze => {
  refuseUnless(g.phase === "result", "Wait until the music stops");
  return settle(g, env);
};

export const playAgain = (g: Freeze, seated: ReadonlyArray<string>, env: Pick<Env, "now">): Freeze => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  return start(g.rules, seated, env);
};

/** Someone left the room: they're out, and the game may be over. */
export const playerLeft = (g: Freeze, pid: string, env: Env): Freeze => {
  if (g.phase === "gameOver" || (g.before[pid] ?? 0) === 0) return g;
  const n = g.song?.n ?? 0;
  const misses = { ...g.misses };
  delete misses[pid];
  const next: Freeze = { ...g, before: { ...g.before, [pid]: 0 }, lives: { ...g.lives, [pid]: 0 }, misses, outOn: { ...g.outOn, [pid]: n } };
  const still = startedAlive(next);
  if (still.length <= 1) return { ...next, phase: "gameOver", deadline: null, winners: still };
  return next.phase === "dance" && env.now >= next.song!.stopAt && allIn(next, env) ? judge(next, env) : next;
};

/** How fast each fair freeze was (ms after the stop), fastest first. */
export const reactions = (g: Freeze): Array<{ pid: string; ms: number }> => {
  const s = g.song;
  if (!s) return [];
  return Object.entries(s.taps)
    .filter(([pid, at]) => at >= s.stopAt && !(pid in g.misses))
    .map(([pid, at]) => ({ pid, ms: Math.round(at - s.stopAt) }))
    .sort((a, b) => a.ms - b.ms);
};

/** Final places: winners first, then whoever lasted longest. `score` is songs survived. */
export const standings = (g: Freeze): Array<{ pid: string; score: number; place: number }> => {
  const lasted = (pid: string) => (g.winners.includes(pid) ? Infinity : (g.outOn[pid] ?? Infinity) - 1);
  const survived = (pid: string) => (pid in g.outOn ? g.outOn[pid] - 1 : (g.song?.n ?? 0));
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
