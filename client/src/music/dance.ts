// Dance floor songs: loud, bright, four-on-the-floor 1970s party music for Freeze Dance. Unlike
// the house band's beds these are meant to be danced to, not talked over. Same instruments and
// renderer as tracks.ts (a chord chart plus a `step` per 16th note); played by floor.ts.
import { bass, block, brass, clav, conga, crash, epiano, hat, kick, note, notes, organ, pad, snap, snare, vibes } from "./synth";
import type { Chord, Step, Track } from "./tracks";

const ch = (root: string, voicing: string, seventh: 10 | 11 = 10): Chord => ({ root: note(root), v: notes(voicing), seventh });
const at = (x: Step, ...steps: number[]) => steps.includes(x.s);
const len = (x: Step, n: number) => x.spb * n;
const spread = (k: number, n: number) => (n <= 1 ? 0 : -0.35 + (0.7 * k) / (n - 1));
type Line = ReadonlyArray<readonly [bar: number, step: number, note: string, steps: number]>;
const melody = (x: Step, line: Line, play: (m: number, d: number) => void) => {
  for (const [b, s, n, d] of line) if (b === x.bar && s === x.s) play(note(n), len(x, d));
};
/** Four on the floor, offbeat open hats, claps on 2 and 4: the disco engine under every song. */
const floor = (x: Step, o: Parameters<Track["step"]>[0], drive = 1) => {
  if (x.s % 4 === 0) kick(o, x.t, 0.8 * drive);
  if (x.s % 4 === 2) hat(o, x.t, 0.32 * drive, true, 0.25);
  else if (x.s % 2 === 1) hat(o, x.t, 0.14 * drive, false, 0.3);
  if (at(x, 4, 12)) { snare(o, x.t, 0.42 * drive); snap(o, x.t + 0.004, 0.35 * drive); }
  if (x.bar === 3 && x.s >= 12) snare(o, x.t, 0.18 + 0.06 * (x.s - 12)); // a fill into the top
  if (x.bar === 0 && x.s === 0 && x.loop % 2 === 0) crash(o, x.t, 0.4);
};

// ---------- Roller Rink: octave disco bass, string pad, a horn hook ----------
const rA = ch("A1", "C4 E4 G4"), rD = ch("D2", "C4 F4 A4"), rG = ch("G1", "B3 D4 F4"), rC = ch("C2", "E4 G4 B4", 11);
const rinkHook: Line = [
  [0, 0, "E5", 2], [0, 2, "G5", 2], [0, 6, "A5", 3], [0, 10, "G5", 2], [0, 12, "E5", 3],
  [1, 0, "D5", 2], [1, 2, "F5", 2], [1, 6, "A5", 3], [1, 10, "F5", 2], [1, 12, "D5", 3],
  [2, 0, "B4", 2], [2, 2, "D5", 2], [2, 6, "F5", 3], [2, 10, "D5", 2], [2, 12, "G5", 3],
  [3, 0, "E5", 3], [3, 4, "G5", 3], [3, 8, "B5", 6],
];
const rollerRink: Track = {
  id: "dance-rink", name: "Roller Rink", slot: "think", bpm: 124,
  blurb: "Octave-jumping disco bass, a string pad, a horn hook. Skates on.",
  chart: [rA, rD, rG, rC],
  step(o, x) {
    const c = x.chord;
    floor(x, o);
    if (x.s % 2 === 0) bass(o, x.t, c.root + (x.s % 4 === 2 ? 12 : 0), len(x, 1.3), x.s % 4 === 0 ? 0.75 : 0.6, 0.7);
    if (x.s === 0) c.v.forEach((m, k) => pad(o, x.t, m, len(x, 15.5), 0.5, spread(k, 3), 0.5));
    if (at(x, 3, 7, 11, 15)) c.v.forEach((m, k) => clav(o, x.t, m, len(x, 0.7), 0.4, spread(k, 3) * 0.5, 0.5));
    melody(x, rinkHook, (m, d) => brass(o, x.t, m, d, 0.55, 0.15));
  },
};

