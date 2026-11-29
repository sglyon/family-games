// The songbook: looping beds (lobby, thinking, countdown, night) and one-shot stings.
// A track is a chord chart plus a `step` function called on every 16th note; it decides
// what the band plays on that step. Countdown tracks read `i` (0 calm → 1 nearly out of time).
import {
  bass, block, brass, brush, clav, conga, crash, cricket, epiano, hat, kick, note, notes, organ, pad, riser, rim, ride,
  shaker, snap, snare, timpani, vibes, type Out,
} from "./synth";

export interface Chord { readonly root: number; readonly v: ReadonlyArray<number>; readonly seventh: 10 | 11 }
export interface Step {
  readonly t: number; // when this 16th sounds (swing applied)
  readonly s: number; // 0..15 within the bar
  readonly bar: number; // bar within the loop
  readonly loop: number; // how many times the loop has come round
  readonly spb: number; // seconds per 16th
  readonly chord: Chord; // chord sounding on this step
  readonly i: number; // countdown intensity, 0..1
  readonly rnd: () => number;
}
export type Slot = "lobby" | "think" | "tense" | "night";
export interface Track {
  readonly id: string;
  readonly name: string;
  readonly slot: Slot;
  readonly blurb: string;
  readonly bpm: number;
  readonly passes?: number; // chart passes per loop (2 when a tune plays every other time round)
  readonly swing8?: number; // fraction of an 8th the off-beat 8ths are late (0.33 ≈ triplet swing)
  readonly swing16?: number; // same for off-beat 16ths (funk lilt)
  readonly chart: ReadonlyArray<Chord | readonly [Chord, Chord]>; // one entry per bar, or two halves
  step(o: Out, x: Step): void;
}
export type StingSlot = "reveal" | "fanfare";
export interface Sting { readonly id: string; readonly name: string; readonly slot: StingSlot; readonly blurb: string; play(o: Out, t: number): number }

/** "Fmaj9: F2 | A3 C4 E4 G4" style chord. */
const ch = (root: string, voicing: string, seventh: 10 | 11 = 10): Chord => ({ root: note(root), v: notes(voicing), seventh });
const at = (x: Step, ...steps: number[]) => steps.includes(x.s);
const len = (x: Step, n: number) => x.spb * n;
const chordAll = (o: Out, x: Step, play: (m: number, k: number) => void) => x.chord.v.forEach((m, k) => play(m, k));
const spread = (k: number, n: number) => (n <= 1 ? 0 : -0.35 + (0.7 * k) / (n - 1));

type Line = ReadonlyArray<readonly [bar: number, step: number, note: string, steps: number]>;
const melody = (o: Out, x: Step, line: Line, play: (m: number, d: number) => void) => {
  for (const [b, s, n, d] of line) if (b === x.bar && s === x.s) play(note(n), len(x, d));
};

// ---------- LOBBY ----------

const F9 = ch("F2", "A3 C4 E4 G4", 11), Gm9 = ch("G2", "Bb3 D4 F4 A4"), C13 = ch("C2", "Bb3 D4 E4 A4");
const Am9 = ch("A2", "G3 B3 C4 E4"), D7b9 = ch("D2", "F#3 A3 C4 Eb4");

const shagMelody: Line = [
  [0, 0, "C5", 4], [0, 4, "A4", 2], [0, 6, "G4", 2], [0, 8, "A4", 7],
  [1, 6, "C5", 2], [1, 8, "E5", 4], [1, 12, "D5", 4],
  [2, 0, "D5", 6], [2, 6, "Bb4", 2], [2, 8, "A4", 4], [2, 12, "F4", 4],
  [3, 0, "G4", 4], [3, 4, "A4", 2], [3, 6, "Bb4", 2], [3, 8, "A4", 7],
  [4, 0, "E5", 4], [4, 4, "C5", 2], [4, 6, "B4", 2], [4, 8, "C5", 4], [4, 12, "Eb5", 4],
  [5, 0, "D5", 8], [5, 8, "Bb4", 4], [5, 12, "A4", 4],
  [6, 0, "G4", 4], [6, 4, "Bb4", 4], [6, 8, "E5", 4], [6, 12, "D5", 4],
  [7, 0, "C5", 10],
];

