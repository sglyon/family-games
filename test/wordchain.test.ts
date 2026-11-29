// Unit tests for Word Chain: words and letters, the turn rules, hearts and the oops pause,
// "doesn't count" votes, sleeping phones, picture cards, and who sees them.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import { Refusal } from "../src/kit";
import * as D from "../src/games/wordchain/domain";
import { rulesFrom, viewFor } from "../src/games/wordchain/index";
import { CATEGORIES, MIX } from "../src/games/wordchain/words";
import { handOff } from "../client/src/games/wordchain";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const env = (now = 0, asleep: string[] = [], rng = seeded()): D.Env => ({ now, rng, present: (p) => !asleep.includes(p) });
const rules = (o: Record<string, unknown> = {}) => rulesFrom({ category: "animals", seconds: 20, lives: 2, speedUp: false, ...o });
const refuses = (f: () => unknown, re: RegExp) => assert.throws(f, (e: unknown) => e instanceof Refusal && re.test(e.message));
/** A word in the bank that fits the letter (or a made-up one). */
const fit = (g: D.WordChain) =>
  CATEGORIES[g.category].words.find((w) => D.firstLetter(w.text) === g.letter && !(g.used[g.category] ?? []).includes(D.keyOf(w.text)))?.text ?? `${g.letter}zzz${Math.random().toString(36).slice(2, 6)}`.replace(/[^a-z]/g, "q");

test("letters: the hand-off skips Q, X and Z; plurals and case are the same word", () => {
  assert.equal(D.nextLetter("cat"), "t");
  assert.equal(D.nextLetter("Fox"), "o");
  assert.equal(D.nextLetter("ice cream!"), "m");
  assert.equal(D.keyOf("Cats"), D.keyOf("cat"));
  assert.notEqual(D.keyOf("grass"), D.keyOf("gras"));
  assert.equal(D.keyOf("Ice-Cream"), "icecream");
  assert.deepEqual(handOff("Fox", "o"), ["F", "o", "x"]);
  assert.deepEqual(handOff("tiger", "r"), ["tige", "r", ""]);
});

test("every category word is usable and mix deals real categories", () => {
  for (const c of Object.values(CATEGORIES)) for (const w of c.words) assert.ok(D.keyOf(w.text).length >= 2 && w.emoji, `${c.id}: ${w.text}`);
  for (const id of MIX) assert.ok(CATEGORIES[id]);
});

test("a turn: right letter, no repeats, then the next player", () => {
  const ids = ["mia", "leo", "ava"];
  let g = D.start(rules(), ids, env());
  assert.equal(g.phase, "turn");
  const first = g.turn;
  refuses(() => D.play(g, g.seats.find((p) => p !== first)!, fit(g), env()), /not your turn/);
  refuses(() => D.play(g, first, g.letter === "z" ? "apple" : "zebra", env()), /has to start with/);
  const word = fit(g);
  g = D.play(g, first, word, env(1000));
  assert.notEqual(g.turn, first);
  assert.equal(g.letter, D.nextLetter(word));
  assert.equal(g.links.length, 1);
  assert.equal(g.timer.deadline, 1000 + 20_000);
  // the same word (or its plural) can't come back
  const g2 = { ...g, letter: D.firstLetter(word) };
  refuses(() => D.play(g2, g.turn, word + "s", env()), /already said/);
});

test("running out of time costs a heart, a fresh chain starts with the one who dropped it, last one standing wins", () => {
  const ids = ["mia", "leo"];
  let g = D.start(rules({ lives: 2 }), ids, env());
  const loser = g.turn;
  g = D.play(g, loser, fit(g), env(0));
  const other = g.turn;
  g = D.tick(g, env(20_000));
  assert.equal(g.phase, "oops");
  assert.deepEqual(g.oops, { kind: "time", pid: other, word: null, out: false });
  assert.equal(g.lives[other], 1);
  g = D.tick(g, env(20_000 + D.OOPS_MS));
  assert.equal(g.phase, "turn");
  assert.equal(g.turn, other, "the one who dropped it starts");
  assert.equal(g.links.length, 0);
  g = D.tick(g, env(60_000));
  assert.equal(g.oops?.out, true);
  g = D.go(g, env(60_001));
  assert.equal(g.phase, "gameOver");
  assert.equal(g.winner, loser);
  assert.deepEqual(D.finishOrder(g), [loser, other]);
  assert.equal(D.nextAlarm(g), null);
});

test("speed-up trims a second a word, down to half the clock", () => {
  const r = rules({ seconds: 20, speedUp: true });
  assert.equal(D.turnMsFor(r, 0), 20_000);
  assert.equal(D.turnMsFor(r, 3), 17_000);
  assert.equal(D.turnMsFor(r, 50), 10_000);
  assert.equal(D.turnMsFor(rules({ seconds: 10, speedUp: true }), 9), 5_000);
});

