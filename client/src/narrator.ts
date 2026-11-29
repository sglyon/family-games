// The voice behind "Teach me to play". Pluggable: recorded narration per line (made by
// `npm run voices` in the TV voice), falling back to the browser's speechSynthesis.
import { Duration, Effect } from "effect";
import { voiceUrl, type TeachLine } from "../../src/kit/howto";

export interface Narrator {
  /** Speaks one line; completes when it has been heard (or would have been). Interrupting stops it. */
  say(gameId: string, line: TeachLine): Effect.Effect<void>;
}

/** Roughly how long a line takes aloud, as a fallback when nothing reports the end. */
const readingTime = (text: string) => Duration.millis(1200 + text.split(/\s+/).length * 380);

// Only one line is ever heard at a time: starting a line, or `hush`, cuts off whatever was playing
// (Back/Next start a new line while the old one's command is still running).
let cutOff: (() => void) | null = null;
const claim = (stop: () => void) => {
  hush();
  cutOff = stop;
  return () => { if (cutOff === stop) cutOff = null; };
};
/** Stops any narration that is playing; its `say` completes as if heard. */
export const hush = () => {
  const stop = cutOff;
  cutOff = null;
  stop?.();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
};

export const browserVoice: Narrator = {
  say: (_id, line) =>
    Effect.callback<void>((resume) => {
      const s = typeof speechSynthesis === "undefined" ? null : speechSynthesis;
      if (!s) {
        const t = setTimeout(() => resume(Effect.void), Duration.toMillis(readingTime(line.say)));
        return Effect.sync(() => clearTimeout(t));
      }
      const u = new SpeechSynthesisUtterance(line.say);
      u.rate = 0.92;
      u.pitch = 1.05;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(guard); resume(Effect.void); } };
      const started = Date.now();
      u.onend = finish;
      // no voice installed, or speech blocked until a tap: give people time to read it instead
      u.onerror = () => {
        const left = Duration.toMillis(readingTime(line.say)) - (Date.now() - started);
        if (left > 0) setTimeout(finish, left);
        else finish();
      };
      // some browsers never fire onend (no voices, tab hidden): don't stall the lesson
      const guard = setTimeout(finish, Duration.toMillis(readingTime(line.say)) * 2 + 4000);
      const release = claim(() => { u.onend = u.onerror = null; finish(); });
      s.speak(u);
      return Effect.sync(() => { done = true; clearTimeout(guard); release(); s.cancel(); });
    }),
};

/** Plays recorded audio when there is some, else falls back to `fallback`. */
export const recordedVoice = (fallback: Narrator): Narrator => ({
  say: (id, line) =>
    Effect.callback<boolean>((resume) => {
      const a = new Audio(voiceUrl(id, line));
      let done = false;
      const end = (played: boolean) => { if (!done) { done = true; release(); resume(Effect.succeed(played)); } };
      const stop = () => { a.onended = a.onerror = null; a.pause(); a.removeAttribute("src"); a.load(); };
      // cut off by a newer line: count it as heard so no fallback voice starts
      const release = claim(() => { stop(); end(true); });
      a.onended = () => end(true);
      a.onerror = () => end(false);
      a.play().catch(() => end(false));
      return Effect.sync(() => { done = true; release(); stop(); });
    }).pipe(Effect.flatMap((played) => (played ? Effect.void : fallback.say(id, line)))),
});

/** The voice in use. */
export const narrator: Narrator = recordedVoice(browserVoice);

// leaving the page (or the TV tab going away) never leaves a voice talking
if (typeof addEventListener !== "undefined") addEventListener("pagehide", hush);
