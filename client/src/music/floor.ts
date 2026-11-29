// The dance floor: party music a game starts and then stops DEAD at an exact server-clock
// instant, with a record scratch (Freeze Dance). The stop is scheduled on the audio clock the
// moment the TV hears about it, so it lands on the sample, not on the next UI tick.
//
// Plays through the house band's chain (bandInput), so the TV's volume, mute and narration
// ducking all apply; louder than the beds, since this music is for dancing.
import { audio } from "../sound";
import { DANCE } from "./dance";
import { bandInput } from "./index";
import { Renders } from "./player";

/** How much louder than the beds (which sit at background level). */
const BOOST = 2.4;

const renders = new Renders();
const debug = { songs: [] as Array<{ key: string; track: string; tempo: number; startIn: number; stopIn: number }>, cuts: 0 };
(globalThis as { fgFloor?: unknown }).fgFloor = debug; // tests read this

interface Playing { key: string; src: AudioBufferSourceNode | null; gain: GainNode | null; scratch: AudioBufferSourceNode | null }
let playing: Playing | null = null;
let out: { gain: GainNode; ctx: AudioContext } | null = null;

const chain = (ctx: AudioContext): GainNode | null => {
  const input = bandInput();
  if (!input) return null;
  if (out?.ctx !== ctx) {
    const gain = ctx.createGain();
    gain.gain.value = BOOST;
    const limit = ctx.createDynamicsCompressor(); // keep the boost from clipping
    limit.threshold.value = -4;
    limit.knee.value = 2;
    limit.ratio.value = 16;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    gain.connect(limit);
    limit.connect(input);
    out = { gain, ctx };
  }
  return out.gain;
};

/** Render every dance song ahead of time (call when the game starts). */
export const warmFloor = () => {
  for (const t of DANCE) void renders.loop(t, 0);
};

/** A record scratch: a squeal of filtered noise that drops in pitch. */
const scratch = (ctx: AudioContext, to: AudioNode, t: number): AudioBufferSourceNode => {
  const len = 0.32;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 6;
  bp.frequency.setValueAtTime(2600, t);
  bp.frequency.exponentialRampToValueAtTime(1400, t + 0.09);
  bp.frequency.exponentialRampToValueAtTime(3200, t + 0.16);
  bp.frequency.exponentialRampToValueAtTime(500, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.5, t + 0.01);
  g.gain.setValueAtTime(0.5, t + 0.2);
  g.gain.linearRampToValueAtTime(0, t + len);
  src.connect(bp);
  bp.connect(g);
  g.connect(to);
  src.start(t);
  src.onended = () => g.disconnect();
  return src;
};

export interface Song {
  /** Identifies one play of one song: the same key again changes nothing. */
  readonly key: string;
  readonly track: number;
  readonly tempo: number;
  /** This device's clock (ms) for when the song starts and when it stops dead. */
  readonly startAt: number;
  readonly stopAt: number;
}

/** Play a song and cut it at `stopAt`. Safe to call again with the same song (reconnects). */
export const dance = async (s: Song): Promise<void> => {
  if (playing?.key === s.key) return;
  const ctx = audio();
  if (!ctx) return;
  const t = DANCE[((s.track % DANCE.length) + DANCE.length) % DANCE.length];
  silence();
  const key = s.key;
  playing = { key, src: null, gain: null, scratch: null };
  const buf = await renders.loop(t, 0);
  if (playing?.key !== key) return; // superseded while rendering
  const to = chain(ctx);
  if (!to) return;
  // wall clock → audio clock, measured now (both clocks run at the same rate)
  const toCtx = (ms: number) => ctx.currentTime + (ms - Date.now()) / 1000;
  const stop = toCtx(s.stopAt);
  if (stop <= ctx.currentTime + 0.05) return; // too late: the stop has passed
  const begin = Math.max(ctx.currentTime + 0.02, toCtx(s.startAt));
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.playbackRate.value = s.tempo;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, begin);
  gain.gain.linearRampToValueAtTime(1, begin + 0.04);
  // the cut: a few ms ramp (no click), then the scratch
  gain.gain.setValueAtTime(1, stop - 0.006);
  gain.gain.linearRampToValueAtTime(0, stop);
  src.connect(gain);
  gain.connect(to);
  src.start(begin);
  src.stop(stop + 0.05);
  const scr = scratch(ctx, to, stop);
  src.onended = () => { gain.disconnect(); if (playing?.key === key) debug.cuts++; };
  playing = { key, src, gain, scratch: scr };
  debug.songs.push({ key, track: t.id, tempo: s.tempo, startIn: Math.round(s.startAt - Date.now()), stopIn: Math.round(s.stopAt - Date.now()) });
};

/** Stop whatever is playing now (the game ended mid-song). */
export const silence = () => {
  const p = playing;
  playing = null;
  if (!p?.src || !p.gain) return;
  const now = p.gain.context.currentTime;
  try { p.scratch?.stop(now); } catch { /* not started yet is fine too */ }
  p.gain.gain.cancelScheduledValues(now);
  p.gain.gain.setValueAtTime(p.gain.gain.value, now);
  p.gain.gain.linearRampToValueAtTime(0, now + 0.15);
  try { p.src.stop(now + 0.2); } catch { /* already stopped */ }
};