test("doesn't count: more than half the others awake strike the last word; its author loses the heart", () => {
  const ids = ["a", "b", "c", "d", "e"];
  let g = D.start(rules(), ids, env());
  const author = g.turn;
  g = D.play(g, author, fit(g), env());
  refuses(() => D.boo(g, author, env()), /own word/);
  assert.equal(D.boosNeeded(g, () => true), 3);
  const others = ids.filter((p) => p !== author);
  g = D.boo(g, others[0], env());
  g = D.boo(g, others[0], env());
  assert.equal(g.boos.length, 0, "tap again takes it back");
  g = D.boo(g, others[0], env());
  g = D.boo(g, others[1], env());
  assert.equal(g.phase, "turn");
  // a sleeping phone's vote doesn't count, and they don't count toward the bar either
  assert.equal(D.boosNeeded(g, (p) => p !== others[3]), 2);
  g = D.boo(g, others[2], env());
  assert.equal(g.phase, "oops");
  assert.equal(g.oops?.kind, "struck");
  assert.equal(g.oops?.pid, author);
  assert.equal(g.lives[author], 1);
});

test("two players: votes can't strike, the host can", () => {
  let g = D.start(rules(), ["x", "y"], env());
  const p = g.turn;
  g = D.play(g, p, fit(g), env());
  assert.equal(D.boosNeeded(g, () => true), null);
  g = D.boo(g, g.turn, env());
  assert.equal(g.phase, "turn");
  g = D.strike(g, env());
  assert.equal(g.oops?.pid, p);
});

test("a sleeping phone's turn passes on without losing a heart", () => {
  const ids = ["mia", "leo", "ava"];
  let g = D.start(rules(), ids, env());
  const sleeper = g.turn;
  const letter = g.letter;
  g = D.tick(g, env(20_000, [sleeper]));
  assert.equal(g.phase, "turn");
  assert.notEqual(g.turn, sleeper);
  assert.equal(g.lives[sleeper], 2);
  assert.equal(g.letter, letter);
});

test("joining and leaving mid-game", () => {
  let g = D.start(rules(), ["a", "b", "c"], env());
  g = D.playerJoined(g, "d");
  assert.equal(g.lives.d, 2);
  const up = g.turn;
  g = D.playerLeft(g, up, env(5));
  assert.ok(!g.seats.includes(up));
  assert.notEqual(g.turn, up);
  assert.equal(g.timer.deadline, 5 + 20_000);
  g = D.playerLeft(D.playerLeft(g, g.seats[0], env()), g.seats[1], env());
  assert.equal(g.phase, "gameOver");
});

test("picture cards: four, at least one fits, and only the player whose turn it is sees them", () => {
  for (let seed = 1; seed < 40; seed++) {
    const g = D.start(rules({ category: "mix" }), ["a", "b"], env(0, [], seeded(seed)));
    assert.equal(g.cards.length, 4, `seed ${seed}: ${g.category} ${g.letter}`);
    const fits = g.cards.filter((c) => D.firstLetter(c.text) === g.letter);
    assert.ok(fits.length >= 1 && fits.length <= 2);
  }
  const ctx = fakeRoom({ players: { mia: 0, leo: 0 } });
  let g = D.start(rules(), ["mia", "leo"], env());
  const up = g.turn, other = g.seats.find((p) => p !== up)!;
  g = D.setHelp(D.setHelp(g, up, true), other, true);
  assert.equal(viewFor(ctx, g, { kind: "player", pid: up }).me.cards.length, 4);
  assert.equal(viewFor(ctx, g, { kind: "player", pid: other }).me.cards.length, 0);
  assert.equal(viewFor(ctx, g, { kind: "host" }).me.cards.length, 0);
  refuses(() => D.setHelp(D.start(rules({ pictures: false }), ["a", "b"], env()), "a", true), /off/);
  // a picture word can be played and carries its picture
  const card = g.cards.find((c) => D.firstLetter(c.text) === g.letter)!;
  g = D.play(g, up, card.text, env());
  assert.equal(g.links[0].emoji, card.emoji);
});

test("play again starts fresh", () => {
  let g = D.start(rules({ lives: 1 }), ["a", "b"], env());
  g = D.go(D.tick(g, env(20_000)), env(20_001));
  assert.equal(g.phase, "gameOver");
  g = D.playAgain(g, ["a", "b", "c"], env(30_000));
  assert.equal(g.phase, "turn");
  assert.equal(g.seats.length, 3);
  assert.equal(g.longest, 0);
});
