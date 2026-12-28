// Hot Potato: the rules, with no room in sight.
//
// A sizzling potato sits on one phone at a time. Whoever holds it does a tiny task to get rid of
// it: tap the picture that fits the round's category ("Tap an animal!"), or say one out loud and
// tap "I said it!". Then they throw it, to anyone they like or to the next player. Somewhere in
// the round a hidden fuse runs out and the potato pops on whoever is holding it. The fuse is
// never shown, only how hot it's getting.
//
// Two ways to play: "rounds" (everyone stays in; fewest pops after the last round wins) and "out"
// (a pop knocks you out; last one standing wins).
//
// Players without a phone: the potato can land on a guest. Their carrier's phone shows the task
// for them without switching seats, because acting for anyone on the same device is allowed.
//
// The game is an immutable value: every command returns the next Potato.
import { type Seen, remember, freshFirst, Clock, pickOne, refuse, refuseUnless, shuffle, type Rng } from "../../kit";
import { PICTURES, SAY, pictureById, type Thing } from "./deck";

export type Mode = "rounds" | "out";
export type FuseLength = "short" | "medium" | "long";
export type TaskMix = "pictures" | "say" | "mix";
export type PassTo = "anyone" | "next";

export interface Rules {
  readonly mode: Mode;
  /** Rounds to play in "rounds" mode. */
  readonly rounds: number;
  readonly fuse: FuseLength;
  readonly tasks: TaskMix;
  readonly pass: PassTo;
  /** Allow the grown-up say-it prompts (US states, cereals, countries). */
  readonly hard: boolean;
  readonly readAloud: boolean;
}

export type Phase = "ready" | "live" | "boom" | "gameOver";

export interface Round {
  readonly n: number; // 1-based
  readonly kind: "tap" | "say";
  /** A picture category id (tap) or a say prompt id (say). */
  readonly cat: string;
}

export type Task =
  | { readonly kind: "tap"; readonly tiles: ReadonlyArray<Thing>; readonly right: number; readonly wrong: ReadonlyArray<number> }
  | { readonly kind: "say"; readonly armsAt: number; readonly ready: boolean };

export interface Fuse {
  readonly len: number;
  readonly timer: Clock.Timer;
}

export interface Potato {
  readonly rules: Rules;
  readonly phase: Phase;
  /** Who started this game, in join order. Late joiners wait for the next one. */
  readonly seated: ReadonlyArray<string>;
  /** Knocked out ("out" mode) or gone from the room. */
  readonly out: ReadonlyArray<string>;
  readonly burns: Readonly<Record<string, number>>;
  readonly passes: Readonly<Record<string, number>>;
  readonly round: Round | null;
  readonly holder: string | null;
  /** Who threw it to the holder (null at the start of a round). */
  readonly from: string | null;
  readonly task: Task | null;
  /** The holder did their task and may throw now. */
  readonly armed: boolean;
  /** After a wrong tap, tiles are locked until this server time. */
  readonly lockedUntil: number | null;
  /** The ready countdown and the pause after a pop. */
  readonly timer: Clock.Timer;
  /** The hidden fuse of the live round. */
  readonly fuse: Fuse;
  /** How hot it is (0 off, 1 to 3), as of the last tick. Views read it; the fuse stays secret. */
  readonly heat: number;
  /** Throws so far this round. */
  readonly throws: number;
  /** Who the last pop landed on. */
  readonly popped: string | null;
  /** Categories and prompts already played in this room, longest ago first. */
  readonly used: ReadonlyArray<string>;
  /** Things already shown as the right tile this round (keeps answers fresh). */
  readonly shown: ReadonlyArray<string>;
  readonly winners: ReadonlyArray<string>;
}

export interface Env {
  readonly now: number;
  readonly rng: Rng;
  /** Is this player's phone (or their carrier's) awake? */
  readonly present: (pid: string) => boolean;
  /** The phone a player plays on: themselves, or their carrier for a guest. */
  readonly deviceOf: (pid: string) => string;
}

