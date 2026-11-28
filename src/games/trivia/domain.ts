// Buzzer Trivia: the domain model, free of the room and the socket.
//
// A Quiz is one aggregate: it owns each player's Level, the family's own questions, the
// deck of Slots dealt at the start, the answers locked in for the open question, and the
// scores. Every rule below holds after each command returns; the room Durable Object runs
// one command at a time, so there is no concurrent writer to version against.
//
// Ubiquitous language
// - Level: little / middle / grown. Every player answers the question for their own level,
//   so a 6-year-old and a grandparent race on equal terms.
// - Slot: one step of the quiz. A bank slot holds a question per level from one category;
//   a family slot holds a single question a player wrote, asked to everyone else.
// - Lock in: a player's one and only answer for the open slot. Its time is the server's
//   clock when the answer arrived, never the phone's.
// - Window: how long a level has to answer. Little ones get longer to read (or listen).
import { BANK, CATEGORIES, type BankQuestion } from "./bank";

export class QuizRefusal extends Error {}
const refuse = (msg: string): never => {
  throw new QuizRefusal(msg);
};

// ---------- value objects ----------

export type Tier = "little" | "middle" | "grown";
export const TIER_IDS: readonly Tier[] = ["little", "middle", "grown"];
export interface Level { id: Tier; name: string; emoji: string; ages: string; timeMult: number }
export const LEVELS: Record<Tier, Level> = {
  little: { id: "little", name: "Little ones", emoji: "🧸", ages: "5 to 8", timeMult: 1.5 },
  middle: { id: "middle", name: "Big kids", emoji: "🚲", ages: "9 to 13", timeMult: 1.25 },
  grown: { id: "grown", name: "Grown-ups", emoji: "🎓", ages: "14 and up", timeMult: 1 },
};
export const isTier = (x: unknown): x is Tier => typeof x === "string" && (TIER_IDS as readonly string[]).includes(x);

export interface Choice { text: string; pic: string | null }
export interface Question { text: string; pic: string; choices: Choice[]; correct: number; bankId: string | null }

export type Slot =
  | { kind: "bank"; cat: string; byTier: Record<Tier, Question> }
  | { kind: "family"; customId: string; author: string; q: Question };

export type CustomKind = "who" | "quiz";
/** A question a player wrote. For "who" the answer is a player id; for "quiz" it is text. */
export interface CustomQuestion { id: string; author: string; kind: CustomKind; text: string; answer: string; wrong: string[] }

export interface LockIn { choice: number; at: number; tier: Tier }
export interface Outcome { choice: number | null; correct: boolean; points: number; first: boolean; ms: number | null }

export interface QuizOpts { questions: number; seconds: number; teams: boolean }

export type QuizPhase = "setup" | "question" | "reveal" | "final";

export interface Quiz {
  phase: QuizPhase;
  opts: QuizOpts;
  levels: Record<string, Tier>;
  custom: CustomQuestion[];
  slots: Slot[];
  idx: number;
  openedAt: number;
  deadlines: Record<Tier, number>;
  closesAt: number;
  answers: Record<string, LockIn>;
  outcomes: Record<string, Outcome>;
  scores: Record<string, number>;
  usedBank: string[];
}

/** What the quiz needs to know about the people in the room (a port the room implements). */
export interface Roster {
  ids(): string[];
  connected(pid: string): boolean;
  name(pid: string): string;
  avatar(pid: string): string;
}

export type Rng = () => number;

// ---------- policies ----------

export const MAX_CUSTOM_EACH = 3;
export const MAX_CUSTOM = 24;
export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;
export const FIRST_BONUS = 100;
/** Answers that arrive this soon after a level's window shuts still count (network slack). */
export const GRACE_MS = 400;

/** Scoring: half the points for being right, the rest for how much of your window was left. */
export const scoreFor = (correct: boolean, at: number, windowMs: number): number => {
  if (!correct) return 0;
  const left = Math.max(0, Math.min(1, 1 - at / Math.max(1, windowMs)));
  return BASE_POINTS + Math.round((SPEED_POINTS * left) / 10) * 10;
};

