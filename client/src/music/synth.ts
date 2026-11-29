// The house band: small Web Audio instruments for the TV's background music.
// No samples and no libraries. Every note builds a few nodes, plays, and lets go, into
// shared channels (a pan position, a reverb send, an optional tremolo), so a note costs
// only its own sound. A slow pitch "wow" reaches every tonal voice, so the band drifts
// together like old tape.

export interface Out {
  readonly ctx: BaseAudioContext;
  readonly noise: AudioBuffer;
  readonly wow: AudioNode; // cents, wired into each oscillator's detune
  readonly vib: AudioNode; // organ vibrato, cents
  /** A shared channel's input. pan -1..1, send 0..1, trem 0..1 (depth of a ~5 Hz tremolo). */
  chan(pan: number, send: number, trem?: number): AudioNode;
}

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "Bb3" → 58, "F#4" → 66. */
export const note = (s: string): number => {
  const m = s.match(/^([A-G])([b#]?)(-?\d)$/);
  if (!m) throw new Error(`bad note ${s}`);
  return NAMES[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) + 1) * 12;
};
export const notes = (s: string) => s.trim().split(/\s+/).map(note);

export const noiseBuffer = (ctx: BaseAudioContext) => {
  const len = Math.floor(ctx.sampleRate * 2);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    d[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return b;
};

/** A decaying stereo room, made from noise. */
export const roomImpulse = (ctx: BaseAudioContext, secs = 1.9, decay = 3.2) => {
  const len = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let seed = 777 + c * 31;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed / 0xffffffff) * 2 - 1;
      const x = i / len;
      d[i] = n * (1 - x) ** decay * (i < ctx.sampleRate * 0.012 ? i / (ctx.sampleRate * 0.012) : 1);
    }
  }
  return b;
};

// ---------- plumbing ----------

/** A voice's exit: a fresh gain into the shared channel. */
const exit = (o: Out, pan: number, send: number, trem = 0) => {
  const g = o.ctx.createGain();
  g.connect(o.chan(pan, send, trem));
  return g;
};

/** Channels for a studio: built on first use and shared after. */
export const channels = (ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode) => {
  const made = new Map<string, AudioNode>();
  let lfo: AudioNode | null = null;
  return (pan: number, send: number, trem = 0): AudioNode => {
    const pq = Math.round(Math.max(-1, Math.min(1, pan)) * 5) / 5, sq = Math.round(send * 20) / 20, tq = Math.round(trem * 10) / 10;
    const key = `${pq}|${sq}|${tq}`;
    const found = made.get(key);
    if (found) return found;
    const p = ctx.createStereoPanner();
    p.pan.value = pq;
    p.connect(dry);
    if (sq > 0) {
      const s = ctx.createGain();
      s.gain.value = sq;
      p.connect(s);
      s.connect(wet);
    }
    let input: AudioNode = p;
    if (tq > 0) {
      if (!lfo) {
        const x = ctx.createOscillator();
        x.frequency.value = 4.9;
        x.start();
        lfo = x;
      }
      const g = ctx.createGain();
      g.gain.value = 1 - tq / 2;
      const d = ctx.createGain();
      d.gain.value = tq / 2;
      lfo.connect(d);
      d.connect(g.gain);
      g.connect(p);
      input = g;
    }
    made.set(key, input);
    return input;
  };
};

const osc = (o: Out, type: OscillatorType, f: number, t: number, stop: number, detune = 0, wow = true) => {
  const x = o.ctx.createOscillator();
  x.type = type;
  x.frequency.setValueAtTime(f, t);
  x.detune.value = detune;
  if (wow) o.wow.connect(x.detune);
  x.start(t);
  x.stop(stop);
  return x;
};

const noiseSrc = (o: Out, t: number, stop: number) => {
  const s = o.ctx.createBufferSource();
  s.buffer = o.noise;
  s.loop = true;
  s.start(t, Math.random() * 1.5);
  s.stop(stop);
  return s;
};

