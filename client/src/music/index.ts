// Background music on the TV. The bed follows the game (lobby, thinking, a countdown that
// builds over a clock's last seconds, night for Moonlight Village), stings mark reveals and
// game over, and everything ducks under narration. Phones never play music.
//
// Games choose nothing by default: `bedFor` and `stingFor` read the phase and the clock.
// A game can override either with `music` / `sting` on its GameUi (client/src/games/types.ts).
import { audio } from "../sound";
import { onSpeaking } from "../voice";
import { Band } from "./player";
import { STINGS, TRACKS, type Sting, type Track } from "./tracks";

export type { Bed, Music, StingKind } from "./moods";
export { bedFor, stingFor, TENSE_SECS } from "./moods";
import type { Bed, Music, StingKind } from "./moods";

type Slot = Exclude<Bed, "off"> | StingKind;

/** The tracks each bed and sting rotates through. Spencer's picks from the House Band
 *  listening page lead each list; the rest keep a long night from repeating itself. */
export const POOLS: Record<Slot, ReadonlyArray<string>> = {
  lobby: ["shag", "wagon", "wheel"],
  think: ["moodring", "pencil", "lava"],
  tense: ["ticktock", "final", "hotseat"],
  night: ["porch"],
  reveal: ["tada", "drumroll", "twinkle"],
  fanfare: ["winners", "disco", "victory"],
};

const track = (id: string): Track | undefined => TRACKS.find((t) => t.id === id);
const sting = (id: string): Sting | undefined => STINGS.find((s) => s.id === id);

// ---------- the TV's band ----------

const band = new Band(audio);
const debug = { state: () => band.state(), stings: [] as string[] };
(globalThis as { fgMusic?: unknown }).fgMusic = debug; // tests read this to see what the TV plays
let started = false;

// The TV voice (voice.ts: recordings, the live TV voice, or browser speech) ducks the band.
let releaseDuck: (() => void) | null = null;
onSpeaking((on) => {
  if (on && !releaseDuck) releaseDuck = band.hold();
  else if (!on && releaseDuck) {
    releaseDuck();
    releaseDuck = null;
  }
});

/** Call once on the TV: renders every pool in the background, each slot's lead track first. */
export const warmUp = () => {
  if (started) return;
  started = true;
  const beds = ["lobby", "think", "tense", "night"] as const;
  const order = [0, 1, 2].flatMap((k) => beds.map((b) => POOLS[b][k]).filter((id): id is string => !!id));
  band.prepare(
    order.map(track).filter((t): t is Track => !!t),
    [...POOLS.reveal, ...POOLS.fanfare].map(sting).filter((s): s is Sting => !!s),
  );
};

// Rotation: each time a bed starts, the next track in its pool that's ready to play.
const turn: Record<string, number> = {};
let playingBed: Bed = "off";

const nextIn = <T>(slot: Slot, get: (id: string) => T | undefined, ready: (x: T) => boolean): T | undefined => {
  const pool = POOLS[slot];
  const start = turn[slot] ?? 0;
  const order = pool.map((_, k) => (start + k) % pool.length);
  // the next one in turn if it's rendered; else the next rendered one; else wait for the one in turn
  const i = order.find((j) => { const x = get(pool[j]); return x !== undefined && ready(x); }) ?? order[0];
  turn[slot] = i + 1;
  return get(pool[i]);
};

/** Play a bed. `m.track` pins a game's own track; otherwise the bed's pool rotates. */
export const setBed = (m: Music) => {
  if (m.bed === "off") {
    playingBed = "off";
    return band.play(null);
  }
  const pinned = m.track ? track(m.track) : undefined;
  const same = m.bed === playingBed && band.current !== null && (!pinned || band.current.id === pinned.id);
  playingBed = m.bed;
  const t = same ? band.current : pinned ?? nextIn(m.bed, track, (x) => band.renders.ready(x));
  band.play(t ?? null, m.intensity);
};

export const playSting = (k: StingKind) => {
  debug.stings.push(k);
  const s = nextIn(k, sting, (x) => band.renders.stingReady(x));
  if (s) void band.sting(s);
};
export const setVolume = (level: number, muted: boolean) => band.setVolume(level, muted);

/** The band's input, for TV music played outside the beds (music/floor.ts): it gets the same
 *  ducking, volume and mute. */
export const bandInput = () => band.input();

/** Duck the music while some other sound plays; call the returned function when it ends.
 *  Anything spoken through voice.ts, and browser speech, is ducked already. */
export const duckMusic = () => band.hold();

/** Whether the browser will let sound out yet (iOS and Safari need a tap first). */
export const audioUnlocked = () => audio()?.state === "running";