const shagCarpet: Track = {
  id: "shag", name: "Shag Carpet", slot: "lobby", bpm: 100, swing8: 0.06, passes: 2,
  blurb: "Lounge bossa nova. Rhodes, cross-stick, shaker, and a vibes tune every other time round.",
  chart: [F9, F9, Gm9, C13, [Am9, D7b9], Gm9, [Gm9, C13], [F9, C13]],
  step(o, x) {
    const c = x.chord, fifth = c.root + 7;
    // bossa bass: root (long), fifth on the and of 2, again in the second half
    if (at(x, 0, 8)) bass(o, x.t, c.root, len(x, 5.5), 0.7, 0.25);
    if (at(x, 6, 14)) bass(o, x.t, fifth > 50 ? fifth - 12 : fifth, len(x, 1.8), 0.55, 0.25);
    if (at(x, 0, 6, 8, 14)) kick(o, x.t, at(x, 0, 8) ? 0.32 : 0.18);
    // comping, a two-bar bossa figure
    const comp = x.bar % 2 === 0 ? [0, 3, 6, 10, 12] : [2, 6, 8, 11, 14];
    if (comp.includes(x.s)) chordAll(o, x, (m, k) => epiano(o, x.t + k * 0.004, m, len(x, x.s === 0 || x.s === 8 ? 3 : 1.6), 0.38, spread(k, 4) * 0.6, 0.25));
    const clave = x.bar % 2 === 0 ? [0, 6, 12] : [4, 10];
    if (clave.includes(x.s)) rim(o, x.t, 0.4);
    if (x.s % 2 === 0) shaker(o, x.t, x.s % 4 === 2 ? 0.55 : 0.3);
    if (x.loop % 2 === 1) melody(o, x, shagMelody, (m, d) => vibes(o, x.t, m, d, 0.42, 0.25));
  },
};

const Em9 = ch("E2", "G3 B3 D4 F#4"), A13 = ch("A2", "G3 B3 C#4 F#4"), Cmaj9 = ch("C2", "E3 G3 B3 D4", 11), B7s9 = ch("B1", "A3 D#4 D5", 10);

const stationWagon: Track = {
  id: "wagon", name: "Station Wagon", slot: "lobby", bpm: 96, swing16: 0.14,
  blurb: "Easy Sunday funk. Muted clav, a bouncing bass, ghost notes on the snare.",
  chart: [Em9, A13, Em9, A13, Cmaj9, B7s9, Em9, A13],
  step(o, x) {
    const c = x.chord, r = c.root, b7 = c.seventh;
    const line: Record<number, [number, number, number]> = {
      0: [0, 2, 0.75], 3: [12, 0.7, 0.5], 6: [0, 0.9, 0.55], 7: [b7 - 12, 0.9, 0.5], 8: [0, 1.6, 0.65],
      10: [7, 0.9, 0.5], 11: [b7, 0.9, 0.5], 14: [12, 0.6, 0.45], 15: [7, 0.6, 0.4],
    };
    const n = line[x.s];
    if (n && !(x.bar % 4 === 3 && x.s >= 14)) bass(o, x.t, r + n[0], len(x, n[1]), n[2], 0.6);
    if (x.bar % 4 === 3 && at(x, 14, 15)) bass(o, x.t, r + (x.s === 14 ? 3 : 4), len(x, 0.8), 0.5, 0.6); // pickup
    // clav: the top two notes of the voicing, chopped
    if (at(x, 0, 2, 3, 6, 8, 10, 11, 14)) {
      const vel = at(x, 2, 10) ? 0.55 : 0.32;
      c.v.slice(-2).forEach((m, k) => clav(o, x.t, m, len(x, 0.55), vel, k ? 0.35 : 0.2, 0.35));
    }
    if (x.s === 0 && x.bar % 2 === 0) chordAll(o, x, (m, k) => epiano(o, x.t, m, len(x, 14), 0.25, spread(k, 4) * -0.6, 0.3));
    if (at(x, 0, 7, 10)) kick(o, x.t, x.s === 0 ? 0.42 : 0.3);
    if (at(x, 4, 12)) snare(o, x.t, 0.38);
    if (at(x, 9, 15)) snare(o, x.t, 0.08);
    hat(o, x.t, [0.4, 0.15, 0.28, 0.15][x.s % 4], x.bar % 4 === 3 && x.s === 14);
  },
};