export const MIN_PLAYERS = 2;
export const READY_MS = 4500;
export const POP_MS = 5000;
/** How long the tiles stay locked after a wrong tap. */
export const WRONG_MS = 1000;
/** A say-it holder has to hold the potato at least this long (time to actually say something). */
export const SAY_MS = 1200;
export const TILES = 4;

/** Fuse lengths by option: the shortest and longest a round's hidden fuse can be. */
export const FUSE: Readonly<Record<FuseLength, { min: number; max: number }>> = {
  short: { min: 12_000, max: 25_000 },
  medium: { min: 20_000, max: 40_000 },
  long: { min: 30_000, max: 60_000 },
};

/** Heat steps by how much of the fuse has burned: 1 warm, 2 hot, 3 about to pop. */
export const HEAT_AT: ReadonlyArray<number> = [0.45, 0.78];

// ---------- who's in ----------

export const active = (g: Pick<Potato, "seated" | "out">): string[] => g.seated.filter((pid) => !g.out.includes(pid));

const isActive = (g: Potato, pid: string) => g.seated.includes(pid) && !g.out.includes(pid);

/** Active players after `pid` in seat order, wrapping (pid itself last if active). */
const after = (g: Potato, pid: string): string[] => {
  const i = g.seated.indexOf(pid);
  const ring = [...g.seated.slice(i + 1), ...g.seated.slice(0, i + 1)];
  return ring.filter((p) => isActive(g, p));
};

/** Prefer players whose phones are awake; fall back to anyone active. */
const awake = (ids: ReadonlyArray<string>, env: Pick<Env, "present">): string[] => {
  const on = ids.filter(env.present);
  return on.length ? on : [...ids];
};

/** Who the holder may throw to: anyone active but themselves, and not straight back to whoever threw it. */
export const targets = (g: Potato, env: Pick<Env, "present">): string[] => {
  if (!g.holder) return [];
  const others = active(g).filter((pid) => pid !== g.holder);
  const fair = others.length > 1 ? others.filter((pid) => pid !== g.from) : others;
  return awake(fair, env);
};

/** The next player round the circle (skipping sleeping phones when someone else is awake). */
export const nextPlayer = (g: Potato, from: string, env: Pick<Env, "present">): string | null => {
  const ring = after(g, from).filter((pid) => pid !== from);
  return awake(ring, env)[0] ?? null;
};

// ---------- heat ----------

/** Whole ms left on the fuse when heat step x is reached. */
const heatLeft = (len: number, x: number) => Math.floor(len * (1 - x));

/** How hot the potato is at `now`: 0 when nothing is burning, 1 to 3 while it is. */
export const heatAt = (g: Pick<Potato, "phase" | "fuse">, now: number): number => {
  if (g.phase !== "live") return 0;
  const left = Clock.remaining(g.fuse.timer, now);
  if (left === null) return 0;
  // Same arithmetic as heatAlarm, so the alarm for a step always finds the step reached.
  return 1 + HEAT_AT.filter((x) => left <= heatLeft(g.fuse.len, x)).length;
};

/** The server time the heat next goes up, while the fuse burns. */
const heatAlarm = (g: Potato): number | null => {
  const d = Clock.alarmAt(g.fuse.timer);
  const x = HEAT_AT[g.heat - 1];
  return d === null || x === undefined ? null : d - heatLeft(g.fuse.len, x);
};

// ---------- setting up a round ----------

const roundKind = (rules: Rules, n: number): "tap" | "say" =>
  rules.tasks === "pictures" ? "tap" : rules.tasks === "say" ? "say" : n % 2 === 1 ? "tap" : "say";

/** A category or prompt for the next round: one not played yet when possible, else the longest ago. */
export const nextRound = (rules: Rules, n: number, used: ReadonlyArray<string>, rng: Rng): Round => {
  const kind = roundKind(rules, n);
  const pool = kind === "tap" ? PICTURES.map((c) => c.id) : SAY.filter((p) => rules.hard || !p.big).map((p) => p.id);
  return { n, kind, cat: freshFirst(pool, (id) => `${kind}:${id}`, used, rng)[0] };
};

