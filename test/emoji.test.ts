// Unit tests for Emoji Riddles: the forgiving matcher, hints, scoring, choices, write-your-own,
// the deck itself, and that nothing secret reaches a screen early.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import * as D from "../src/games/emoji/domain";
import { check, firstLetters, key, shape } from "../src/games/emoji/match";
import { RIDDLES } from "../src/games/emoji/riddles";
import { rulesFrom, viewFor } from "../src/games/emoji/index";
import { EmojiView } from "../src/games/emoji/protocol";
import { Schema } from "effect";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all = () => true;
const env = (ids: string[], now = 0, rng = seeded()): D.Env => ({ now, rng, seated: ids, present: all });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);
const ids = ["mia", "leo", "ava"];

test("the matcher forgives case, articles, punctuation and small typos", () => {
  assert.equal(check("lion king", "The Lion King"), "right");
  assert.equal(check("THE LION KING!!", "The Lion King"), "right");
  assert.equal(check("the loin king", "The Lion King"), "right");
  assert.equal(check("spiderman", "Spider-Man"), "right");
  assert.equal(check("et", "E.T."), "right");
  assert.equal(check("pb & j", "Peanut Butter and Jelly", ["PB and J"]), "right");
  assert.equal(check("finding dory", "Finding Nemo", ["Finding Dory"]), "right");
  assert.equal(check("butterflie", "Butterfly"), "right");
  assert.equal(check("singing in the rain", "Singin' in the Rain"), "right");
  // short answers must be exact
  assert.notEqual(check("cup", "Up"), "right");
  assert.equal(check("up", "Up"), "right");
  assert.equal(check("car", "Cars"), "close");
});

test("near misses come back close, wrong ones don't", () => {
  assert.equal(check("lion", "The Lion King"), "close");
  assert.equal(check("lion queen", "The Lion King"), "close");
  assert.equal(check("frozn 2", "Frozen"), "close");
  assert.equal(check("toy box", "Toy Story"), "close");
  assert.equal(check("zebra", "The Lion King"), "no");
  assert.equal(check("the", "The Lion King"), "no");
  assert.equal(check("", "Frozen"), "no");
});

test("hints: word shape, then first letters", () => {
  assert.equal(shape("The Lion King"), "___ ____ ____");
  assert.equal(shape("Spider-Man"), "______-___");
  assert.equal(firstLetters("The Lion King"), "T__ L___ K___");
  assert.equal(firstLetters("singin' in the rain"), "S_____' I_ T__ R___");
  const r = RIDDLES[0];
  assert.deepEqual(D.hintsFor(r, 0), { label: null, mask: null });
  assert.equal(D.hintsFor(r, 1).mask, null);
  assert.ok(D.hintsFor(r, 1).label);
  assert.equal(D.hintsFor(r, 2).mask, shape(r.answer));
  assert.equal(D.hintsFor(r, 3).mask, firstLetters(r.answer));
});

test("the deck: unique ids, emoji only, every answer and alias matches itself, enough choices", () => {
  assert.equal(new Set(RIDDLES.map((r) => r.id)).size, RIDDLES.length);
  assert.ok(RIDDLES.filter((r) => r.deck === "kids").length >= 60, "kids deck");
  assert.ok(RIDDLES.filter((r) => r.deck === "grown").length >= 40, "grown-up deck");
  for (const r of RIDDLES) {
    assert.ok(!/\p{L}/u.test(r.emoji) && /\p{Extended_Pictographic}/u.test(r.emoji), `${r.id} is emoji only`);
    assert.equal(check(r.answer, r.answer, r.also), "right");
    for (const a of r.also ?? []) assert.equal(check(a, r.answer, r.also), "right", `${r.id}: ${a}`);
    const c = D.choicesFor(r, seeded(3));
    assert.equal(c.length, 4, `${r.id} has four choices`);
    assert.equal(new Set(c.map(key)).size, 4, `${r.id}: choices differ`);
    assert.ok(c.includes(r.answer));
  }
  // no riddle's answer is accepted for a different riddle in the same deck by accident
  for (const a of RIDDLES) for (const b of RIDDLES)
    if (a !== b && a.deck === b.deck) assert.notEqual(check(a.answer, b.answer, b.also), "right", `${a.id} vs ${b.id}`);
});