const BbM7 = ch("Bb1", "A3 D4 F4", 11), G7 = ch("G2", "F3 B3 E4"), Cm7 = ch("C2", "Bb3 Eb4 G4"), F7 = ch("F2", "A3 Eb4 G4");
const Dm7 = ch("D2", "C4 F4 A4"), Bb6 = ch("Bb1", "G3 D4 F4"), Bb7 = ch("Bb1", "Ab3 D4 F4"), EbM7 = ch("Eb2", "G3 D4 Bb3", 11), Ebm6 = ch("Eb2", "Gb3 C4 Bb3");

const wheelMelody: Line = [
  [0, 0, "D5", 2], [0, 2, "F5", 2], [0, 4, "G5", 2], [0, 6, "F5", 2], [0, 8, "B4", 2], [0, 10, "D5", 2], [0, 12, "F5", 4],
  [1, 0, "Eb5", 2], [1, 2, "G5", 2], [1, 4, "F5", 2], [1, 6, "Eb5", 2], [1, 8, "D5", 2], [1, 10, "C5", 2], [1, 12, "A4", 4],
  [2, 0, "F5", 4], [2, 4, "D5", 2], [2, 6, "F5", 2], [2, 8, "G5", 2], [2, 10, "F5", 2], [2, 12, "D5", 2], [2, 14, "B4", 2],
  [3, 0, "C5", 4], [3, 4, "Eb5", 2], [3, 6, "G5", 2], [3, 8, "F5", 8],
];

const prizeWheel: Track = {
  id: "wheel", name: "Prize Wheel", slot: "lobby", bpm: 124, swing8: 0.33, passes: 2,
  blurb: "Bright game-show swing. Walking bass, combo organ, ride cymbal, a vibes hook.",
  chart: [[BbM7, G7], [Cm7, F7], [Dm7, G7], [Cm7, F7], [Bb6, Bb7], [EbM7, Ebm6], [Dm7, G7], [Cm7, F7]],
  step(o, x) {
    const c = x.chord;
    // walking quarters: root, then a chromatic approach into the next chord
    if (x.s % 4 === 0) {
      const beat = x.s / 4;
      const m = beat % 2 === 0 ? c.root : c.root + (beat === 1 ? 7 : 4) - (x.rnd() < 0.4 ? 1 : 0);
      bass(o, x.t, m > 50 ? m - 12 : m, len(x, 3.4), 0.6, 0.2);
    }
    if (at(x, 0, 6)) chordAll(o, x, (m, k) => organ(o, x.t, m, len(x, x.s === 0 ? 3 : 1.6), 0.55, spread(k, 3) * 0.5));
    if (at(x, 0, 4, 6, 8, 12, 14)) ride(o, x.t, at(x, 4, 12) ? 0.6 : 0.4);
    if (at(x, 4, 12)) hat(o, x.t, 0.25, false, 0.1);
    if (x.s % 4 === 0) kick(o, x.t, 0.12);
    if (x.rnd() < 0.05 && x.s % 2 === 0) snare(o, x.t, 0.12);
    if (x.loop % 2 === 0) melody(o, x, wheelMelody, (m, d) => vibes(o, x.t, m, d, 0.45, 0.2));
  },
};

// ---------- THINKING ----------

const DM9 = ch("D2", "F#3 A3 C#4 E4", 11), Bm9 = ch("B1", "A3 C#4 D4 F#4"), Em9b = ch("E2", "G3 B3 D4 F#4"), A9s = ch("A1", "G3 B3 D4 E4"), A13b = ch("A1", "G3 B3 C#4 F#4");

