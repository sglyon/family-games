// The voice behind "Teach me to play": the recording made by `npm run voices` when there is one,
// else the TV voice live, else the browser's (all in voice.ts, which never lets two lines overlap).
import { Effect } from "effect";
import { voiceUrl, type TeachLine } from "../../src/kit/howto";
import { say } from "./voice";

export interface Narrator {
  /** Speaks one line; completes when it has been heard (or would have been). Interrupting stops it. */
  say(gameId: string, line: TeachLine): Effect.Effect<void>;
}

export const narrator: Narrator = {
  say: (id, line) => say({ text: line.say, recorded: voiceUrl(id, line) }),
};
