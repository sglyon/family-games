// Subtle sounds on phones, each paired with a haptic. Games name the moment ("turn",
// "secret", ...) as a `{ kind: "phone", cue }` Cue, and this plays it with the House Band's
// instruments: a vibes chime, a rim click, a few Rhodes notes. Never music, never loud,
// and the phone's sound toggle (or a game marked `quietPhone`, like Simon Says) keeps it to buzzes only.
import { audio, buzz } from "./sound";
import { block, channels, clav, epiano, noiseBuffer, note, rim, shaker, vibes, type Out } from "./music/synth";

export type PhoneCue =
  | "turn" // it's you: up next, your guess, your clue
  | "nudge" // something to do: a new round, time to vote
  | "lockIn" // your answer went in
  | "secret" // your secret card or role just arrived (look, don't show)
  | "yay" // you got it
  | "oops" // missed, fooled, out
  | "buzzIn" // you buzzed in first (Buzzer Trivia)
  | "tick"; // a clock you're holding (Hot Potato)

const HAPTIC: Record<PhoneCue, number[]> = {
  turn: [100, 60, 100, 60, 300],
  nudge: [120, 80, 120],
  lockIn: [20],
  secret: [300],
  yay: [60, 40, 160],
  oops: [40, 60, 40],
  buzzIn: [80],
  tick: [12],
};

let out: Out | null = null;
let master: GainNode | null = null;
let level = 0.6;
let muted = false;

const studio = (): Out | null => {
  const ctx = audio();
  if (!ctx) return null;
  if (out) return out;
  master = ctx.createGain();
  master.gain.value = level ** 2 * 0.5;
  master.connect(ctx.destination);
  const still = ctx.createGain(); // no tape wobble on a phone
  still.gain.value = 0;
  const noRoom = ctx.createGain(); // no reverb either: a send to nowhere
  out = { ctx, noise: noiseBuffer(ctx), wow: still, vib: still, chan: channels(ctx, master, noRoom) };
  return out;
};

const SOUNDS: Record<PhoneCue, (o: Out, t: number) => void> = {
  turn: (o, t) => {
    vibes(o, t, note("G5"), 0.3, 0.6);
    vibes(o, t + 0.12, note("C6"), 0.6, 0.7);
  },
  nudge: (o, t) => vibes(o, t, note("E6"), 0.4, 0.45),
  lockIn: (o, t) => rim(o, t, 0.35, 0),
  secret: (o, t) => {
    epiano(o, t, note("D4"), 0.5, 0.35);
    epiano(o, t + 0.14, note("F4"), 0.5, 0.35);
    epiano(o, t + 0.28, note("A4"), 0.9, 0.4);
    shaker(o, t + 0.28, 0.4, 0);
  },
  yay: (o, t) => ["C5", "E5", "G5", "C6"].forEach((n, k) => vibes(o, t + k * 0.06, note(n), 0.5, 0.5)),
  oops: (o, t) => {
    clav(o, t, note("E4"), 0.12, 0.45, 0, 0);
    clav(o, t + 0.14, note("C4"), 0.25, 0.45, 0, 0);
  },
  buzzIn: (o, t) => {
    clav(o, t, note("A3"), 0.18, 0.6, 0, 0.6);
    clav(o, t, note("E4"), 0.18, 0.5, 0, 0.6);
  },
  tick: (o, t) => block(o, t, 0.4, true, 0),
};

/** Sounds on (level 0..1) or off. Buzzes still happen when sound is off. */
export const setPhoneSound = (lv: number, off: boolean) => {
  level = Math.max(0, Math.min(1, lv));
  muted = off || level === 0;
  if (master) master.gain.value = level ** 2 * 0.5;
};

/** Play a phone moment: its haptic always, its sound unless muted or `quiet`. */
export const playPhoneCue = (cue: PhoneCue, quiet = false) => {
  buzz(HAPTIC[cue]);
  if (muted || quiet) return;
  const o = studio();
  if (!o || (o.ctx as AudioContext).state !== "running") return;
  try {
    SOUNDS[cue](o, o.ctx.currentTime + 0.01);
  } catch { /* sound is a nicety */ }
};
