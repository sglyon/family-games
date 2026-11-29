// Tiny host-screen sound effects and phone buzzes. Browsers only allow audio after a
// gesture, so entry.ts resumes the AudioContext on the first pointerdown.
import { Effect } from "effect";
import { hush, say } from "./voice";
import type { VoiceId } from "../../src/kit/howto";
import { nativePlugin } from "./native";

let actx: AudioContext | null = null;

export const audio = () => {
  try {
    actx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    return actx;
  } catch {
    return null;
  }
};

let effectsOff = false;
/** The screen's sound toggle: silences beeps (the TV voice is content and keeps talking). */
export const setEffectsMuted = (off: boolean) => void (effectsOff = off);

export function beep(freq: number, dur: number, wave: OscillatorType, vol: number) {
  const a = audio();
  if (!a || effectsOff) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = wave;
  o.frequency.value = freq;
  o.connect(g);
  g.connect(a.destination);
  const t = a.currentTime;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.start(t);
  o.stop(t + dur);
}

export const buzz = (pattern: number[]) => {
  // iOS has no navigator.vibrate; the app has the Taptic Engine instead (one tap, weighted by length)
  const haptics = nativePlugin("Haptics");
  if (haptics) {
    const ms = pattern.reduce((a, b, i) => (i % 2 ? a : a + b), 0);
    return void haptics.impact({ style: ms >= 200 ? "HEAVY" : ms >= 60 ? "MEDIUM" : "LIGHT" }).catch(() => {});
  }
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
};

/** Read a line aloud now in the TV voice, replacing anything being said ("" just stops it). */
export const speak = (text: string, voice?: VoiceId) => {
  Effect.runFork(text.trim() ? say({ text, voice }) : Effect.sync(hush));
};
