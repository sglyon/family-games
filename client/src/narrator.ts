// The voice behind "Teach me to play": the recording made by `npm run voices` when there is one,
// else the TV voice live, else the browser's (all in voice.ts, which never lets two lines overlap:
// Back/Next start a new line while the old one's command is still running, and it is cut off).
import { voiceUrl, type TeachLine } from "../../src/kit/howto";
import type { Effect } from "effect";
import { hush, say } from "./voice";

export interface Narrator {
  /** Speaks one line; completes when it has been heard (or would have been). Interrupting stops it. */
  say(gameId: string, line: TeachLine): Effect.Effect<void>;
}

export const narrator: Narrator = {
  say: (id, line) => say({ text: line.say, recorded: voiceUrl(id, line) }),
};

/** Stops anything being said. */
export { hush };

// leaving the page (or the TV tab going away) never leaves a voice talking
if (typeof addEventListener !== "undefined") addEventListener("pagehide", hush);