test("faster and with fewer hints scores more; first three get a bonus", () => {
  let g = D.start(rules({ riddles: 5, seconds: 60 }), env(ids));
  const answer = g.round!.riddle.answer;
  g = D.guess(g, "mia", "definitely not this", env(ids));
  assert.equal(g.round!.tries.mia.length, 1);
  g = D.guess(g, "leo", answer, env(ids));
  g = D.hint(D.hint(g));
  g = D.guess(g, "mia", answer.toUpperCase(), env(ids));
  assert.equal(g.phase, "guess");
  g = D.askChoices(g, "ava");
  assert.throws(() => D.guess(g, "ava", answer, env(ids)), /choices/);
  const right = g.round!.choices.indexOf(answer);
  g = D.pick(g, "ava", right, env(ids));
  assert.equal(g.phase, "reveal", "everyone done closes the riddle");
  const rows = g.round!.result!.rows;
  assert.deepEqual(rows.map((r) => [r.pid, r.points]), [["leo", 10 + 3], ["mia", 6 + 2], ["ava", D.CHOICE_POINTS]]);
  assert.deepEqual(g.scores, { leo: 13, mia: 8, ava: 3 });
  assert.deepEqual(g.round!.result!.misses, []);
});

test("a wrong pick from the choices ends your riddle with no points; misses keep your last try", () => {
  let g = D.start(rules({ riddles: 5, seconds: 60 }), env(ids));
  const r = g.round!.riddle;
  g = D.guess(g, "mia", "a cat in a hat", env(ids));
  g = D.askChoices(g, "leo");
  g = D.pick(g, "leo", g.round!.choices.findIndex((c) => c !== r.answer), env(ids));
  assert.throws(() => D.pick(g, "leo", 0, env(ids)), /done/);
  g = D.revealNow(g);
  assert.deepEqual(g.round!.result!.rows, []);
  assert.deepEqual(g.round!.result!.misses, [{ pid: "mia", text: "a cat in a hat" }]);
  assert.deepEqual(g.scores, {});
});

test("hints come out on the clock and the round closes when time runs out", () => {
  let g = D.start(rules({ riddles: 5, seconds: 60, hints: "auto" }), env(ids, 0));
  assert.equal(D.nextAlarm(g), 12_000);
  g = D.tick(g, env(ids, 12_000));
  assert.equal(g.round!.hints, 1);
  assert.equal(D.nextAlarm(g), 27_000);
  g = D.tick(g, env(ids, 50_000));
  assert.equal(g.round!.hints, 3);
  assert.equal(D.nextAlarm(g), 60_000);
  assert.throws(() => D.hint(g), /No more/);
  g = D.tick(g, env(ids, 60_000));
  assert.equal(g.phase, "reveal");
  // tap mode: nothing on the clock
  let t = D.start(rules({ riddles: 5, seconds: 60, hints: "tap" }), env(ids, 0));
  t = D.tick(t, env(ids, 59_000));
  assert.equal(t.round!.hints, 0);
  // off: no hints at all
  const off = D.start(rules({ hints: "off" }), env(ids));
  assert.throws(() => D.hint(off), /No more/);
});

test("a game plays the riddle count without repeats; play again brings new ones", () => {
  let g = D.start(rules({ riddles: 8, seconds: 0 }), env(ids));
  const seen = new Set<string>();
  while (g.phase !== "gameOver") {
    seen.add(g.round!.riddle.id);
    assert.equal(g.round!.riddle.deck, "kids", "kids deck by default");
    g = D.next(D.revealNow(g), env(ids));
  }
  assert.equal(seen.size, 8);
  g = D.playAgain(g, env(ids));
  assert.ok(!seen.has(g.round!.riddle.id));
  assert.deepEqual(g.scores, {});
});

