// The band leader. Each bed is rendered once, offline, into a seamless loop (so the TV is
// not synthesizing a band in real time), then looped through a tiny live chain:
//   loop → fader → duck (under narration) → volume → speakers
// Countdown beds render twice, calm and frantic, and crossfade by intensity in sync.
import { channels, noiseBuffer, roomImpulse, type Out } from "./synth";
import type { Chord, Sting, Track } from "./tracks";

const RATE = 32000; // background music: plenty, and lighter to render and hold
const FADE_IN = 1.2, FADE_OUT = 1.6;

const mulberry = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

const chordAt = (t: Track, bar: number, s: number): Chord => {
  const e = t.chart[bar % t.chart.length];
  return Array.isArray(e) ? (s < 8 ? e[0] : e[1]) : (e as Chord);
};

const stepSecs = (t: Track) => 60 / t.bpm / 4;
/** Seconds in one loop of the track (melodies that alternate make it two passes of the chart). */
export const loopSecs = (t: Track) => stepSecs(t) * 16 * t.chart.length * (t.passes ?? 1);

/** Schedule steps [from, to) of a track starting at time `start`. */
const schedule = (t: Track, out: Out, start: number, from: number, to: number, intensity: number, rnd: () => number) => {
  const spb = stepSecs(t);
  for (let n = from; n < to; n++) {
    const s = n % 16, barAbs = Math.floor(n / 16);
    const bar = barAbs % t.chart.length, loop = Math.floor(barAbs / t.chart.length);
    let when = start + n * spb;
    if (s % 4 === 2) when += (t.swing8 ?? 0) * 2 * spb;
    if (s % 4 === 3) when += (t.swing8 ?? 0) * spb;
    if (s % 2 === 1) when += (t.swing16 ?? 0) * spb;
    try {
      t.step(out, { t: when, s, bar, loop, spb, chord: chordAt(t, bar, s), i: intensity, rnd });
    } catch (e) {
      console.warn("music step failed", e);
    }
  }
};

/** The studio: reverb, a gentle lowpass, a glue compressor, and shared tape wow. */
const studio = (ctx: BaseAudioContext): Out => {
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -20;
  glue.knee.value = 12;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.25;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 9000;
  tone.Q.value = 0.4;
  const verb = ctx.createConvolver();
  verb.buffer = roomImpulse(ctx);
  const verbLevel = ctx.createGain();
  verbLevel.gain.value = 0.5;
  const dry = ctx.createGain();
  dry.connect(tone);
  verb.connect(verbLevel);
  verbLevel.connect(tone);
  tone.connect(glue);
  glue.connect(ctx.destination);
  const wowOsc = ctx.createOscillator();
  wowOsc.frequency.value = 0.37;
  const wow = ctx.createGain();
  wow.gain.value = 5;
  wowOsc.connect(wow);
  wowOsc.start();
  const vibOsc = ctx.createOscillator();
  vibOsc.frequency.value = 6.4;
  const vib = ctx.createGain();
  vib.gain.value = 9;
  vibOsc.connect(vib);
  vibOsc.start();
  return { ctx, wow, vib, noise: noiseBuffer(ctx), chan: channels(ctx, dry, verb) };
};

/** Render one seamless loop of a track: one pass plus a few seconds of ringing tail, and the
 *  tail folded back onto the start, which is exactly what the loop hears when it wraps. */
export const renderLoop = async (t: Track, intensity = 0, rate = RATE): Promise<AudioBuffer> => {
  const steps = 16 * t.chart.length * (t.passes ?? 1);
  const frames = Math.round(loopSecs(t) * rate), tail = Math.min(frames, Math.round(3 * rate));
  const ctx = new OfflineAudioContext(2, frames + tail, rate);
  schedule(t, studio(ctx), 0, 0, steps, intensity, mulberry(7));
  const all = await ctx.startRendering();
  const out = new AudioBuffer({ length: frames, numberOfChannels: 2, sampleRate: rate });
  for (let c = 0; c < 2; c++) {
    const src = all.getChannelData(c), dst = new Float32Array(frames);
    dst.set(src.subarray(0, frames));
    for (let i = 0; i < tail; i++) dst[i] += src[frames + i];
    out.copyToChannel(dst, c);
  }
  return out;
};