// ---------- Boogie Shoes: swung funk, wah clav, congas ----------
const bE = ch("E2", "D4 G4 B4"), bA = ch("A1", "C#4 E4 G4"), bF = ch("F#2", "E4 A4 C#5"), bB = ch("B1", "D#4 A4 F#4");
const boogieBass = [0, null, 12, 10, null, 7, null, 12, 0, null, 3, 5, 7, null, 10, 12] as const;
const boogieShoes: Track = {
  id: "dance-boogie", name: "Boogie Shoes", slot: "think", bpm: 112, swing16: 0.12,
  blurb: "Slinky funk: popping bass, wah clav, congas and a horn stab on every fourth bar.",
  chart: [bE, bA, bE, bB],
  step(o, x) {
    const c = x.chord;
    floor(x, o, 0.9);
    const b = boogieBass[x.s];
    if (b !== null) bass(o, x.t, c.root + b, len(x, 0.8), x.s % 4 === 0 ? 0.8 : 0.6, 0.85);
    if (at(x, 2, 5, 10, 13)) c.v.forEach((m, k) => clav(o, x.t, m, len(x, 0.6), 0.5, spread(k, 3) * 0.5, 0.9));
    if (x.s % 2 === 0) conga(o, x.t, at(x, 6, 14) ? 0.45 : 0.22, at(x, 6, 14));
    if (x.bar === 3 && at(x, 0, 3)) c.v.forEach((m, k) => brass(o, x.t, m + 12, len(x, 1.5), 0.7, spread(k, 3) * 0.5));
    if (x.bar === 1 && x.s === 8) bF.v.forEach((m, k) => epiano(o, x.t, m, len(x, 6), 0.35, spread(k, 3) * 0.5, 0.4));
  },
};

// ---------- Mirror Ball: driving eighths, organ, a vibes hook ----------
const mF = ch("F2", "A3 C4 E4", 11), mG = ch("G2", "B3 D4 F4"), mE = ch("E2", "G#3 B3 D4"), mAm = ch("A1", "C4 E4 G4");
const mirrorHook: Line = [
  [0, 0, "C5", 1], [0, 2, "A4", 1], [0, 4, "C5", 1], [0, 6, "E5", 2], [0, 10, "C5", 2],
  [1, 0, "D5", 1], [1, 2, "B4", 1], [1, 4, "D5", 1], [1, 6, "F5", 2], [1, 10, "D5", 2],
  [2, 0, "B4", 1], [2, 2, "G#4", 1], [2, 4, "B4", 1], [2, 6, "E5", 2], [2, 10, "D5", 2],
  [3, 0, "C5", 2], [3, 4, "E5", 2], [3, 8, "A5", 4],
];
const mirrorBall: Track = {
  id: "dance-mirror", name: "Mirror Ball", slot: "think", bpm: 128,
  blurb: "Fast and sparkly: pumping eighth-note bass, combo organ, a vibes hook up high.",
  chart: [mF, mG, mE, mAm],
  step(o, x) {
    const c = x.chord;
    floor(x, o, 1.05);
    if (x.s % 2 === 0) bass(o, x.t, c.root + (x.s % 8 === 6 ? 7 : 0), len(x, 1.2), 0.65, 0.6);
    if (at(x, 2, 6, 10, 14)) c.v.forEach((m, k) => organ(o, x.t, m, len(x, 1.4), 0.4, spread(k, 3) * 0.6));
    melody(x, mirrorHook, (m, d) => vibes(o, x.t, m, d, 0.6, 0.2));
    if (x.s % 4 === 0 && x.bar % 2 === 1) block(o, x.t + len(x, 2), 0.2, true);
  },
};

// ---------- Bell Bottoms: big brass riff, cowbell, bouncy bass ----------
const lC = ch("C2", "E4 G4 Bb4"), lF = ch("F2", "A3 C4 Eb4"), lG = ch("G2", "B3 D4 F4");
const bellRiff: Line = [
  [0, 0, "G4", 1], [0, 2, "Bb4", 1], [0, 3, "C5", 2], [0, 6, "G4", 1], [0, 8, "Bb4", 2], [0, 11, "C5", 3],
  [2, 0, "C5", 1], [2, 2, "Eb5", 1], [2, 3, "F5", 2], [2, 6, "C5", 1], [2, 8, "Eb5", 2], [2, 11, "F5", 3],
  [3, 0, "D5", 2], [3, 3, "F5", 2], [3, 6, "G5", 4],
];
const bellBottoms: Track = {
  id: "dance-bells", name: "Bell Bottoms", slot: "think", bpm: 118, swing16: 0.05,
  blurb: "A big brass riff, cowbell on the offbeats, a bass that bounces.",
  chart: [lC, lC, lF, lG],
  step(o, x) {
    const c = x.chord;
    floor(x, o);
    if (at(x, 0, 3, 6, 8, 10, 14)) bass(o, x.t, c.root + (at(x, 6, 14) ? 12 : 0), len(x, 1.4), 0.7, 0.7);
    if (x.s % 4 === 2) block(o, x.t, 0.3, false);
    melody(x, bellRiff, (m, d) => { brass(o, x.t, m, d, 0.6, -0.1); brass(o, x.t, m - 12, d, 0.4, 0.1); });
    if (at(x, 4, 12)) c.v.forEach((m, k) => epiano(o, x.t, m, len(x, 1.5), 0.3, spread(k, 3) * 0.5));
  },
};

/** Freeze Dance's songs, in the order the server's `track` number picks them. */
export const DANCE: ReadonlyArray<Track> = [rollerRink, boogieShoes, mirrorBall, bellBottoms];