/** Four tiles: one thing in the category, three from other categories. */
export const dealTiles = (cat: string, shown: ReadonlyArray<string>, rng: Rng): { tiles: Thing[]; right: number } => {
  const c = pictureById(cat);
  if (!c) throw new Error(`no picture category ${cat}`);
  const unseen = c.things.filter((x) => !shown.includes(x.text));
  const answer = pickOne(unseen.length ? unseen : c.things, rng);
  const others = shuffle(PICTURES.filter((o) => o.id !== cat), rng).slice(0, TILES - 1).map((o) => pickOne(o.things, rng));
  const tiles = shuffle([answer, ...others], rng);
  return { tiles, right: tiles.indexOf(answer) };
};

/** Hand the potato to someone with a fresh task. */
const handTo = (g: Potato, pid: string, from: string | null, env: Pick<Env, "now" | "rng">): Potato => {
  const r = g.round!;
  if (r.kind === "say") return { ...g, holder: pid, from, task: { kind: "say", armsAt: env.now + SAY_MS, ready: false }, armed: false, lockedUntil: null };
  const { tiles, right } = dealTiles(r.cat, g.shown, env.rng);
  return {
    ...g, holder: pid, from, task: { kind: "tap", tiles, right, wrong: [] }, armed: false, lockedUntil: null,
    shown: [...g.shown, tiles[right].text],
  };
};

const fuseFor = (rules: Rules, rng: Rng): number => {
  const f = FUSE[rules.fuse];
  return Math.round(f.min + rng() * (f.max - f.min));
};

/** The countdown before a round: the TV shows the category. */
const ready = (g: Potato, env: Env): Potato => {
  const round = nextRound(g.rules, (g.round?.n ?? 0) + 1, g.used, env.rng);
  return {
    ...g, phase: "ready", round, holder: null, from: null, task: null, armed: false, lockedUntil: null,
    timer: Clock.running(env.now, READY_MS), fuse: { len: 0, timer: Clock.stopped }, heat: 0, throws: 0, shown: [],
    used: remember(g.used, [`${round.kind}:${round.cat}`]),
  };
};

/** Light the fuse and give the potato to whoever starts: whoever popped last, else someone at random. */
const light = (g: Potato, env: Env): Potato => {
  const ids = active(g);
  const starter = g.popped && isActive(g, g.popped) ? g.popped : g.popped ? nextPlayer(g, g.popped, env) : pickOne(awake(ids, env), env.rng);
  const len = fuseFor(g.rules, env.rng);
  const lit: Potato = { ...g, phase: "live", timer: Clock.stopped, fuse: { len, timer: Clock.running(env.now, len) }, heat: 1 };
  return handTo(lit, starter ?? ids[0], null, env);
};

const begin = (rules: Rules, seated: ReadonlyArray<string>, env: Env, used: Seen): Potato =>
  ready(
    {
      rules, phase: "ready", seated: [...seated], out: [],
      burns: Object.fromEntries(seated.map((pid) => [pid, 0])),
      passes: Object.fromEntries(seated.map((pid) => [pid, 0])),
      round: null, holder: null, from: null, task: null, armed: false, lockedUntil: null,
      timer: Clock.stopped, fuse: { len: 0, timer: Clock.stopped }, heat: 0, throws: 0, popped: null, used, shown: [], winners: [],
    },
    env,
  );

export const start = (rules: Rules, seated: ReadonlyArray<string>, env: Env, seen: Seen = []): Potato => {
  refuseUnless(seated.length >= MIN_PLAYERS, `Hot Potato needs at least ${MIN_PLAYERS} players`);
  return begin(rules, seated, env, seen);
};

// ---------- the pop ----------

/** Fewest pops win ("rounds"); the last one standing wins ("out"). */
const winnersOf = (g: Potato): string[] => {
  if (g.rules.mode === "out") return active(g);
  const here = g.seated.filter((pid) => !g.out.includes(pid));
  const pool = here.length ? here : [...g.seated];
  const least = Math.min(...pool.map((pid) => g.burns[pid] ?? 0));
  return pool.filter((pid) => (g.burns[pid] ?? 0) === least);
};

