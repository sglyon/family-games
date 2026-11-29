// The TV reads things aloud (questions, answers, stories), for players who can't read yet,
// in the TV voice (voice.ts). Each new script replaces whatever was still being said.
import { sayAll } from "./voice";

/** Speak each line at its time (server clock; `offset` = server minus client). */
export const speakScript = (lines: ReadonlyArray<{ readonly text: string; readonly at: number }>, offset: number) =>
  sayAll(lines.map(({ text, at }) => ({ text, at: at - offset })));