const filter = (o: Out, type: BiquadFilterType, f: number, q = 0.7) => {
  const x = o.ctx.createBiquadFilter();
  x.type = type;
  x.frequency.value = f;
  x.Q.value = q;
  return x;
};

/** Percussive envelope: quick attack, exponential fall. */
const hit = (p: AudioParam, t: number, peak: number, attack: number, decay: number) => {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + attack);
  p.setTargetAtTime(0, t + attack, decay / 4);
};

/** Held envelope: attack, natural fall toward `floor`, release at the end. */
const held = (p: AudioParam, t: number, peak: number, attack: number, fall: number, floor: number, dur: number, release: number) => {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + attack);
  p.setTargetAtTime(peak * floor, t + attack, fall);
  p.cancelScheduledValues(t + Math.max(dur, attack + 0.005));
  p.setTargetAtTime(0, t + Math.max(dur, attack + 0.005), release);
};

// ---------- tonal instruments ----------

/** Electric piano: two-operator FM with a bell-ish tine on the attack. */
export const epiano = (o: Out, t: number, midi: number, dur: number, vel = 0.6, pan = 0, trem = 0) => {
  const f = hz(midi), end = t + dur + 0.5, { ctx } = o;
  const out = exit(o, pan, 0.22, trem);
  const amp = ctx.createGain();
  const top = midi > 72 ? 0.7 : 1;
  held(amp.gain, t, 0.16 * vel * top, 0.004, 0.9, 0.12, dur, 0.1);
  const car = osc(o, "sine", f, t, end);
  const mod = osc(o, "sine", f, t, end, 0, false);
  const idx = ctx.createGain();
  idx.gain.setValueAtTime(f * (0.4 + 1.6 * vel), t);
  idx.gain.setTargetAtTime(f * 0.12, t, 0.25);
  mod.connect(idx);
  idx.connect(car.frequency);
  car.connect(amp);
  amp.connect(out);
  const tine = osc(o, "sine", f * 7.02, t, t + 0.25, 0, false);
  const tg = ctx.createGain();
  hit(tg.gain, t, 0.025 * vel * top, 0.002, 0.07);
  tine.connect(tg);
  tg.connect(out);
};

/** Vibraphone: a sine bar with its 4th partial and the motor's tremolo. */
export const vibes = (o: Out, t: number, midi: number, dur: number, vel = 0.6, pan = 0) => {
  const f = hz(midi), ring = Math.max(dur, 0.6), end = t + ring + 1.2, { ctx } = o;
  const out = exit(o, pan, 0.35, 0.44);
  const a = ctx.createGain();
  held(a.gain, t, 0.13 * vel, 0.003, 0.8, 0.15, ring, 0.3);
  osc(o, "sine", f, t, end).connect(a);
  a.connect(out);
  const b = ctx.createGain();
  hit(b.gain, t, 0.03 * vel, 0.002, 0.25);
  osc(o, "sine", f * 4, t, t + 0.4, 0, false).connect(b);
  b.connect(out);
  const c = ctx.createGain();
  hit(c.gain, t, 0.012 * vel, 0.001, 0.03);
  osc(o, "sine", f * 10, t, t + 0.06, 0, false).connect(c);
  c.connect(out);
};

/** Electric bass: filtered saw over a sine sub. */
export const bass = (o: Out, t: number, midi: number, dur: number, vel = 0.7, bright = 0.5) => {
  const f = hz(midi), end = t + dur + 0.3, { ctx } = o;
  const out = exit(o, 0, 0.03);
  const lp = filter(o, "lowpass", f * 2, 1.2);
  lp.frequency.setValueAtTime(f * 2 + 300 + 1400 * bright * vel, t);
  lp.frequency.setTargetAtTime(f * 1.6 + 120, t, 0.08 + 0.1 * bright);
  const amp = ctx.createGain();
  held(amp.gain, t, 0.6 * vel, 0.006, 0.5, 0.55, dur, 0.04);
  const saw = osc(o, "sawtooth", f, t, end);
  const sg = ctx.createGain();
  sg.gain.value = 0.25;
  saw.connect(sg);
  sg.connect(lp);
  const sub = osc(o, "sine", f, t, end);
  const ug = ctx.createGain();
  ug.gain.value = 0.55;
  sub.connect(ug);
  ug.connect(lp);
  lp.connect(amp);
  amp.connect(out);
};

