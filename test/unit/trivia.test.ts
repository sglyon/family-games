import { describe, expect, it } from "vitest";
import { BANK, CATEGORIES } from "../../src/games/trivia/bank";
import * as Q from "../../src/games/trivia/domain";
import { Refusal, type Rng } from "../../src/kit";

const seeded = (seed = 1): Rng => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const roster = (ids: string[], asleep: string[] = []): Q.Roster => ({
  ids: () => ids,
  connected: (p) => !asleep.includes(p),
  name: (p) => p.toUpperCase(),
  avatar: () => "🐶",
});

const setup = (levels: Record<string, Q.Tier>, opts: Partial<Q.QuizOpts> = {}) => {
  const q = Q.newQuiz({ questions: 5, seconds: 20, teams: false, ...opts });
  for (const [p, t] of Object.entries(levels)) Q.pickLevel(q, p, t);
  return q;
};

const right = (q: Q.Quiz, tier: Q.Tier) => Q.questionFor(Q.currentSlot(q)!, tier).correct;
const wrong = (q: Q.Quiz, tier: Q.Tier) => (right(q, tier) + 1) % Q.questionFor(Q.currentSlot(q)!, tier).choices.length;

describe("question bank", () => {
  it("has 7 questions for every category at every level", () => {
    for (const c of CATEGORIES) for (const t of Q.TIER_IDS) expect(BANK.filter((b) => b.cat === c.id && b.tier === t)).toHaveLength(7);
  });
  it("gives every question four distinct choices", () => {
    for (const b of BANK) {
      expect(b.choices, b.id).toHaveLength(4);
      expect(new Set(b.choices.map((c) => c.toLowerCase())).size, b.id).toBe(4);
    }
  });
  it("splits a leading emoji off kids' choices but leaves words and numbers alone", () => {
    const r = seeded();
    const deal = (raw: string) => Q.dealQuestion("q", "?", [raw].map((t) => ({ text: t, pic: null })), null, r);
    expect(deal("x").choices[0]).toEqual({ text: "x", pic: null });
    const cow = BANK.find((b) => b.id === "animals.little.0")!;
    expect(cow.choices[0]).toBe("🐄 Cow");
    const q = Q.newQuiz({ questions: 24, seconds: 20, teams: false });
    Q.pickLevel(q, "a", "little");
    const slots = Q.dealSlots(q, roster(["a"]), seeded(3));
    const all = slots.flatMap((s) => (s.kind === "bank" ? Q.TIER_IDS.map((t) => s.byTier[t]) : []));
    for (const qq of all) for (const c of qq.choices) {
      if (c.pic) expect(c.text, qq.text).toMatch(/[\p{L}\p{N}]/u);
      expect(c.text.startsWith(" ")).toBe(false);
    }
    const nums = all.find((x) => x.bankId === "body.little.1");
    if (nums) expect(nums.choices.map((c) => c.pic)).toContain("5️⃣");
    const temp = all.find((x) => x.bankId === "stuff.middle.4");
    if (temp) expect(temp.choices.every((c) => c.pic === null)).toBe(true);
  });
});

describe("scoring", () => {
  it("pays 500 for right plus up to 500 for speed, nothing for wrong", () => {
    expect(Q.scoreFor(true, 0, 20000)).toBe(1000);
    expect(Q.scoreFor(true, 10000, 20000)).toBe(750);
    expect(Q.scoreFor(true, 25000, 20000)).toBe(500);
    expect(Q.scoreFor(false, 0, 20000)).toBe(0);
  });
});