const shuffle = <T>(a: T[], rng: Rng): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const splitPic = (raw: string): Choice => {
  const sp = raw.indexOf(" ");
  if (sp > 0) {
    const head = raw.slice(0, sp);
    if (!/[\p{L}\p{N}]/u.test(head.replace(/[⃣️]/g, "")) || /\p{Extended_Pictographic}|⃣/u.test(head))
      return { pic: head, text: raw.slice(sp + 1) };
  }
  return { pic: null, text: raw };
};

/** Deal a question with its choices in a random order. The first raw choice is the right one. */
export const dealQuestion = (text: string, pic: string, raw: Choice[], bankId: string | null, rng: Rng): Question => {
  const order = shuffle(raw.map((_, i) => i), rng);
  return { text, pic, bankId, choices: order.map((i) => raw[i]), correct: order.indexOf(0) };
};

const fromBank = (b: BankQuestion, rng: Rng) => dealQuestion(b.text, b.pic, b.choices.map(splitPic), b.id, rng);

// ---------- factory ----------

const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export const parseOpts = (raw: Record<string, unknown>): QuizOpts => ({
  questions: clampInt(raw.questions, 3, 24, 10),
  seconds: clampInt(raw.seconds, 10, 60, 20),
  teams: raw.teams === true,
});

export const newQuiz = (opts: QuizOpts): Quiz => ({
  phase: "setup",
  opts,
  levels: {},
  custom: [],
  slots: [],
  idx: 0,
  openedAt: 0,
  deadlines: { little: 0, middle: 0, grown: 0 },
  closesAt: 0,
  answers: {},
  outcomes: {},
  scores: {},
  usedBank: [],
});

// ---------- queries ----------

export const currentSlot = (q: Quiz): Slot | null => q.slots[q.idx] ?? null;

export const questionFor = (slot: Slot, tier: Tier): Question => (slot.kind === "bank" ? slot.byTier[tier] : slot.q);

/** Players who answer the open slot: everyone with a level, except the author of a family question. */
export const canAnswer = (q: Quiz, pid: string): boolean => {
  const slot = currentSlot(q);
  if (!slot || !q.levels[pid]) return false;
  return !(slot.kind === "family" && slot.author === pid);
};

const tiersInPlay = (q: Quiz, roster: Roster): Tier[] => {
  const set = new Set(roster.ids().filter((id) => q.levels[id]).map((id) => q.levels[id]));
  return set.size ? TIER_IDS.filter((t) => set.has(t)) : [...TIER_IDS];
};

export const windowMs = (q: Quiz, tier: Tier) => Math.round(q.opts.seconds * LEVELS[tier].timeMult * 1000);

// ---------- commands ----------

export const pickLevel = (q: Quiz, pid: string, tier: Tier): void => {
  if (q.phase === "question" && q.answers[pid]) refuse("You already locked in. Change after this one!");
  q.levels[pid] = tier;
};

export interface NewCustom { kind: CustomKind; text: string; answer: string; wrong: readonly string[] }

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