/** Clavinet: a pulse through a bandpass, plucked short. `wah` sweeps the filter. */
export const clav = (o: Out, t: number, midi: number, dur: number, vel = 0.6, pan = 0, wah = 0) => {
  const f = hz(midi), end = t + dur + 0.2, { ctx } = o;
  const out = exit(o, pan, 0.1);
  const bp = filter(o, "bandpass", 1400, 2.2);
  if (wah > 0) {
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(500 + 2200 * wah, t + Math.min(dur, 0.12));
  }
  const hp = filter(o, "highpass", 260);
  const amp = ctx.createGain();
  held(amp.gain, t, 0.22 * vel, 0.002, 0.09, 0.2, dur, 0.02);
  const a = osc(o, "square", f, t, end);
  const b = osc(o, "sawtooth", f * 2, t, end, 5);
  const bg = ctx.createGain();
  bg.gain.value = 0.4;
  a.connect(bp);
  b.connect(bg);
  bg.connect(bp);
  bp.connect(hp);
  hp.connect(amp);
  amp.connect(out);
};

/** Combo organ: a few drawbar sines with a chorale vibrato. */
export const organ = (o: Out, t: number, midi: number, dur: number, vel = 0.6, pan = 0) => {
  const f = hz(midi), end = t + dur + 0.3, { ctx } = o;
  const out = exit(o, pan, 0.2);
  const amp = ctx.createGain();
  held(amp.gain, t, 0.05 * vel, 0.012, 2, 0.92, dur, 0.05);
  [[1, 1], [2, 0.75], [3, 0.45], [4, 0.3], [8, 0.12]].forEach(([mul, w]) => {
    const x = osc(o, "sine", f * mul, t, end, 0, false);
    o.vib.connect(x.detune);
    const g = ctx.createGain();
    g.gain.value = w;
    x.connect(g);
    g.connect(amp);
  });
  const click = ctx.createGain();
  hit(click.gain, t, 0.03 * vel, 0.001, 0.015);
  osc(o, "sine", f * 6, t, t + 0.05, 0, false).connect(click);
  click.connect(out);
  amp.connect(out);
};

/** String pad: detuned saws, soft attack, dark filter. */
export const pad = (o: Out, t: number, midi: number, dur: number, vel = 0.5, pan = 0, bright = 0.3) => {
  const f = hz(midi), end = t + dur + 1.5, { ctx } = o;
  const out = exit(o, pan, 0.45);
  const lp = filter(o, "lowpass", 600 + 2200 * bright, 0.5);
  const amp = ctx.createGain();
  held(amp.gain, t, 0.03 * vel, Math.min(0.6, dur * 0.4), 3, 0.95, dur, 0.4);
  [-8, 0, 7].forEach((cents) => osc(o, "sawtooth", f, t, end, cents).connect(lp));
  lp.connect(amp);
  amp.connect(out);
};

/** Brass section: three saws with a filter that blooms on the attack. */
export const brass = (o: Out, t: number, midi: number, dur: number, vel = 0.7, pan = 0) => {
  const f = hz(midi), end = t + dur + 0.4, { ctx } = o;
  const out = exit(o, pan, 0.3);
  const lp = filter(o, "lowpass", 400, 1.4);
  lp.frequency.setValueAtTime(350, t);
  lp.frequency.linearRampToValueAtTime(900 + 2600 * vel, t + 0.05);
  lp.frequency.setTargetAtTime(700 + 1300 * vel, t + 0.05, 0.15);
  const amp = ctx.createGain();
  held(amp.gain, t, 0.05 * vel, 0.03, 0.4, 0.75, dur, 0.09);
  [-7, 0, 6].forEach((c) => osc(o, "sawtooth", f, t, end, c).connect(lp));
  lp.connect(amp);
  amp.connect(out);
};