const pencilTap: Track = {
  id: "pencil", name: "Pencil Tap", slot: "think", bpm: 84, swing8: 0.12,
  blurb: "Light and patient. Vibes arpeggios, soft bass, a shaker. Leaves room to think.",
  chart: [DM9, Bm9, Em9b, A9s, DM9, Bm9, Em9b, A13b],
  step(o, x) {
    const c = x.chord;
    if (at(x, 0)) bass(o, x.t, c.root, len(x, 7.5), 0.55, 0.1);
    if (at(x, 8)) bass(o, x.t, c.root + 7, len(x, 7.5), 0.45, 0.1);
    const arp = [0, 6, 10, 14];
    const k = arp.indexOf(x.s);
    if (k >= 0) vibes(o, x.t, c.v[(k + x.bar) % c.v.length] + 12, len(x, 4), k === 0 ? 0.4 : 0.28, k % 2 ? 0.3 : -0.1);
    if (x.s === 0) chordAll(o, x, (m, kk) => epiano(o, x.t + kk * 0.01, m, len(x, 15), 0.2, spread(kk, 4) * 0.5, 0.2));
    if (x.s % 4 === 2) shaker(o, x.t, 0.3);
    if (at(x, 4, 12)) rim(o, x.t, 0.18);
  },
};

const CM9 = ch("C2", "E3 G3 B3 D4", 11), Am9b = ch("A1", "G3 B3 C4 E4"), FM9 = ch("F2", "A3 C4 E4 G4", 11), G13s = ch("G1", "F3 A3 C4 E4");
const Em9c = ch("E2", "F#3 G3 B3 D4"), Dm9 = ch("D2", "F3 A3 C4 E4"), G13 = ch("G1", "F3 A3 B3 E4");

const lavaLamp: Track = {
  id: "lava", name: "Lava Lamp", slot: "think", bpm: 72,
  blurb: "Slow and warm. Tremolo Rhodes over a soft string pad, brushes, the odd vibes bell.",
  chart: [CM9, Am9b, FM9, G13s, Em9c, Am9b, Dm9, G13],
  step(o, x) {
    const c = x.chord;
    if (at(x, 0)) bass(o, x.t, c.root + 12, len(x, 15), 0.5, 0);
    if (at(x, 0, 10)) chordAll(o, x, (m, k) => epiano(o, x.t + k * 0.012, m, len(x, x.s === 0 ? 9 : 5.5), x.s === 0 ? 0.3 : 0.2, spread(k, 4) * 0.7, 0.5));
    if (x.s === 0 && x.bar % 2 === 0) c.v.slice(0, 3).forEach((m, k) => pad(o, x.t, m, len(x, 31), 0.5, spread(k, 3), 0.2));
    if (at(x, 4, 12)) brush(o, x.t, 0.35, 0.22);
    if (x.s % 2 === 0) brush(o, x.t, 0.12, 0.08, -0.2);
    if (x.s === 8 && x.bar % 2 === 1) vibes(o, x.t, c.v[c.v.length - 1] + 12, len(x, 8), 0.3, 0.4);
  },
};

const Am9c = ch("A1", "G3 B3 C4 E4"), D9 = ch("D2", "F#3 C4 E4"), FM7 = ch("F2", "A3 C4 E4", 11), E7s9 = ch("E2", "G#3 D4 G4");

const moodRing: Track = {
  id: "moodring", name: "Mood Ring", slot: "think", bpm: 92, swing16: 0.1,
  blurb: "Low-key funk you barely notice. Muted clav on the off-beats, hat, a lazy bass.",
  chart: [Am9c, D9, Am9c, D9, FM7, E7s9, Am9c, D9],
  step(o, x) {
    const c = x.chord;
    const line: Record<number, [number, number]> = { 0: [0, 3], 6: [0, 1], 7: [7, 1], 10: [12, 1.5], 13: [10, 1] };
    const n = line[x.s];
    if (n) bass(o, x.t, c.root + 12 + n[0] - (n[0] >= 12 ? 12 : 0), len(x, n[1]), 0.5, 0.3);
    if (x.s % 4 === 2) c.v.slice(-2).forEach((m, k) => clav(o, x.t, m, len(x, 0.6), 0.28, k ? 0.3 : -0.1, 0.15));
    if (x.s === 0) chordAll(o, x, (m, k) => epiano(o, x.t, m, len(x, 12), 0.18, spread(k, 3) * 0.5, 0.2));
    if (x.s % 2 === 0) hat(o, x.t, x.s % 4 === 0 ? 0.25 : 0.15);
    if (at(x, 0, 10)) kick(o, x.t, 0.28);
    if (at(x, 12)) rim(o, x.t, 0.25);
  },
};