/** Render a sting to a buffer. */
export const renderSting = async (s: Sting, rate = RATE): Promise<AudioBuffer> => {
  const probe = new OfflineAudioContext(2, rate * 6, rate);
  const secs = Math.min(6, s.play(studio(probe), 0.02) + 0.3);
  const ctx = new OfflineAudioContext(2, Math.ceil(secs * rate), rate);
  s.play(studio(ctx), 0.02);
  return ctx.startRendering();
};

/** A cache of renders, so each loop is made once per page load. */
export class Renders {
  private cache = new Map<string, Promise<AudioBuffer>>();
  private done = new Set<string>();
  private get(k: string, make: () => Promise<AudioBuffer>) {
    if (!this.cache.has(k)) this.cache.set(k, make().then((b) => (this.done.add(k), b)));
    return this.cache.get(k)!;
  }
  loop(t: Track, intensity = 0) {
    return this.get(`${t.id}@${intensity}`, () => renderLoop(t, intensity));
  }
  sting(s: Sting) {
    return this.get(`sting:${s.id}`, () => renderSting(s));
  }
  /** Rendered already, so it can start without a pause. */
  ready(t: Track) {
    return this.done.has(`${t.id}@0`) && (t.slot !== "tense" || this.done.has(`${t.id}@1`));
  }
  stingReady(s: Sting) {
    return this.done.has(`sting:${s.id}`);
  }
}

interface Bed {
  readonly track: Track;
  readonly fader: GainNode;
  readonly calm: GainNode | null; // countdown beds: the calm and frantic layers
  readonly hot: GainNode | null;
  readonly sources: AudioBufferSourceNode[];
  stopping: boolean;
}

export class Band {
  private duckNode: GainNode | null = null;
  private volumeNode: GainNode | null = null;
  private beds: Bed[] = [];
  private want: Track | null = null;
  private intensity = 0;
  private holds = 0;
  private ducked = false;
  private level = 0.5;
  private muted = false;
  private poll: ReturnType<typeof setInterval> | null = null;
  readonly renders = new Renders();

  constructor(private readonly getCtx: () => AudioContext | null) {}

  private chain() {
    const ctx = this.getCtx();
    if (!ctx) return null;
    if (!this.volumeNode) {
      this.volumeNode = ctx.createGain();
      this.duckNode = ctx.createGain();
      this.duckNode.connect(this.volumeNode);
      this.volumeNode.connect(ctx.destination);
      this.volumeNode.gain.value = this.target();
    }
    return { ctx, input: this.duckNode! };
  }

  private target = () => (this.muted ? 0 : this.level ** 2 * 0.5); // perceptual taper, and background-quiet at full

  setVolume(level: number, muted: boolean) {
    this.level = Math.max(0, Math.min(1, level));
    this.muted = muted;
    const c = this.chain();
    if (!c) return;
    const g = this.volumeNode!.gain;
    g.cancelScheduledValues(c.ctx.currentTime);
    g.setTargetAtTime(this.target(), c.ctx.currentTime, 0.1);
  }

  /** Where other TV music joins the band's chain (ducked under narration, then the TV's volume
   *  and mute). Freeze Dance's dance floor plays through here. */
  input(): AudioNode | null {
    return this.chain()?.input ?? null;
  }

  /** The track playing (or about to). */
  get current() {
    return this.want;
  }

  /** Change the bed (null = silence). The same track again only updates intensity. */
  play(track: Track | null, intensity = 0) {
    this.intensity = Math.max(0, Math.min(1, intensity));
    this.applyIntensity();
    if (track?.id === this.want?.id) return;
    this.want = track;
    const c = this.chain();
    if (!c) return;
    for (const b of this.beds) if (!b.stopping) this.fadeOut(b);
    if (track) void this.start(track);
    this.ensurePoll();
  }

