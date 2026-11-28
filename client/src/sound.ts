// Tiny host-screen sound effects and phone buzzes. Browsers only allow audio after a
// gesture, so entry.ts resumes the AudioContext on the first pointerdown.
let actx: AudioContext | null = null;

export const audio = () => {
  try {
    actx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    return actx;
  } catch {
    return null;
  }
};

export function beep(freq: number, dur: number, wave: OscillatorType, vol: number) {
  const a = audio();
  if (!a) return;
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
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
};

/** Read a line aloud on the host screen (the Moonlight Village narrator). */
export const speak = (text: string) => {
  try {
    const s = window.speechSynthesis;
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.92;
    u.pitch = 1.05;
    s.speak(u);
  } catch { /* unsupported */ }
};