const over = (g: Potato): Potato => ({
  ...g, phase: "gameOver", timer: Clock.stopped, fuse: { len: g.fuse.len, timer: Clock.stopped }, heat: 0,
  holder: null, task: null, armed: false, lockedUntil: null, winners: winnersOf(g),
});

const pop = (g: Potato, now: number): Potato => {
  const who = g.holder!;
  const burns = { ...g.burns, [who]: (g.burns[who] ?? 0) + 1 };
  const out = g.rules.mode === "out" ? [...g.out, who] : g.out;
  return {
    ...g, phase: "boom", burns, out, popped: who, task: null, armed: false, lockedUntil: null,
    fuse: { len: g.fuse.len, timer: Clock.stopped }, heat: 0, timer: Clock.running(now, POP_MS),
  };
};

const finished = (g: Potato): boolean =>
  active(g).length < MIN_PLAYERS || (g.rules.mode === "rounds" && (g.round?.n ?? 0) >= g.rules.rounds);

// ---------- commands ----------

/** Apply expired clocks: the countdown lights the fuse, the fuse pops, the pause after a pop moves on. */
export const tick = (g: Potato, env: Env): Potato => {
  switch (g.phase) {
    case "ready":
      return Clock.expired(g.timer, env.now) ? light(g, env) : g;
    case "live": {
      if (Clock.expired(g.fuse.timer, env.now)) return pop(g, env.now);
      let next = g;
      // A wrong-tap lock that has run out, so views stop showing it.
      if (next.lockedUntil !== null && env.now >= next.lockedUntil) next = { ...next, lockedUntil: null };
      // The say-it button wakes up.
      const t = next.task;
      if (t?.kind === "say" && !t.ready && env.now >= t.armsAt && !Clock.isPaused(next.fuse.timer)) next = { ...next, task: { ...t, ready: true } };
      const heat = heatAt(next, env.now);
      if (heat > next.heat) next = { ...next, heat };
      return next;
    }
    case "boom":
      if (!Clock.expired(g.timer, env.now)) return g;
      return finished(g) ? over(g) : ready(g, env);
    case "gameOver":
      return g;
  }
};

/** Can this player act for the holder? The holder, or anyone on the holder's phone. */
export const handles = (g: Potato, pid: string, env: Pick<Env, "deviceOf">): boolean =>
  g.holder !== null && env.deviceOf(pid) === env.deviceOf(g.holder);

const holding = (g: Potato, pid: string, env: Env) => {
  refuseUnless(g.seated.includes(pid) || handles(g, pid, env), "You're in the next game");
  if (g.phase === "ready") refuse("Wait for the potato!");
  refuseUnless(g.phase === "live", "Too late!");
  refuseUnless(!Clock.isPaused(g.fuse.timer), "The game is paused");
  refuseUnless(handles(g, pid, env), "You don't have the potato");
};

/** Throw it on: to `to`, or (null) to a surprise player. In "next" mode, always to the next player. */
const throwTo = (g: Potato, to: string | null, env: Env): Potato => {
  const old = g.holder!;
  const options = targets(g, env);
  let target: string | null;
  if (g.rules.pass === "next") target = nextPlayer(g, old, env);
  else if (to === null) target = pickOne(options, env.rng) ?? null;
  else {
    refuseUnless(isActive(g, to) && to !== old, "Throw it to someone who's playing");
    refuseUnless(options.includes(to) || !options.length, "Not straight back! Pick someone else");
    target = to;
  }
  if (!target) return g;
  const thrown = { ...g, throws: g.throws + 1, passes: { ...g.passes, [old]: (g.passes[old] ?? 0) + 1 } };
  return handTo(thrown, target, old, env);
};