describe("a quiz", () => {
  it("gives little ones a longer window than grown-ups", () => {
    const q = setup({ kid: "little", mom: "grown" });
    Q.begin(q, roster(["kid", "mom"]), 1000, seeded());
    expect(q.deadlines.grown).toBe(1000 + 20000);
    expect(q.deadlines.little).toBe(1000 + 30000);
    expect(q.closesAt).toBe(q.deadlines.little);
  });

  it("times answers by the server clock and closes once everyone awake has locked in", () => {
    const r = roster(["kid", "mom", "dad"], ["dad"]);
    const q = setup({ kid: "little", mom: "grown", dad: "grown" });
    Q.begin(q, r, 0, seeded());
    Q.lockIn(q, r, "mom", right(q, "grown"), 5000);
    expect(q.phase).toBe("question");
    Q.lockIn(q, r, "kid", right(q, "little"), 6000);
    expect(q.phase).toBe("reveal");
    // mom used 5/20 of her window, kid 6/30: the kid answered relatively faster
    expect(q.outcomes.mom.points).toBe(Q.scoreFor(true, 5000, 20000) + Q.FIRST_BONUS);
    expect(q.outcomes.kid.points).toBe(Q.scoreFor(true, 6000, 30000) + Q.FIRST_BONUS);
    expect(q.outcomes.kid.points).toBeGreaterThan(q.outcomes.mom.points);
    expect(q.outcomes.dad).toEqual({ choice: null, correct: false, points: 0, first: false, ms: null });
  });

  it("keeps the first answer and ignores a second tap", () => {
    const r = roster(["a", "b"]);
    const q = setup({ a: "grown", b: "grown" });
    Q.begin(q, r, 0, seeded());
    Q.lockIn(q, r, "a", wrong(q, "grown"), 1000);
    Q.lockIn(q, r, "a", right(q, "grown"), 1200);
    expect(q.answers.a.choice).toBe(wrong(q, "grown"));
  });

  it("refuses answers after a level's window, with a little network grace", () => {
    const r = roster(["kid", "mom"]);
    const q = setup({ kid: "little", mom: "grown" });
    Q.begin(q, r, 0, seeded());
    expect(() => Q.lockIn(q, r, "mom", 0, 20000 + Q.GRACE_MS + 1)).toThrow(Refusal);
    Q.lockIn(q, r, "kid", 0, 20000 + Q.GRACE_MS + 1); // the kid's window is still open
    expect(q.answers.kid).toBeDefined();
  });

  it("gives the speed bonus to the fastest right answer in each level", () => {
    const r = roster(["k1", "k2", "g1", "g2"]);
    const q = setup({ k1: "little", k2: "little", g1: "grown", g2: "grown" });
    Q.begin(q, r, 0, seeded());
    Q.lockIn(q, r, "k1", wrong(q, "little"), 100); // fastest, but wrong
    Q.lockIn(q, r, "k2", right(q, "little"), 4000);
    Q.lockIn(q, r, "g1", right(q, "grown"), 3000);
    Q.lockIn(q, r, "g2", right(q, "grown"), 2000);
    expect(q.outcomes.k2.first).toBe(true);
    expect(q.outcomes.k1.first).toBe(false);
    expect(q.outcomes.g2.first).toBe(true);
    expect(q.outcomes.g1.first).toBe(false);
  });

  it("closes on the clock when someone never answers", () => {
    const r = roster(["a", "b"]);
    const q = setup({ a: "grown", b: "grown" });
    Q.begin(q, r, 0, seeded());
    Q.lockIn(q, r, "a", 0, 1000);
    Q.tick(q, r, 19000);
    expect(q.phase).toBe("question");
    expect(Q.nextAlarm(q)).toBe(20000 + Q.GRACE_MS);
    Q.tick(q, r, 20000 + Q.GRACE_MS);
    expect(q.phase).toBe("reveal");
  });

  it("runs every slot then finishes, and play again deals fresh questions", () => {
    const r = roster(["a"]);
    const q = setup({ a: "grown" }, { questions: 4 });
    Q.begin(q, r, 0, seeded());
    const first = q.slots.map((s) => (s.kind === "bank" ? s.byTier.grown.bankId : null));
    for (let i = 0; i < 4; i++) {
      Q.lockIn(q, r, "a", right(q, "grown"), q.openedAt + 10);
      Q.advance(q, r, q.openedAt + 50000);
    }
    expect(q.phase).toBe("final");
    expect(q.scores.a).toBeGreaterThan(4 * 1000);
    Q.playAgain(q, r, 1e7, seeded(9));
    expect(q.phase).toBe("question");
    expect(q.scores).toEqual({});
    const again = q.slots.map((s) => (s.kind === "bank" ? s.byTier.grown.bankId : null));
    expect(again.some((id) => first.includes(id))).toBe(false);
  });

  it("asks a family question to everyone but its author, spread into the deck", () => {
    const r = roster(["kid", "mom", "dad", "gran"]);
    const q = setup({ kid: "little", mom: "grown", dad: "grown", gran: "grown" }, { questions: 4 });
    Q.addQuestion(q, r, "mom", { kind: "who", text: "Who snores the loudest?", answer: "dad", wrong: [] }, "c1");
    Q.addQuestion(q, r, "kid", { kind: "quiz", text: "What is my teddy called?", answer: "Mr Buttons", wrong: ["Fluffy", " fluffy ", ""] }, "c2");
    expect(q.custom.find((c) => c.id === "c2")!.wrong).toEqual(["Fluffy"]);
    Q.begin(q, r, 0, seeded(4));
    expect(q.slots).toHaveLength(6);
    expect(q.slots[0].kind).toBe("bank");
    const at = q.slots.findIndex((s) => s.kind === "family" && s.customId === "c1");
    while (q.idx < at) {
      Q.close(q, r);
      Q.advance(q, r, 0);
    }
    const slot = Q.currentSlot(q)!;
    expect(slot.kind).toBe("family");
    if (slot.kind !== "family") return;
    expect(slot.q.choices.map((c) => c.text)).toContain("DAD");
    expect(slot.q.choices[slot.q.correct].text).toBe("DAD");
    expect(Q.canAnswer(q, "mom")).toBe(false);
    expect(() => Q.lockIn(q, r, "mom", 0, 10)).toThrow(Refusal);
    for (const p of ["kid", "dad", "gran"]) Q.lockIn(q, r, p, slot.q.correct, 10);
    expect(q.phase).toBe("reveal");
    expect(q.outcomes.mom).toBeUndefined();
  });

  it("limits how many questions one player can add", () => {
    const r = roster(["a", "b", "c"]);
    const q = setup({});
    for (let i = 0; i < Q.MAX_CUSTOM_EACH; i++) Q.addQuestion(q, r, "a", { kind: "quiz", text: `Q${i}?`, answer: "y", wrong: ["n"] }, `id${i}`);
    expect(() => Q.addQuestion(q, r, "a", { kind: "quiz", text: "more?", answer: "y", wrong: ["n"] }, "x")).toThrow(Refusal);
    expect(() => Q.removeQuestion(q, "b", "id0", false)).toThrow(Refusal);
    Q.removeQuestion(q, "a", "id0", false);
    expect(q.custom).toHaveLength(Q.MAX_CUSTOM_EACH - 1);
  });

  it("won't let you switch level after locking in", () => {
    const r = roster(["a", "b"]);
    const q = setup({ a: "grown", b: "grown" });
    Q.begin(q, r, 0, seeded());
    Q.lockIn(q, r, "a", 0, 10);
    expect(() => Q.pickLevel(q, "a", "little")).toThrow(Refusal);
  });

  it("ranks ties together", () => {
    const q = setup({});
    q.scores = { a: 900, b: 900, c: 100 };
    expect(Q.standings(q, ["c", "a", "b"]).map((x) => x.place)).toEqual([1, 1, 3]);
  });
});