export const addQuestion = (q: Quiz, roster: Roster, pid: string, input: NewCustom, id: string): void => {
  if (q.phase !== "setup" && q.phase !== "final") refuse("Add questions before the quiz starts");
  if (q.custom.filter((c) => c.author === pid).length >= MAX_CUSTOM_EACH) refuse(`That's ${MAX_CUSTOM_EACH} from you. Nice!`);
  if (q.custom.length >= MAX_CUSTOM) refuse("The question box is full");
  const text = clean(input.text, 120);
  if (text.length < 3) refuse("Type a question first");
  if (input.kind === "who") {
    if (!roster.ids().includes(input.answer)) refuse("Pick who the answer is");
    if (roster.ids().length < 3) refuse("Need at least 3 players for a who-question");
    q.custom.push({ id, author: pid, kind: "who", text, answer: input.answer, wrong: [] });
    return;
  }
  const answer = clean(input.answer, 40);
  if (!answer) refuse("Type the right answer");
  const seen = new Set([answer.toLowerCase()]);
  const wrong: string[] = [];
  for (const w of input.wrong.map((x) => clean(x, 40))) {
    if (!w || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    wrong.push(w);
  }
  if (wrong.length < 1) refuse("Add at least one wrong answer");
  q.custom.push({ id, author: pid, kind: "quiz", text, answer, wrong: wrong.slice(0, 3) });
};

export const removeQuestion = (q: Quiz, pid: string, id: string, isController: boolean): void => {
  if (q.phase !== "setup" && q.phase !== "final") refuse("Too late to take it back");
  const c = q.custom.find((x) => x.id === id);
  if (!c) return;
  if (c.author !== pid && !isController) refuse("That's not your question");
  q.custom = q.custom.filter((x) => x.id !== id);
};

const dealCustom = (c: CustomQuestion, roster: Roster, rng: Rng): Slot | null => {
  if (c.kind === "quiz")
    return { kind: "family", customId: c.id, author: c.author, q: dealQuestion(c.text, "💬", [c.answer, ...c.wrong].map((text) => ({ text, pic: null })), null, rng) };
  const ids = roster.ids();
  if (!ids.includes(c.answer)) return null; // the answer left the room
  const others = shuffle(ids.filter((id) => id !== c.answer), rng).slice(0, 3);
  if (others.length < 1) return null;
  const who = (id: string): Choice => ({ text: roster.name(id), pic: roster.avatar(id) });
  return { kind: "family", customId: c.id, author: c.author, q: dealQuestion(c.text, "🏠", [c.answer, ...others].map(who), null, rng) };
};

/** Deal the deck: bank slots cycling through shuffled categories, family questions spread among them. */
export const dealSlots = (q: Quiz, roster: Roster, rng: Rng): Slot[] => {
  let used = new Set(q.usedBank);
  const fresh = (cat: string, tier: Tier) => BANK.filter((b) => b.cat === cat && b.tier === tier && !used.has(b.id));
  const cats = shuffle(CATEGORIES.map((c) => c.id), rng);
  const bank: Slot[] = [];
  for (let k = 0; k < q.opts.questions; k++) {
    const cat = cats[k % cats.length];
    if (TIER_IDS.some((t) => fresh(cat, t).length === 0)) used = new Set(); // ran dry: allow repeats again
    const byTier = {} as Record<Tier, Question>;
    for (const t of TIER_IDS) {
      const pool = fresh(cat, t);
      const b = pool[Math.floor(rng() * pool.length)];
      used.add(b.id);
      byTier[t] = fromBank(b, rng);
    }
    bank.push({ kind: "bank", cat, byTier });
  }
  q.usedBank = [...used];
  const family = shuffle(q.custom.map((c) => dealCustom(c, roster, rng)).filter((x): x is Slot => x !== null), rng);
  // spread family questions evenly through the deck, never first
  const out = [...bank];
  family.forEach((f, i) => {
    const at = Math.min(out.length, Math.round(((i + 1) * (bank.length + family.length)) / (family.length + 1)));
    out.splice(Math.max(1, at), 0, f);
  });
  return out;
};

const open = (q: Quiz, roster: Roster, now: number) => {
  q.phase = "question";
  q.openedAt = now;
  q.answers = {};
  q.outcomes = {};
  for (const t of TIER_IDS) q.deadlines[t] = now + windowMs(q, t);
  q.closesAt = Math.max(...tiersInPlay(q, roster).map((t) => q.deadlines[t]));
};

export const begin = (q: Quiz, roster: Roster, now: number, rng: Rng): void => {
  if (q.phase !== "setup") refuse("Already started");
  if (!roster.ids().some((id) => q.levels[id])) refuse("Pick a level on at least one phone first");
  q.slots = dealSlots(q, roster, rng);
  q.idx = 0;
  q.scores = {};
  open(q, roster, now);
};

const everyoneIn = (q: Quiz, roster: Roster): boolean => {
  const waiting = roster.ids().filter((id) => canAnswer(q, id) && roster.connected(id));
  return waiting.length > 0 && waiting.every((id) => q.answers[id]);
};

export const lockIn = (q: Quiz, roster: Roster, pid: string, choice: number, now: number): void => {
  if (q.phase !== "question") refuse("No question right now");
  const tier = q.levels[pid];
  if (!tier) refuse("Pick your level first");
  if (!canAnswer(q, pid)) refuse("This one's your question! Just watch.");
  if (q.answers[pid]) return; // first answer stands; double taps are ignored
  if (now > q.deadlines[tier] + GRACE_MS) refuse("Time's up!");
  const slot = currentSlot(q)!;
  const qq = questionFor(slot, tier);
  if (!Number.isInteger(choice) || choice < 0 || choice >= qq.choices.length) refuse("Pick one of the answers");
  q.answers[pid] = { choice, at: Math.max(0, now - q.openedAt), tier };
  if (everyoneIn(q, roster)) close(q, roster);
};

/** Close the open slot and score it. Fastest right answer in each level earns a bonus. */
export const close = (q: Quiz, roster: Roster): void => {
  if (q.phase !== "question") return;
  const slot = currentSlot(q)!;
  const outcomes: Record<string, Outcome> = {};
  const fastest: Partial<Record<Tier, { pid: string; at: number }>> = {};
  for (const pid of roster.ids()) {
    if (!canAnswer(q, pid)) continue;
    const a = q.answers[pid];
    if (!a) {
      outcomes[pid] = { choice: null, correct: false, points: 0, first: false, ms: null };
      continue;
    }
    const correct = a.choice === questionFor(slot, a.tier).correct;
    outcomes[pid] = { choice: a.choice, correct, points: scoreFor(correct, a.at, windowMs(q, a.tier)), first: false, ms: a.at };
    const f = fastest[a.tier];
    if (correct && (!f || a.at < f.at)) fastest[a.tier] = { pid, at: a.at };
  }
  for (const f of Object.values(fastest)) {
    if (!f) continue;
    outcomes[f.pid].first = true;
    outcomes[f.pid].points += FIRST_BONUS;
  }
  for (const [pid, o] of Object.entries(outcomes)) q.scores[pid] = (q.scores[pid] ?? 0) + o.points;
  q.outcomes = outcomes;
  q.phase = "reveal";
};

/** Apply the clock: shut the slot once every level's window has passed. */
export const tick = (q: Quiz, roster: Roster, now: number): void => {
  if (q.phase === "question" && now >= q.closesAt + GRACE_MS) close(q, roster);
};

export const nextAlarm = (q: Quiz): number | null => (q.phase === "question" ? q.closesAt + GRACE_MS : null);

export const advance = (q: Quiz, roster: Roster, now: number): void => {
  if (q.phase !== "reveal") refuse("Not yet");
  if (q.idx + 1 >= q.slots.length) {
    q.phase = "final";
    return;
  }
  q.idx++;
  open(q, roster, now);
};

export const playAgain = (q: Quiz, roster: Roster, now: number, rng: Rng): void => {
  if (q.phase !== "final") refuse("Not yet");
  q.phase = "setup";
  q.custom = q.custom.filter((c) => roster.ids().includes(c.author));
  begin(q, roster, now, rng);
};

/** Back to the setup screen with levels and family questions kept, so more can be added. */
export const backToSetup = (q: Quiz): void => {
  if (q.phase !== "final") refuse("Not yet");
  q.phase = "setup";
  q.slots = [];
  q.idx = 0;
  q.answers = {};
  q.outcomes = {};
};

export const playerLeft = (q: Quiz, roster: Roster, pid: string): void => {
  delete q.levels[pid];
  if (q.phase === "setup") q.custom = q.custom.filter((c) => c.author !== pid && !(c.kind === "who" && c.answer === pid));
  if (q.phase === "question" && everyoneIn(q, roster)) close(q, roster);
};

/** Standings, best first; ties share a place. */
export const standings = (q: Quiz, ids: string[]): Array<{ pid: string; score: number; place: number }> => {
  const rows = ids.map((pid) => ({ pid, score: q.scores[pid] ?? 0 })).sort((a, b) => b.score - a.score);
  return rows.map((r, i) => ({ ...r, place: rows.findIndex((x) => x.score === r.score) + 1 }));
};
