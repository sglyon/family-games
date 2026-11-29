// The one voice of the TV (and of a phone's "Read it to me" button). Everything said aloud goes
// through here, so two lines never talk over each other: starting a new line stops the old one.
//
// For each line it tries, in order: a recording made ahead of time (Teach me), the TV voice
// spoken live by the Worker (cached there, so each line is only ever made once), and last the
// browser's own speech. Other audio (background music) can listen with `onSpeaking` to duck.
import { Duration, Effect } from "effect";
import { liveVoiceUrl, type VoiceId } from "../../src/kit/howto";
import { serverUrl } from "./native";

export interface Line {
  readonly text: string;
  /** A recording of exactly these words, if there is one. */
  readonly recorded?: string;
  /** Which voice says it (default: the game-show host). */
  readonly voice?: VoiceId;
}

// ---- who is speaking (for ducking) ----

type Listener = (speaking: boolean) => void;
const listeners = new Set<Listener>();
let speaking = false;
const setSpeaking = (on: boolean) => {
  if (on === speaking) return;
  speaking = on;
  for (const l of listeners) try { l(on); } catch { /* a listener's problem */ }
  try { window.dispatchEvent(new CustomEvent("fg:voice", { detail: { speaking: on } })); } catch { /* no window */ }
};
/** Called with true when the voice starts a line and false when it goes quiet. Returns an unsubscribe. */
export const onSpeaking = (l: Listener) => (listeners.add(l), () => void listeners.delete(l));
export const isSpeaking = () => speaking;

// ---- the audio element ----

// Safari only lets an element play after a gesture has played it once, so there is exactly one,
// unlocked on the first tap (entry.ts) and reused for every line.
let el: HTMLAudioElement | null = null;
const element = () => {
  if (el) return el;
  if (typeof Audio === "undefined") return null;
  el = new Audio();
  el.preload = "auto";
  return el;
};

/** A tenth of a second of silence, to unlock the element inside a gesture. */
const silence = () => {
  const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  s(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
};
let unlocked = false;
/** Call from a tap/click handler. */
export const unlockVoice = () => {
  const a = element();
  if (!a || unlocked || speaking) return;
  unlocked = true;
  a.src = silence();
  a.play().catch(() => { unlocked = false; });
};

// ---- fetching audio (memoized, so a prefetch and the real play share one request) ----

const roomCode = () => {
  try { return location.pathname.match(/\/([A-Za-z]{4})\/?$/)?.[1]?.toUpperCase() ?? null; } catch { return null; }
};
const blobs = new Map<string, Promise<string | null>>();
const MAX_BLOBS = 80;
const getBlob = (url: string): Promise<string | null> => {
  let p = blobs.get(url);
  if (p) {
    blobs.delete(url);
    blobs.set(url, p); // most recently used goes last
    return p;
  }
  p = fetch(url)
    .then(async (r) => {
      if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("audio/")) return null;
      return URL.createObjectURL(await r.blob());
    })
    .catch(() => null);
  p.then((u) => { if (!u) blobs.delete(url); }); // let a failure be retried next time
  blobs.set(url, p);
  while (blobs.size > MAX_BLOBS) {
    const [old, op] = blobs.entries().next().value!;
    blobs.delete(old);
    op.then((u) => u && URL.revokeObjectURL(u));
  }
  return p;
};
const sources = (line: Line): string[] => {
  const out: string[] = [];
  if (line.recorded) out.push(serverUrl(line.recorded));
  const room = roomCode();
  // outside a room only Teach me lines (which carry a recording path) can be spoken live
  if (line.text.trim() && (room || line.recorded)) out.push(serverUrl(liveVoiceUrl(room, line.text, line.voice)));
  return out;
};

/** Start fetching lines that are about to be said, so they play without a pause. */
export const prefetch = (lines: ReadonlyArray<Line>) => {
  for (const l of lines) {
    const [first] = sources(l);
    if (first) void getBlob(first);
  }
};

// ---- saying one line ----

