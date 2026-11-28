// The TV reads things aloud (Who Said It? answers), for players who can't read yet.
// Each new script cancels whatever was still queued from the last one.
import { Duration, Effect } from "effect";

let generation = 0;

const synth = () => (typeof speechSynthesis === "undefined" ? null : speechSynthesis);

const sayNow = (text: string) => {
  const s = synth();
  if (!s || !text.trim()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  u.pitch = 1.05;
  s.speak(u);
};

/** Speak each line at its time (server clock; `offset` = server minus client). */
export const speakScript = (lines: ReadonlyArray<{ readonly text: string; readonly at: number }>, offset: number) =>
  Effect.suspend(() => {
    const gen = ++generation;
    synth()?.cancel();
    return Effect.forEach(
      lines,
      ({ text, at }) =>
        Effect.sleep(Duration.millis(Math.max(0, at - (Date.now() + offset)))).pipe(
          Effect.andThen(Effect.sync(() => gen === generation && sayNow(text))),
        ),
      { discard: true },
    );
  });