// ---------- COUNTDOWN (reads x.i) ----------

const tAm = ch("A1", "C4 E4 B4"), tF = ch("F1", "A3 C4 E4 B4"), tBb = ch("Bb1", "D4 F4 A4"), tE = ch("E1", "G#3 D4 F4", 10);

const tickTock: Track = {
  id: "ticktock", name: "Tick-Tock", slot: "tense", bpm: 104,
  blurb: "Woodblock clock, a plucked ostinato, strings that swell as time runs out.",
  chart: [tAm, tAm, tF, tE, tAm, tAm, tBb, tE],
  step(o, x) {
    const c = x.chord, i = x.i;
    const pat = [0, 0, 7, 0, 3, 0, 7, 12];
    if (x.s % 2 === 0) bass(o, x.t, c.root + 12 + pat[x.s / 2], len(x, 1.1), 0.45 + 0.2 * i, 0.5);
    if (x.s % 4 === 0 || (i > 0.5 && x.s % 2 === 0)) block(o, x.t, 0.35 + 0.25 * i, (x.s / 2) % 2 === 0);
    if (x.s === 0) c.v.forEach((m, k) => pad(o, x.t, m, len(x, 15.5), 0.45 + 0.6 * i, spread(k, c.v.length), 0.15 + 0.4 * i));
    if (x.s === 0 && x.bar % 2 === 0) timpani(o, x.t, c.root + 12, 0.3 + 0.3 * i, 1);
    if (i > 0.35) hat(o, x.t, (x.s % 2 ? 0.12 : 0.22) * (0.5 + i));
    if (i > 0.7 && x.s % 4 === 0) kick(o, x.t, 0.35);
    if (i > 0.85 && x.bar % 4 === 3 && x.s >= 8) snare(o, x.t, 0.1 + 0.03 * (x.s - 8));
  },
};

const fDm = ch("D2", "F3 A3 E4"), fBb = ch("D2", "F3 Bb3 D4"), fGm = ch("D2", "G3 Bb3 D4"), fA = ch("C#2", "E3 A3 G4");

const finalAnswer: Track = {
  id: "final", name: "Final Answer", slot: "tense", bpm: 100,
  blurb: "Pulsing bass on one note, chords climbing on top, a riser into every fourth bar.",
  chart: [fDm, fBb, fGm, fA],
  step(o, x) {
    const c = x.chord, i = x.i;
    if (x.s % 2 === 0) bass(o, x.t, c.root, len(x, 1.4), x.s % 4 === 0 ? 0.6 : 0.4, 0.4 + 0.4 * i);
    if (x.s === 0) chordAll(o, x, (m, k) => epiano(o, x.t, m, len(x, 15), 0.3 + 0.2 * i, spread(k, 3) * 0.6, 0.3));
    if (x.s === 0) c.v.forEach((m, k) => pad(o, x.t, m + 12, len(x, 15.5), 0.3 + 0.6 * i, spread(k, 3), 0.25 + 0.4 * i));
    hat(o, x.t, (x.s % 4 === 2 ? 0.3 : 0.12) * (0.6 + 0.6 * i));
    if (at(x, 4, 12) && i > 0.25) snare(o, x.t, 0.25 + 0.15 * i);
    if (x.s % 4 === 0 && i > 0.55) kick(o, x.t, 0.4);
    if (x.bar === 3 && x.s === 0) riser(o, x.t, len(x, 16), 0.4 + 0.6 * i);
    if (x.s % 8 === 4) block(o, x.t, 0.18, true);
  },
};

const hE = ch("E2", "D4 G4 B4"), hC = ch("C2", "E4 G4 B4", 11), hA = ch("A1", "C#4 G4 E4"), hB = ch("B1", "D#4 A4 F#4");

