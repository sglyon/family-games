// Thinking Cap's part of the client update: turning tilts into marks, and its sounds.
import type * as P from "../../../../src/protocol";
import { Beep, Buzz, PhoneSound, send, type Model, type Ret } from "../../main";
import type { Tilt } from "./tilt";

type Cmds = Array<NonNullable<Ret["commands"]>[number]>;

export const capOf = (m: Model): P.ThinkingCapView | null => {
  const g = m.server?.game;
  return g && g.kind === "thinkingcap" ? g : null;
};

/** The card is live: counted down, not paused, not over. */
export const live = (g: P.ThinkingCapView, now: number) =>
  g.phase === "turn" && g.card !== null && g.pausedLeft === null && (g.startsAt === null || now >= g.startsAt);

/** Listen to the tilt sensor only on the guesser's phone, during their turn. */
export const wantsTilt = (m: Model): boolean => {
  const g = capOf(m);
  return m.route._tag === "Player" && m.motion === "granted" && g !== null && g.phase === "turn" && g.isGuesser;
};

export const onTilt = (m: Model, dir: Tilt): Ret => {
  const g = capOf(m);
  if (!g || !g.isGuesser || !live(g, m.now)) return { model: m };
  const verdict = dir === "down" ? "got" : "pass";
  return {
    model: m,
    commands: [
      send({ t: "act", scope: "game", a: "mark", card: g.card!.id, verdict }),
      Buzz({ pattern: verdict === "got" ? [70] : [30, 40, 30] }),
    ],
  };
};

/** Sounds for what changed between two states. */
export const cues = (onTv: boolean, me: string | null, prev: P.ThinkingCapView, next: P.ThinkingCapView): Cmds => {
  const out: Cmds = [];
  const added = next.marks.length > prev.marks.length ? next.marks[next.marks.length - 1] : null;
  if (onTv && added?.verdict === "got")
    out.push(Beep({ freq: 880, dur: 0.1, wave: "sine", vol: 0.25 }), Beep({ freq: 1320, dur: 0.15, wave: "sine", vol: 0.25 }));
  if (onTv && added?.verdict === "pass") out.push(Beep({ freq: 330, dur: 0.12, wave: "triangle", vol: 0.25 }));
  if (prev.phase === "turn" && next.phase !== "turn") {
    if (onTv) out.push(Beep({ freq: 180, dur: 0.6, wave: "sawtooth", vol: 0.3 }));
    out.push(Buzz({ pattern: [200, 100, 200] }));
  }
  if (next.phase === "turn" && prev.phase !== "turn") out.push(Buzz({ pattern: [60] }));
  if (me && next.guesser === me && prev.guesser !== me && next.phase === "ready") out.push(PhoneSound({ cue: "turn", quiet: false }));
  return out;
};