// ---------- drums ----------

export const kick = (o: Out, t: number, vel = 0.7) => {
  const { ctx } = o;
  const out = exit(o, 0, 0.02);
  const x = osc(o, "sine", 140, t, t + 0.5, 0, false);
  x.frequency.setValueAtTime(130, t);
  x.frequency.exponentialRampToValueAtTime(46, t + 0.11);
  const g = ctx.createGain();
  hit(g.gain, t, 0.75 * vel, 0.002, 0.32);
  x.connect(g);
  g.connect(out);
};

export const snare = (o: Out, t: number, vel = 0.6, pan = 0.05) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.18);
  const n = noiseSrc(o, t, t + 0.4);
  const bp = filter(o, "bandpass", 2000, 0.6);
  const g = ctx.createGain();
  hit(g.gain, t, 0.28 * vel, 0.001, 0.16);
  n.connect(bp);
  bp.connect(g);
  g.connect(out);
  const b = osc(o, "triangle", 190, t, t + 0.15, 0, false);
  const bg = ctx.createGain();
  hit(bg.gain, t, 0.22 * vel, 0.001, 0.06);
  b.connect(bg);
  bg.connect(out);
};

/** Brush swish on the snare. */
export const brush = (o: Out, t: number, vel = 0.5, len = 0.2, pan = 0.1) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.2);
  const n = noiseSrc(o, t, t + len + 0.3);
  const bp = filter(o, "bandpass", 3200, 0.5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.1 * vel, t + len * 0.35);
  g.gain.setTargetAtTime(0, t + len * 0.35, len / 3);
  n.connect(bp);
  bp.connect(g);
  g.connect(out);
};

export const hat = (o: Out, t: number, vel = 0.5, open = false, pan = 0.3) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.08);
  const n = noiseSrc(o, t, t + (open ? 0.6 : 0.12));
  const hp = filter(o, "highpass", 7600, 0.8);
  const g = ctx.createGain();
  hit(g.gain, t, 0.09 * vel, 0.001, open ? 0.26 : 0.035);
  n.connect(hp);
  hp.connect(g);
  g.connect(out);
};

export const ride = (o: Out, t: number, vel = 0.5, pan = -0.35) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.2);
  const n = noiseSrc(o, t, t + 0.8);
  const hp = filter(o, "highpass", 6200, 0.6);
  const g = ctx.createGain();
  hit(g.gain, t, 0.05 * vel, 0.001, 0.42);
  n.connect(hp);
  hp.connect(g);
  g.connect(out);
  const p = ctx.createGain();
  hit(p.gain, t, 0.008 * vel, 0.001, 0.3);
  osc(o, "sine", 5100, t, t + 0.5, 0, false).connect(p);
  p.connect(out);
};

export const shaker = (o: Out, t: number, vel = 0.5, pan = -0.3) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.1);
  const n = noiseSrc(o, t, t + 0.15);
  const bp = filter(o, "bandpass", 6200, 1.1);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.012);
  g.gain.setTargetAtTime(0, t + 0.012, 0.018);
  n.connect(bp);
  bp.connect(g);
  g.connect(out);
};

/** Cross-stick click (bossa nova). */
export const rim = (o: Out, t: number, vel = 0.5, pan = 0.15) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.2);
  const g = ctx.createGain();
  hit(g.gain, t, 0.16 * vel, 0.0008, 0.025);
  osc(o, "triangle", 1700, t, t + 0.08, 0, false).connect(g);
  const g2 = ctx.createGain();
  hit(g2.gain, t, 0.12 * vel, 0.0008, 0.04);
  osc(o, "sine", 520, t, t + 0.1, 0, false).connect(g2);
  g.connect(out);
  g2.connect(out);
};