const hotSeat: Track = {
  id: "hotseat", name: "Hot Seat", slot: "tense", bpm: 108, swing16: 0.06,
  blurb: "Cop-show funk tension. Octave bass, clav stabs, brass hits once the clock gets low.",
  chart: [hE, hE, hC, hB],
  step(o, x) {
    const c = x.chord, i = x.i;
    bass(o, x.t, c.root + (x.s % 2 ? 12 : 0), len(x, 0.7), x.s % 4 === 0 ? 0.55 : 0.35, 0.7);
    if (at(x, 3, 11)) c.v.forEach((m, k) => clav(o, x.t, m, len(x, 0.8), 0.45, spread(k, 3) * 0.4, 0.6));
    if (at(x, 0, 8)) kick(o, x.t, 0.45);
    if (at(x, 4, 12)) snare(o, x.t, 0.35);
    hat(o, x.t, x.s % 2 ? 0.14 : 0.28, x.s === 14 && x.bar % 2 === 1);
    if (i > 0.5 && x.s === 0 && x.bar % 2 === 0) c.v.forEach((m, k) => brass(o, x.t, m, len(x, 1.5), 0.6, spread(k, 3) * 0.5));
    if (i > 0.75 && x.bar === 3 && x.s >= 8) snare(o, x.t, 0.12 + 0.04 * (x.s - 8));
    if (x.s % 4 === 2) conga(o, x.t, 0.25, x.s === 6);
  },
};

// ---------- NIGHT (Moonlight Village) ----------

const nDm = ch("D2", "F3 A3 C4 E4"), nBb = ch("Bb1", "A3 D4 F4", 11), nGm = ch("G1", "Bb3 D4 F4 A4"), nA = ch("A1", "G3 C#4 F4 Bb3");

const porchLight: Track = {
  id: "porch", name: "Porch Light", slot: "night", bpm: 66,
  blurb: "For Moonlight Village nights. Slow minor vibes, brushes, and crickets. Cozy, a bit mysterious.",
  chart: [nDm, nBb, nGm, nA],
  step(o, x) {
    const c = x.chord;
    if (at(x, 0, 8)) bass(o, x.t, c.root + 12 + (x.s === 8 ? 7 : 0), len(x, 7.5), 0.4, 0);
    const arp = [0, 4, 8, 12];
    const k = arp.indexOf(x.s);
    if (k >= 0) vibes(o, x.t, c.v[k % c.v.length] + 12, len(x, 6), k === 0 ? 0.35 : 0.22, k % 2 ? 0.35 : -0.25);
    if (x.s === 0) c.v.slice(0, 3).forEach((m, kk) => pad(o, x.t, m, len(x, 15.5), 0.4, spread(kk, 3), 0.1));
    if (at(x, 4, 12)) brush(o, x.t, 0.22, 0.25);
    if (x.rnd() < 0.05) cricket(o, x.t, 0.5, x.rnd() * 1.4 - 0.7);
  },
};

export const TRACKS: ReadonlyArray<Track> = [shagCarpet, stationWagon, prizeWheel, pencilTap, lavaLamp, moodRing, tickTock, finalAnswer, hotSeat, porchLight];

// ---------- STINGS ----------

const chordHit = (o: Out, t: number, ms: string, d: number, vel = 0.7) => notes(ms).forEach((m, k, a) => brass(o, t + k * 0.004, m, d, vel, spread(k, a.length) * 0.6));

