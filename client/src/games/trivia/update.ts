// Buzzer Trivia's part of the client update: the question-writing draft, the clock, and sounds.
// Functions only (no Commands at module scope): main.ts imports this file before its own
// Message union exists.
import type * as P from "../../../../src/protocol";
import { Beep, Buzz, gameAct, type Model, type Ret } from "../../main";

type Cmds = Array<NonNullable<Ret["commands"]>[number]>;
type Draft = Model["triviaDraft"];

export const emptyDraft = (open = false): Draft => ({ open, kind: "who", text: "", answer: "", wrong: ["", "", ""] });

export const editDraft = (d: Draft, field: string, value: string): Draft => {
  if (field === "kind") return { ...d, kind: value === "quiz" ? "quiz" : "who", answer: "" };
  if (field === "text") return { ...d, text: value.slice(0, 120) };
  if (field === "answer") return { ...d, answer: value.slice(0, 40) };
  const i = Number(field.replace("wrong", ""));
  return Number.isInteger(i) && i >= 0 && i < d.wrong.length ? { ...d, wrong: d.wrong.map((w, k) => (k === i ? value.slice(0, 40) : w)) } : d;
};

export const draftAct = (d: Draft) =>
  gameAct({ a: "addQuestion", kind: d.kind, text: d.text, answer: d.answer, wrong: d.kind === "quiz" ? d.wrong.filter((w) => w.trim()) : [] });

/** The latest level deadline while a question is open: the TV's countdown runs to it. */
export const deadline = (g: P.TriviaView): number | null =>
  g.phase === "question" ? Math.max(...g.levels.filter((l) => Object.values(g.playerLevels).includes(l.id)).map((l) => g.deadlines[l.id]), g.deadlines.grown) : null;

export const cues = (onTv: boolean, me: string | null, prev: P.TriviaView, g: P.TriviaView): Cmds => {
  const out: Cmds = [];
  if (onTv && g.phase === "question" && g.answered.length > prev.answered.length) out.push(Beep({ freq: 988, dur: 0.12, wave: "triangle", vol: 0.25 }));
  if (g.phase === "question" && (prev.phase !== "question" || prev.idx !== g.idx)) {
    if (onTv) out.push(Beep({ freq: 660, dur: 0.1, wave: "square", vol: 0.18 }), Beep({ freq: 880, dur: 0.16, wave: "square", vol: 0.18 }));
    out.push(Buzz({ pattern: [60] }));
  }
  if (g.phase === "reveal" && prev.phase === "question") {
    if (onTv) out.push(Beep({ freq: 523, dur: 0.12, wave: "sine", vol: 0.25 }), Beep({ freq: 784, dur: 0.22, wave: "sine", vol: 0.25 }));
    const o = me ? g.outcomes[me] : undefined;
    if (o) out.push(Buzz({ pattern: o.correct ? [40, 60, 40] : [300] }));
  }
  return out;
};