/** Finger snap. */
export const snap = (o: Out, t: number, vel = 0.5, pan = -0.2) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.3);
  const n = noiseSrc(o, t, t + 0.1);
  const bp = filter(o, "bandpass", 2300, 3.5);
  const g = ctx.createGain();
  hit(g.gain, t, 0.5 * vel, 0.0008, 0.035);
  n.connect(bp);
  bp.connect(g);
  g.connect(out);
};

/** Wood block "tick" (hi) and "tock" (lo). */
export const block = (o: Out, t: number, vel = 0.5, high = true, pan = 0.25) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.15);
  const f = high ? 1320 : 920;
  const g = ctx.createGain();
  hit(g.gain, t, 0.16 * vel, 0.0008, 0.05);
  const x = osc(o, "sine", f, t, t + 0.12, 0, false);
  x.frequency.exponentialRampToValueAtTime(f * 0.92, t + 0.05);
  x.connect(g);
  const h = ctx.createGain();
  hit(h.gain, t, 0.05 * vel, 0.0008, 0.02);
  osc(o, "square", f * 2.7, t, t + 0.05, 0, false).connect(h);
  h.connect(out);
  g.connect(out);
};

export const conga = (o: Out, t: number, vel = 0.5, high = false, pan = -0.25) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.15);
  const f = high ? 330 : 220;
  const x = osc(o, "sine", f * 1.15, t, t + 0.4, 0, false);
  x.frequency.exponentialRampToValueAtTime(f, t + 0.04);
  const g = ctx.createGain();
  hit(g.gain, t, 0.3 * vel, 0.002, 0.22);
  x.connect(g);
  g.connect(out);
};

export const timpani = (o: Out, t: number, midi: number, vel = 0.6, len = 1.4) => {
  const f = hz(midi), { ctx } = o;
  const out = exit(o, 0, 0.4);
  [[1, 1], [1.5, 0.45], [1.98, 0.25]].forEach(([mul, w]) => {
    const x = osc(o, "sine", f * mul * 1.02, t, t + len + 0.5);
    x.frequency.exponentialRampToValueAtTime(f * mul, t + 0.08);
    const g = ctx.createGain();
    hit(g.gain, t, 0.32 * vel * w, 0.004, len * (mul === 1 ? 1 : 0.5));
    x.connect(g);
    g.connect(out);
  });
  const n = noiseSrc(o, t, t + 0.2);
  const lp = filter(o, "lowpass", 700);
  const ng = ctx.createGain();
  hit(ng.gain, t, 0.12 * vel, 0.001, 0.05);
  n.connect(lp);
  lp.connect(ng);
  ng.connect(out);
};

export const crash = (o: Out, t: number, vel = 0.6, pan = 0.4) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.3);
  const n = noiseSrc(o, t, t + 2.6);
  const hp = filter(o, "highpass", 4200, 0.5);
  const g = ctx.createGain();
  hit(g.gain, t, 0.1 * vel, 0.002, 1.8);
  n.connect(hp);
  hp.connect(g);
  g.connect(out);
};

/** Rising noise sweep into a downbeat. */
export const riser = (o: Out, t: number, len: number, vel = 0.5) => {
  const { ctx } = o;
  const out = exit(o, 0, 0.5);
  const n = noiseSrc(o, t, t + len + 0.1);
  const bp = filter(o, "bandpass", 400, 2);
  bp.frequency.setValueAtTime(400, t);
  bp.frequency.exponentialRampToValueAtTime(7000, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.07 * vel, t + len);
  g.gain.linearRampToValueAtTime(0, t + len + 0.05);
  n.connect(bp);
  bp.connect(g);
  g.connect(out);
};

/** A cricket on the porch: a few fast chirps. */
export const cricket = (o: Out, t: number, vel = 0.3, pan = 0.6) => {
  const { ctx } = o;
  const out = exit(o, pan, 0.5);
  for (let i = 0; i < 3; i++) {
    const s = t + i * 0.055;
    const g = ctx.createGain();
    hit(g.gain, s, 0.02 * vel, 0.004, 0.03);
    osc(o, "sine", 4400 + i * 20, s, s + 0.06, 0, false).connect(g);
    g.connect(out);
  }
};