  private async start(track: Track) {
    const tense = track.slot === "tense";
    const [calm, hot] = await Promise.all([this.renders.loop(track, 0), tense ? this.renders.loop(track, 1) : Promise.resolve(null)]);
    const c = this.chain();
    if (!c || this.want?.id !== track.id || this.beds.some((b) => b.track.id === track.id && !b.stopping)) return;
    const now = c.ctx.currentTime, at = now + 0.05;
    const fader = c.ctx.createGain();
    fader.gain.setValueAtTime(0, now);
    fader.gain.linearRampToValueAtTime(1, at + FADE_IN);
    fader.connect(c.input);
    const layer = (buf: AudioBuffer) => {
      const g = c.ctx.createGain();
      const src = c.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g);
      g.connect(fader);
      src.start(at);
      return { g, src };
    };
    const a = layer(calm), b = hot ? layer(hot) : null;
    this.beds.push({ track, fader, calm: b ? a.g : null, hot: b?.g ?? null, sources: b ? [a.src, b.src] : [a.src], stopping: false });
    this.applyIntensity();
  }

  private applyIntensity() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const i = this.intensity;
    for (const b of this.beds) {
      if (!b.calm || !b.hot) continue;
      b.calm.gain.setTargetAtTime(Math.cos((i * Math.PI) / 2), ctx.currentTime, 0.4);
      b.hot.gain.setTargetAtTime(Math.sin((i * Math.PI) / 2), ctx.currentTime, 0.4);
    }
  }

  private fadeOut(b: Bed) {
    const ctx = b.fader.context;
    const now = ctx.currentTime;
    b.stopping = true;
    b.fader.gain.cancelScheduledValues(now);
    b.fader.gain.setValueAtTime(b.fader.gain.value, now);
    b.fader.gain.linearRampToValueAtTime(0, now + FADE_OUT);
    for (const s of b.sources) s.stop(now + FADE_OUT + 0.05);
    setTimeout(() => {
      this.beds = this.beds.filter((x) => x !== b);
      b.fader.disconnect();
    }, (FADE_OUT + 0.3) * 1000);
  }

  /** One-shot over the bed; the bed dips while it plays. */
  async sting(s: Sting) {
    if (this.muted) return;
    const buf = await this.renders.sting(s);
    const c = this.chain();
    if (!c || c.ctx.state !== "running") return;
    const t = c.ctx.currentTime + 0.02, d = buf.duration;
    const src = c.ctx.createBufferSource();
    src.buffer = buf;
    const g = c.ctx.createGain();
    g.gain.value = 1.2;
    src.connect(g);
    g.connect(c.input);
    src.start(t);
    src.onended = () => g.disconnect();
    for (const b of this.beds) {
      if (b.stopping) continue;
      const p = b.fader.gain;
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
      p.linearRampToValueAtTime(0.3, t + 0.08);
      p.setValueAtTime(0.3, t + d * 0.6);
      p.linearRampToValueAtTime(1, t + d + 0.8);
    }
  }

  /** Narration is starting: duck until the returned release is called. */
  hold(): () => void {
    this.holds++;
    this.updateDuck();
    this.ensurePoll();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.holds--;
      this.updateDuck();
    };
  }

  private updateDuck() {
    const speaking = typeof speechSynthesis !== "undefined" && speechSynthesis.speaking;
    const want = this.holds > 0 || speaking;
    if (want === this.ducked || !this.duckNode) return;
    this.ducked = want;
    const g = this.duckNode.gain, now = this.duckNode.context.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(want ? 0.25 : 1, now, want ? 0.06 : 0.45);
  }

  // the browser's own speech has no events we can hang onto from here, so watch it
  private ensurePoll() {
    if (this.poll || typeof window === "undefined") return;
    this.poll = setInterval(() => this.updateDuck(), 150);
  }

  /** What's playing, for tests and debugging. */
  state() {
    return { track: this.want?.id ?? null, intensity: this.intensity, ducked: this.ducked, muted: this.muted, level: this.level, beds: this.beds.filter((b) => !b.stopping).length };
  }

  /** Warm the cache so the first switch is instant. */
  prepare(tracks: ReadonlyArray<Track>, stings: ReadonlyArray<Sting>) {
    void (async () => {
      for (const t of tracks) {
        await this.renders.loop(t, 0);
        if (t.slot === "tense") await this.renders.loop(t, 1);
      }
      for (const s of stings) await this.renders.sting(s);
    })().catch(() => {});
  }
}