/** Roughly how long a line takes aloud, when nothing reports the end. */
const readingTime = (text: string) => 1200 + text.split(/\s+/).length * 380;
/** How long to wait for the TV voice before using the browser's instead. */
const PATIENCE_MS = 7000;

let current: { stop: () => void } | null = null;
let generation = 0;

/** Stop whatever is being said now. */
export const hush = () => {
  generation++;
  current?.stop();
  current = null;
  try { speechSynthesis.cancel(); } catch { /* no speech */ }
  setSpeaking(false);
};

const playUrl = (a: HTMLAudioElement, src: string, mine: () => boolean) =>
  Effect.callback<boolean>((resume) => {
    let done = false;
    const finish = (ok: boolean) => { if (!done) { done = true; clearTimeout(guard); resume(Effect.succeed(ok)); } };
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    a.src = src;
    // a clip that stalls forever must not stall the game
    const guard = setTimeout(() => finish(true), 60_000);
    a.play().then(() => mine() && setSpeaking(true), () => finish(false));
    current = { stop: () => { a.pause(); finish(true); } };
    return Effect.sync(() => { if (!done) { done = true; clearTimeout(guard); a.pause(); } });
  });

const browserSay = (text: string, mine: () => boolean, voice?: VoiceId) =>
  Effect.callback<void>((resume) => {
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(guard); resume(Effect.void); } };
    const s = typeof speechSynthesis === "undefined" ? null : speechSynthesis;
    const guard = setTimeout(finish, readingTime(text) * 2 + 4000);
    if (!s || !text.trim()) { clearTimeout(guard); setTimeout(finish, s ? 0 : readingTime(text)); return; }
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    // without the real voice, at least make the spooky one low and slow
    u.rate = voice === "moonlight" ? 0.82 : 0.95;
    u.pitch = voice === "moonlight" ? 0.7 : 1.05;
    const started = Date.now();
    u.onstart = () => mine() && setSpeaking(true);
    u.onend = finish;
    // no voice installed, or speech blocked until a tap: give people time to read it instead
    u.onerror = () => {
      const left = readingTime(text) - (Date.now() - started);
      if (left > 0) setTimeout(finish, left); else finish();
    };
    current = { stop: () => { s.cancel(); finish(); } };
    s.speak(u);
    return Effect.sync(() => { if (!done) { done = true; clearTimeout(guard); s.cancel(); } });
  });

/** Wait for the first source that loads, within the patience budget. */
const firstAudio = (srcs: string[]) =>
  Effect.promise(async () => {
    for (const src of srcs) {
      const u = await Promise.race([getBlob(src), new Promise<null>((r) => setTimeout(() => r(null), PATIENCE_MS))]);
      if (u) return u;
    }
    return null;
  });

/** Say one line as part of turn `gen`; finishes when it has been heard, or when a newer line takes over. */
const sayLine = (line: Line, gen: number) =>
  Effect.gen(function* () {
    const mine = () => gen === generation;
    if (!mine() || !line.text.trim()) return;
    const a = element();
    const src = a ? yield* firstAudio(sources(line)) : null;
    if (!mine()) return;
    if (a && src && (yield* playUrl(a, src, mine))) return;
    if (!mine()) return;
    yield* browserSay(line.text, mine, line.voice);
  });

/** Say these lines in order, each no earlier than its `at` (this device's clock, ms), replacing
 *  anything already being said. Completes when the last one has been heard or was cut off. */
export const sayAll = (lines: ReadonlyArray<Line & { readonly at?: number }>) =>
  Effect.suspend(() => {
    hush();
    const gen = generation;
    prefetch(lines);
    return Effect.forEach(
      lines,
      (l) =>
        Effect.sleep(Duration.millis(Math.max(0, (l.at ?? 0) - Date.now()))).pipe(
          Effect.andThen(Effect.suspend(() => (gen === generation ? sayLine(l, gen) : Effect.void))),
        ),
      { discard: true },
    ).pipe(Effect.ensuring(Effect.sync(() => { if (gen === generation) { current = null; setSpeaking(false); } })));
  });

/** Say one line now, replacing anything being said. */
export const say = (line: Line) => sayAll([line]);
