// Unit tests for Categories: answer matching, scoring, vetoes and rulings, the writing window,
// and the per-viewer projection (nobody sees another sheet while writing).
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/categories/domain";
import { Categories, Options, viewFor } from "../src/games/categories/index";
import { DECKS, LETTERS } from "../src/games/categories/deck";
import { fakeRoom } from "../src/kit/testing";

const seeded = (seed = 7): (() => number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const rules = (o: Record<string, unknown> = {}): D.Rules => {
  const { readAloud: _, ...r } = Options.parse(o);
  return r;
};
const withView = (g: D.CategoriesGame) => ({ ...g, readAloud: false });

function toReview(g: D.CategoriesGame, sheets: Record<string, string[]>) {
  D.tick(g, (g.rollUntil ?? 0) + 1, all);
  assert.equal(g.phase, "write");
  for (const p of g.r.seated) D.finish(g, p, sheets[p] ?? [], 0, all);
  assert.equal(g.phase, "review");
}

test("answers match ignoring case, accents, punctuation, articles and a plural s", () => {
  assert.equal(D.answerKey("The Bears!"), D.answerKey("bear"));
  assert.equal(D.answerKey("  Crème brûlée "), D.answerKey("creme brulee"));
  assert.equal(D.answerKey("a Banana"), D.answerKey("banana"));
  assert.notEqual(D.answerKey("glass"), D.answerKey("glas"));
  assert.notEqual(D.answerKey("bus"), D.answerKey("bu")); // short words keep their s
  assert.ok(D.startsRight("The Beatles", "B"));
  assert.ok(D.startsRight("The Tiger", "T"));
  assert.ok(D.startsRight("élan", "E"));
  assert.ok(!D.startsRight("cat", "K"));
});

test("dealing: letter from the deck's letters, no repeats, list size from the rules", () => {
  const rng = seeded(3);
  const g = D.newGame(rules({ deck: "easy", count: 8, rounds: 5 }), ids(4), 0, rng);
  assert.equal(g.phase, "roll");
  assert.equal(g.r.cats.length, 8);
  assert.ok(LETTERS.easy.includes(g.r.letter));
  assert.ok(g.r.cats.every((c) => DECKS.easy.includes(c)));
  const letters = new Set([g.r.letter]);
  const cats = new Set(g.r.cats.map((c) => c.text));
  for (let i = 0; i < 4; i++) {
    g.phase = "result";
    D.nextRound(g, ids(4), 0, rng);
    letters.add(g.r.letter);
    g.r.cats.forEach((c) => cats.add(c.text));
  }
  assert.equal(letters.size, 5);
  assert.equal(cats.size, 40);
  assert.throws(() => D.newGame(rules(), ["solo"], 0, rng), /at least 2/);
});

test("the letter rolls, then writing opens on the clock and closes when time is up", () => {
  const g = D.newGame(rules({ seconds: 60 }), ids(3), 1000, seeded());
  assert.equal(D.nextAlarm(g), 1000 + D.ROLL_MS);
  assert.throws(() => D.fill(g, "p0", 0, "x"), /Pencils down/);
  D.tick(g, 1000 + D.ROLL_MS, all);
  assert.equal(g.phase, "write");
  const t0 = 1000 + D.ROLL_MS;
  assert.equal(D.nextAlarm(g), t0 + 60_000);
  D.fill(g, "p0", 0, "  Bear  ");
  assert.equal(g.r.sheets.p0[0], "Bear");
  D.tick(g, t0 + 59_999, all);
  assert.equal(g.phase, "write");
  D.tick(g, t0 + 60_000, all);
  assert.equal(g.phase, "review");
  assert.throws(() => D.fill(g, "p0", 0, "late"), /Pencils down/);
});

test("writing closes when everyone awake is done; asleep phones aren't waited for; no clock means no alarm", () => {
  const g = D.newGame(rules({ seconds: 0 }), ids(3), 0, seeded());
  D.tick(g, D.ROLL_MS, all);
  assert.equal(D.nextAlarm(g), null);
  const awake: D.Present = (p) => p !== "p2";
  D.finish(g, "p0", ["a"], 0, awake);
  assert.equal(g.phase, "write");
  D.finish(g, "p1", ["b"], 0, awake);
  assert.equal(g.phase, "review");
});

test("unique valid answers score; matches don't (or score 1 each with the option); wrong letter is out", () => {
  const g = D.newGame(rules({ count: 4 }), ids(3), 0, seeded(5));
  g.r.letter = "B";
  toReview(g, {
    p0: ["Bear", "Banana", "Cat", ""],
    p1: ["bears", "Bread", "Bus", ""],
    p2: ["Bunny", "the banana", "Boat", ""],
  });
  const c0 = D.groupsFor(g, 0);
  assert.deepEqual(c0.map((x) => [x.text, x.authors.length, x.points]), [["Bear", 2, 0], ["Bunny", 1, 1]]);
  const c2 = D.groupsFor(g, 2).find((x) => x.text === "Cat")!;
  assert.equal(c2.letterOk, false);
  assert.equal(c2.valid, false);
  assert.deepEqual(D.roundPoints(g), { p0: 0, p1: 2, p2: 2 });
  const kind = { ...g, rules: { ...g.rules, matches: true } };
  assert.deepEqual(D.roundPoints(kind), { p0: 2, p1: 5, p2: 5 });
});

test("vetoes: more than half of the other players strike an answer; authors can't veto their own", () => {
  assert.equal(D.vetoesNeeded(3, 1), 2);
  assert.equal(D.vetoesNeeded(5, 1), 3);
  assert.equal(D.vetoesNeeded(30, 1), 15);
  assert.equal(D.vetoesNeeded(2, 1), 1);
  const g = D.newGame(rules({ count: 4 }), ids(5), 0, seeded());
  g.r.letter = "B";
  toReview(g, { p0: ["Blorp"], p1: ["Bee"] });
  const key = D.answerKey("Blorp");
  assert.throws(() => D.veto(g, "p0", key), /your own/);
  D.veto(g, "p1", key);
  D.veto(g, "p2", key);
  assert.equal(D.groupsFor(g, 0).find((x) => x.key === key)!.valid, true);
  D.veto(g, "p3", key);
  assert.equal(D.groupsFor(g, 0).find((x) => x.key === key)!.valid, false);
  D.veto(g, "p3", key); // tapping again takes it back
  assert.equal(D.groupsFor(g, 0).find((x) => x.key === key)!.valid, true);
  assert.throws(() => D.veto(g, "p1", "nope"), /gone/);
});

test("the host's ruling beats the letter check and the vetoes, and ruling back clears it", () => {
  const g = D.newGame(rules({ count: 4 }), ids(3), 0, seeded());
  g.r.letter = "K";
  toReview(g, { p0: ["Cat"], p1: ["Koala"] });
  const cat = D.answerKey("Cat");
  D.rule(g, cat);
  let grp = D.groupsFor(g, 0).find((x) => x.key === cat)!;
  assert.equal(grp.valid, true);
  assert.equal(grp.ruling, true);
  D.rule(g, cat);
  grp = D.groupsFor(g, 0).find((x) => x.key === cat)!;
  assert.equal(grp.valid, false);
  assert.equal(grp.ruling, null);
  const koala = D.answerKey("Koala");
  D.rule(g, koala);
  assert.equal(D.groupsFor(g, 0).find((x) => x.key === koala)!.valid, false);
});

test("review walks the list, then the round is scored; last round ends the game", () => {
  const g = D.newGame(rules({ count: 4, rounds: 1 }), ids(2), 0, seeded());
  g.r.letter = "S";
  toReview(g, { p0: ["Snake", "Soup"], p1: ["Seal", "Soup"] });
  for (let i = 0; i < 3; i++) D.nextCategory(g);
  assert.equal(g.r.review, 3);
  D.prevCategory(g);
  D.nextCategory(g);
  D.nextCategory(g);
  assert.equal(g.phase, "result");
  assert.deepEqual(g.r.deltas, { p0: 1, p1: 1 });
  assert.deepEqual(g.scores, { p0: 1, p1: 1 });
  D.nextRound(g, ids(2), 0, seeded());
  assert.equal(g.phase, "gameOver");
  D.playAgain(g, ids(3), 0, seeded());
  assert.equal(g.round, 1);
  assert.deepEqual(g.scores, { p0: 0, p1: 0, p2: 0 });
});

test("someone leaving mid-write stops the wait for them", () => {
  const g = D.newGame(rules(), ids(3), 0, seeded());
  D.tick(g, D.ROLL_MS, all);
  D.finish(g, "p0", ["x"], 0, all);
  D.finish(g, "p1", ["y"], 0, all);
  assert.equal(g.phase, "write");
  D.removePlayer(g, "p2", 0, all);
  assert.equal(g.phase, "review");
  assert.ok(!("p2" in g.scores));
});

test("while writing, a sheet only reaches its own phone; review shows everyone's answers", () => {
  const g = withView(D.newGame(rules({ count: 4 }), ids(3), 0, seeded()));
  g.r.letter = "B";
  D.tick(g, D.ROLL_MS, all);
  D.fill(g, "p0", 0, "Bear");
  D.fill(g, "p1", 0, "Bison");
  const tvView = JSON.stringify(viewFor(g, { kind: "host" }));
  assert.ok(!tvView.includes("Bear") && !tvView.includes("Bison"));
  const p1View = viewFor(g, { kind: "player", pid: "p1" });
  assert.ok(!JSON.stringify(p1View).includes("Bear"));
  assert.equal(p1View.me.sheet[0], "Bison");
  assert.equal(p1View.filled.p0, 1);
  D.finish(g, "p0", ["Bear"], 0, all);
  D.finish(g, "p1", ["Bison"], 0, all);
  D.finish(g, "p2", [], 0, all);
  const rv = viewFor(g, { kind: "host" });
  assert.deepEqual(rv.groups.map((x) => x.text), ["Bear", "Bison"]);
  assert.deepEqual(rv.blanks, ["p2"]);
});

test("module: only the host or helper runs the game; the TV can't write", () => {
  const ctx = fakeRoom({ players: { mia: 0, leo: 0, ava: 0 }, vip: "mia", now: 0 });
  const g = Categories.start(ctx, { count: 4 });
  ctx.now = D.ROLL_MS;
  Categories.tick(ctx, g);
  assert.equal(g.phase, "write");
  const act = (a: object, actor: { kind: "host" } | { kind: "player"; pid: string }) =>
    Categories.action(ctx, g, actor, { t: "act", scope: "game", ...a } as never);
  assert.throws(() => act({ a: "fill", cat: 0, text: "x" }, { kind: "host" }), /phone/);
  assert.throws(() => act({ a: "timesUp" }, { kind: "player", pid: "leo" }), /host or helper/);
  act({ a: "timesUp" }, { kind: "player", pid: "mia" });
  assert.equal(g.phase, "review");
  assert.ok(Categories.decodeAct({ t: "act", scope: "game", a: "veto", key: "bear" })._tag === "Some");
});