/** The holder taps tile i. Right: they can throw (or it flies to the next player). Wrong: locked a moment. */
export const tapTile = (g: Potato, pid: string, i: number, env: Env): Potato => {
  holding(g, pid, env);
  const task = g.task;
  refuseUnless(task?.kind === "tap", "This round you say one out loud");
  if (g.armed) return g;
  if (g.lockedUntil !== null && env.now < g.lockedUntil) refuse("Hot hands! Wait a second");
  refuseUnless(Number.isInteger(i) && i >= 0 && i < task.tiles.length, "Tap one of the pictures");
  if (i !== task.right) {
    return { ...g, task: { ...task, wrong: task.wrong.includes(i) ? task.wrong : [...task.wrong, i] }, lockedUntil: env.now + WRONG_MS };
  }
  const done = { ...g, armed: true, lockedUntil: null };
  return g.rules.pass === "next" ? throwTo(done, null, env) : done;
};

/** The holder said one out loud. */
export const said = (g: Potato, pid: string, env: Env): Potato => {
  holding(g, pid, env);
  const task = g.task;
  refuseUnless(task?.kind === "say", "This round you tap a picture");
  if (g.armed) return g;
  refuseUnless(task.ready || env.now >= task.armsAt, "Say it out loud first!");
  const done = { ...g, armed: true };
  return g.rules.pass === "next" ? throwTo(done, null, env) : done;
};

export const throwPotato = (g: Potato, pid: string, to: string | null, env: Env): Potato => {
  holding(g, pid, env);
  refuseUnless(g.armed, g.task?.kind === "say" ? "Say one first!" : "Tap the right picture first!");
  return throwTo(g, to, env);
};

export const togglePause = (g: Potato, now: number): Potato => {
  refuseUnless(g.phase !== "gameOver", "The game is over");
  if (g.phase === "live") return { ...g, fuse: { ...g.fuse, timer: Clock.togglePause(g.fuse.timer, now) } };
  return { ...g, timer: Clock.togglePause(g.timer, now) };
};

export const isPaused = (g: Potato): boolean => (g.phase === "live" ? Clock.isPaused(g.fuse.timer) : Clock.isPaused(g.timer));

export const playAgain = (g: Potato, seated: ReadonlyArray<string>, env: Env): Potato => {
  refuseUnless(g.phase === "gameOver", "The game isn't over yet");
  return start(g.rules, seated, env, g.used);
};

/** Someone left the room: they're out, and if they held the potato it jumps to the next player. */
export const playerLeft = (g: Potato, pid: string, env: Env): Potato => {
  if (g.phase === "gameOver" || !isActive(g, pid)) return g;
  const next = nextPlayer(g, pid, env);
  const left: Potato = { ...g, out: [...g.out, pid], from: g.from === pid ? null : g.from };
  if (active(left).length < MIN_PLAYERS) return over(left);
  if (left.phase === "live" && left.holder === pid && next) return handTo(left, next, null, env);
  return left;
};

export const nextAlarm = (g: Potato): number | null => {
  switch (g.phase) {
    case "ready":
    case "boom":
      return Clock.alarmAt(g.timer);
    case "live": {
      const fuse = Clock.alarmAt(g.fuse.timer);
      if (fuse === null) return null; // paused
      const say = g.task?.kind === "say" && !g.task.ready ? g.task.armsAt : null;
      return Clock.earliest(fuse, g.lockedUntil, say, heatAlarm(g));
    }
    case "gameOver":
      return null;
  }
};

/** Final places: fewest pops first ("rounds") or last out first ("out"); more throws breaks a tie. */
export const standings = (g: Potato): Array<{ pid: string; score: number; place: number }> => {
  const outAt = (pid: string) => (g.out.includes(pid) ? g.out.indexOf(pid) : Infinity);
  const key = (pid: string) => (g.rules.mode === "out" ? [-outAt(pid), g.burns[pid] ?? 0] : [g.burns[pid] ?? 0, 0]);
  const rows = [...g.seated].sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    return ka[0] - kb[0] || ka[1] - kb[1] || (g.passes[b] ?? 0) - (g.passes[a] ?? 0);
  });
  let place = 0;
  let prev = "";
  return rows.map((pid, i) => {
    const k = key(pid).join();
    if (k !== prev) place = i + 1;
    prev = k;
    return { pid, score: g.burns[pid] ?? 0, place };
  });
};