test("write your own: checked riddles, writer sits out and scores per right guess, topped up from the deck", () => {
  let g = D.start(rules({ own: true, riddles: 5, seconds: 60 }), env(ids));
  assert.equal(g.phase, "write");
  assert.equal(g.writing!.ideas.mia.length, 3);
  assert.throws(() => D.write(g, "mia", { emoji: "lion", answer: "Lion", kind: "animal" }, env(ids)), /emoji/i);
  assert.throws(() => D.write(g, "mia", { emoji: "🦁a", answer: "Lion", kind: "animal" }, env(ids)), /letters/);
  assert.throws(() => D.write(g, "mia", { emoji: "🦁", answer: " ", kind: "animal" }, env(ids)), /answer/);
  assert.throws(() => D.write(g, "mia", { emoji: "🦁", answer: "Lion", kind: "dog" }, env(ids)), /kind/);
  g = D.write(g, "mia", { emoji: "🌧️🎀", answer: "Rainbow", kind: "thing" }, env(ids));
  g = D.write(g, "leo", { emoji: "🐍🪜", answer: "Snakes and Ladders", kind: "thing" }, env(ids));
  assert.equal(g.phase, "write");
  g = D.startGuessing(g, env(ids));
  assert.equal(g.phase, "guess");
  assert.equal(g.total, 5, "two own riddles plus three from the deck");
  let wrote = 0;
  while (g.phase !== "gameOver") {
    const r = g.round!;
    if (r.riddle.by) {
      wrote++;
      assert.ok(!r.window.seated.includes(r.riddle.by), "writer sits out");
      assert.throws(() => D.guess(g, r.riddle.by!, "x", env(ids)), /yours/);
      for (const p of r.window.seated) g = D.guess(g, p, r.riddle.answer, env(ids));
      assert.equal(g.phase, "reveal");
      assert.equal(g.round!.result!.writer!.points, 2);
    } else g = D.revealNow(g);
    g = D.next(g, env(ids));
  }
  assert.equal(wrote, 2);
  // each writer: 2 for their riddle; each own riddle pays 10+3 first and 10+2 second
  assert.equal((g.scores.mia ?? 0) + (g.scores.leo ?? 0) + (g.scores.ava ?? 0), 2 * 2 + 2 * (13 + 12));
});

test("writing closes by itself when everyone is in, or with nobody it plays the deck", () => {
  let g = D.start(rules({ own: true }), env(["mia", "leo"]));
  g = D.write(g, "mia", { emoji: "🌧️🎀", answer: "Rainbow", kind: "thing" }, env(["mia", "leo"]));
  g = D.write(g, "leo", { emoji: "🦈", answer: "Shark", kind: "animal" }, env(["mia", "leo"]));
  assert.equal(g.phase, "guess");
  let empty = D.start(rules({ own: true, seconds: 60 }), env(ids, 0));
  empty = D.tick(empty, env(ids, D.WRITE_MS));
  assert.equal(empty.phase, "guess");
  assert.ok(empty.total >= 1);
});

test("views: no answer, choices or other people's tries before the reveal", () => {
  const ctx = fakeRoom({ players: { mia: 0, leo: 0, ava: 0 } });
  let g = D.start(rules({ riddles: 5, seconds: 60 }), env(ids));
  const answer = g.round!.riddle.answer;
  g = D.guess(g, "mia", "my secret wrong guess", env(ids));
  g = D.askChoices(g, "leo");
  const decode = Schema.decodeUnknownSync(EmojiView);
  const tvView = viewFor(ctx, g, { kind: "host" });
  decode(tvView);
  const leak = (v: unknown) => JSON.stringify(v);
  for (const v of [tvView, viewFor(ctx, g, { kind: "player", pid: "ava" })]) {
    assert.ok(!leak(v).includes("my secret wrong guess"), "tries stay private");
    assert.ok(!leak(v).toLowerCase().includes(answer.toLowerCase()), "no answer");
    assert.equal(v.me.choices, null);
    assert.equal(v.riddle!.mask, null);
  }
  const leo = viewFor(ctx, g, { kind: "player", pid: "leo" });
  assert.equal(leo.me.choices!.length, 4);
  assert.equal(viewFor(ctx, g, { kind: "player", pid: "mia" }).me.tries[0].text, "my secret wrong guess");
  g = D.revealNow(g);
  const after = viewFor(ctx, g, { kind: "host" });
  decode(after);
  assert.equal(after.result!.answer, answer);
  assert.equal(after.result!.misses[0].text, "my secret wrong guess");
});
