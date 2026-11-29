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

export const browserVoice: Narrator = {
  say: (_id, line) =>
    Effect.callback<void>((resume) => {
      const s = typeof speechSynthesis === "undefined" ? null : speechSynthesis;
      if (!s) {
        const t = setTimeout(() => resume(Effect.void), Duration.toMillis(readingTime(line.say)));
        return Effect.sync(() => clearTimeout(t));
      }
      s.cancel();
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
      s.speak(u);
      return Effect.sync(() => { done = true; clearTimeout(guard); s.cancel(); });
    }),
};

/** Plays recorded audio when there is some, else falls back to `fallback`. */
export const recordedVoice = (fallback: Narrator): Narrator => ({
  say: (id, line) =>
    Effect.callback<boolean>((resume) => {
      const a = new Audio(voiceUrl(id, line));
      a.onended = () => resume(Effect.succeed(true));
      a.onerror = () => resume(Effect.succeed(false));
      a.play().catch(() => resume(Effect.succeed(false)));
      return Effect.sync(() => a.pause());
    }).pipe(Effect.flatMap((played) => (played ? Effect.void : fallback.say(id, line)))),
});

/** The voice in use. */
export const narrator: Narrator = recordedVoice(browserVoice);