export const STINGS: ReadonlyArray<Sting> = [
  {
    id: "tada", name: "Ta-Da!", slot: "reveal", blurb: "A snare flam and one bright horn chord.",
    play(o, t) {
      snare(o, t, 0.4);
      snare(o, t + 0.07, 0.7);
      chordHit(o, t + 0.07, "Bb3 D4 F4 A4 C5", 0.7, 0.8);
      bass(o, t + 0.07, note("Bb1"), 0.8, 0.8, 0.5);
      timpani(o, t + 0.07, note("Bb2"), 0.6, 1.4);
      crash(o, t + 0.07, 0.55);
      return 2;
    },
  },
  {
    id: "drumroll", name: "Drumroll", slot: "reveal", blurb: "A quick snare roll that lands on a vibes chord.",
    play(o, t) {
      let s = t;
      for (let k = 0; k < 18; k++) {
        snare(o, s, 0.12 + 0.03 * k, k % 2 ? 0.1 : -0.05);
        s += 0.075 - k * 0.0018;
      }
      kick(o, s, 0.6);
      crash(o, s, 0.6);
      notes("F3 A3 C4 E4 G4").forEach((m, k) => vibes(o, s + k * 0.03, m + 12, 1.6, 0.5, spread(k, 5)));
      bass(o, s, note("F2"), 1.2, 0.7, 0.3);
      return s - t + 2;
    },
  },
  {
    id: "twinkle", name: "Twinkle", slot: "reveal", blurb: "A rising vibes run into a Rhodes chord. The gentlest one.",
    play(o, t) {
      notes("C5 E5 G5 B5 D6").forEach((m, k) => vibes(o, t + k * 0.07, m, 1.2, 0.42, spread(k, 5)));
      notes("C3 E3 G3 B3 D4").forEach((m, k) => epiano(o, t + 0.35 + k * 0.01, m + 12, 1.4, 0.4, spread(k, 5) * 0.5));
      shaker(o, t + 0.35, 0.5);
      return 2.2;
    },
  },
  {
    id: "winners", name: "Winner's Circle", slot: "fanfare", blurb: "A short horn fanfare with snare and timpani.",
    play(o, t) {
      const b = 0.14;
      [["F4", 0, 1], ["F4", 1, 1], ["F4", 2, 1], ["Bb4", 3, 4], ["A4", 7.5, 1], ["Bb4", 8.5, 1], ["D5", 10, 8]].forEach(([n, s, d]) => {
        const time = t + (s as number) * b;
        brass(o, time, note(n as string), (d as number) * b, 0.85, 0);
        brass(o, time, note(n as string) - 12, (d as number) * b, 0.5, -0.2);
        if ((s as number) < 3) snare(o, time, 0.4);
      });
      const end = t + 10 * b;
      chordHit(o, end, "Bb3 D4 F4", 1.1, 0.6);
      bass(o, end, note("Bb1"), 1.2, 0.8, 0.5);
      timpani(o, t + 3 * b, note("F2"), 0.5, 0.8);
      timpani(o, end, note("Bb2"), 0.7, 1.6);
      crash(o, end, 0.7);
      kick(o, end, 0.7);
      return 10 * b + 2.4;
    },
  },
  {
    id: "disco", name: "Disco Finale", slot: "fanfare", blurb: "A bass run up, three horn hits, a big last chord.",
    play(o, t) {
      const s = 0.06;
      notes("E2 G2 A2 B2 D3 E3").forEach((m, k) => bass(o, t + k * s, m, s * 0.9, 0.6, 0.7));
      const h = t + 6 * s;
      [0, 0.22, 0.44].forEach((d, k) => {
        chordHit(o, h + d, k === 2 ? "B3 D4 F#4 A4" : "G3 B3 D4 F#4", 0.16, 0.8);
        snare(o, h + d, 0.5);
        kick(o, h + d, 0.5);
      });
      const end = h + 0.8;
      chordHit(o, end, "G3 B3 D4 F#4 A4", 1.3, 0.8);
      bass(o, end, note("E2"), 1.4, 0.8, 0.6);
      crash(o, end, 0.7);
      kick(o, end, 0.7);
      hat(o, end + 0.25, 0.6, true);
      clav(o, end, note("E5"), 0.3, 0.5, 0.3, 0.8);
      return end - t + 2.2;
    },
  },
  {
    id: "victory", name: "Victory Lap", slot: "fanfare", blurb: "An organ glissando up to a big major chord, with a timpani roll.",
    play(o, t) {
      const scale = [0, 2, 4, 5, 7, 9, 11];
      for (let k = 0; k < 15; k++) organ(o, t + k * 0.035, 60 - 12 + Math.floor(k / 7) * 12 + scale[k % 7], 0.06, 0.6, -0.3 + k * 0.04);
      for (let k = 0; k < 14; k++) timpani(o, t + k * 0.04, note("G2"), 0.15 + 0.02 * k, 0.15);
      const end = t + 0.55;
      notes("C4 E4 G4 C5").forEach((m, k) => organ(o, end, m, 1.6, 0.8, spread(k, 4) * 0.5));
      chordHit(o, end, "E4 G4 C5", 1.4, 0.7);
      bass(o, end, note("C2"), 1.6, 0.8, 0.4);
      timpani(o, end, note("C2"), 0.8, 1.8);
      crash(o, end, 0.7);
      return 2.6;
    },
  },
];
