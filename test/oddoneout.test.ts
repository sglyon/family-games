// Unit tests for Odd One Out's domain and per-viewer projection. Run: npm run test:unit
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/oddoneout/domain";
import { rulesFrom, viewFor } from "../src/games/oddoneout/index";
import { WORD_PAIRS } from "../src/games/oddoneout/words";

// deterministic rng
const seeded = (seed = 7): D.Rng => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);

function playToVote(g: D.OddOneOutGame, now = 0) {
  for (const p of g.r.seated) D.markSeen(g, p, now, all);
  assert.equal(g.phase, "clues");
  const turns = D.totalTurns(g);
  for (let i = 0; i < turns; i++) D.nextClue(g, now, all);
  assert.equal(g.phase, "vote");
}

test("odd one count scales with the table and is never more than a third", () => {
  assert.equal(D.oddCountFor(3, 0), 1);
  assert.equal(D.oddCountFor(8, 0), 1);
  assert.equal(D.oddCountFor(12, 0), 2);
  assert.equal(D.oddCountFor(30, 0), 3);
  assert.equal(D.oddCountFor(4, 3), 1);
  assert.equal(D.oddCountFor(5, 2), 2);
  assert.equal(D.oddCountFor(7, 3), 3);
  assert.equal(D.lapsFor(5, 0), 2);
  assert.equal(D.lapsFor(30, 0), 1);
});

test("dealing: odd ones never speak first, everyone seated, pairs not repeated", () => {
  const rng = seeded(3);
  for (let k = 0; k < 50; k++) {
    const g = D.newGame(rules(), ids(3 + (k % 28)), rng);
    assert.equal(g.r.seated.length, 3 + (k % 28));
    assert.ok(!g.r.odd.includes(g.r.seated[0]), "first speaker is a regular");
    assert.equal(g.r.odd.length, D.oddCountFor(g.r.seated.length, 0));
  }
  const g = D.newGame(rules({ rounds: 8 }), ids(4), rng);
  const seen = new Set([g.r.pair]);
  for (let i = 0; i < 7; i++) { g.phase = "result"; D.nextRound(g, ids(4), rng); seen.add(g.r.pair); }
  assert.equal(seen.size, 8);
});

test("cards: regulars share the word, blank odd one gets the category, close odd one gets the close word", () => {
  const g = D.newGame(rules(), ids(5), seeded(1));
  const pair = WORD_PAIRS[g.r.pair];
  const odd = g.r.odd[0];
  const reg = g.r.seated.find((p) => p !== odd)!;
  assert.deepEqual(D.cardFor(g, reg), { kind: "word", word: pair.main });
  assert.deepEqual(D.cardFor(g, odd), { kind: "odd", category: pair.category });
  const c = D.newGame(rules({ mode: "close" }), ids(5), seeded(1));
  const cp = WORD_PAIRS[c.r.pair];
  assert.deepEqual(D.cardFor(c, c.r.odd[0]), { kind: "word", word: cp.close });
  assert.equal(D.cardFor(c, "latecomer"), null);
});

test("secrets never reach the TV or another phone before the round ends", () => {
  for (const mode of ["blank", "close"]) {
    const g = D.newGame(rules({ mode }), ids(6), seeded(5));
    const pair = WORD_PAIRS[g.r.pair];
    const odd = g.r.odd[0];
    const leaks = (v: unknown, who: string, allowed: string[]) => {
      const json = JSON.stringify(v);
      for (const w of [pair.main.word, pair.close.word, pair.category]) {
        if (allowed.includes(w)) continue;
        assert.ok(!json.includes(`"${w}"`), `${who} sees ${w} in ${g.phase}`);
      }
      assert.ok(!json.includes(`"odd":[`), `${who} sees the odd list in ${g.phase}`);
    };
    const check = () => {
      leaks(viewFor(g, { kind: "host" }), "TV", []);
      for (const p of g.r.seated) {
        const mine = D.cardFor(g, p)!;
        const allowed = mine.kind === "word" ? [mine.word.word] : [mine.category];
        leaks(viewFor(g, { kind: "player", pid: p }), p === odd ? "odd one" : p, allowed);
      }
    };
    check();
    for (const p of g.r.seated) D.markSeen(g, p, 0, all);
    check();
    for (let i = 0; i < D.totalTurns(g); i++) D.nextClue(g, 0, all);
    check();
    // everyone votes for the odd one, so it goes to guessing; the word is still hidden from the TV
    for (const p of g.r.seated) if (p !== odd) D.castVote(g, p, odd, all, seeded(2));
    if (g.phase === "vote") D.countVotes(g, seeded(2));
    assert.equal(g.phase, "guess");
    const tv = viewFor(g, { kind: "host" });
    assert.ok(!JSON.stringify(tv).includes(`"${pair.main.word}"`), "TV doesn't show the word while the odd one guesses");
    assert.deepEqual(tv.guessers, [odd]);
    assert.equal(viewFor(g, { kind: "player", pid: odd }).me.choices.length, 6);
    assert.equal(viewFor(g, { kind: "player", pid: g.r.seated[0] }).me.choices.length, 0);
  }
});

test("scoring: spotters +1, escaped odd one +3", () => {
  const g = D.newGame(rules(), ids(4), seeded(9));
  playToVote(g);
  const odd = g.r.odd[0];
  const regs = g.r.seated.filter((p) => p !== odd);
  // two regulars vote for a third regular, one for the odd one, the odd one votes too
  D.castVote(g, regs[0], regs[2], all, seeded());
  D.castVote(g, regs[1], regs[2], all, seeded());
  D.castVote(g, regs[2], odd, all, seeded());
  D.castVote(g, odd, regs[0], all, seeded());
  assert.equal(g.phase, "result");
  assert.deepEqual(g.r.caught, [regs[2]]);
  assert.equal(g.scores[odd], D.POINTS.escape);
  assert.equal(g.scores[regs[2]], D.POINTS.spot);
  assert.equal(g.scores[regs[0]], 0);
});

test("a caught odd one can steal the win by naming the word", () => {
  const g = D.newGame(rules(), ids(4), seeded(11));
  playToVote(g);
  const odd = g.r.odd[0];
  for (const p of g.r.seated) D.castVote(g, p, p === odd ? g.r.seated.find((x) => x !== odd)! : odd, all, seeded());
  assert.equal(g.phase, "guess");
  const right = g.r.choices.findIndex((w) => w.word === WORD_PAIRS[g.r.pair].main.word);
  assert.ok(right >= 0);
  assert.throws(() => D.guessWord(g, g.r.seated.find((x) => x !== odd)!, right), D.Refusal);
  D.guessWord(g, odd, right);
  assert.equal(g.phase, "result");
  assert.equal(g.scores[odd], D.POINTS.steal);
  assert.equal(viewFor(g, { kind: "host" }).reveal!.guesses[odd].right, true);
});

test("ties at the cut-off catch everyone tied; no votes catches no one", () => {
  assert.deepEqual(D.whoIsCaught({ a: "x", b: "y" }, 1).sort(), ["x", "y"]);
  assert.deepEqual(D.whoIsCaught({ a: "x", b: "x", c: "y" }, 1), ["x"]);
  assert.deepEqual(D.whoIsCaught({}, 1), []);
});

test("you can't vote for yourself or out of turn; changing your vote is fine", () => {
  const g = D.newGame(rules(), ids(5), seeded(4));
  assert.throws(() => D.castVote(g, "p0", "p1", all, seeded()), /isn't open/);
  playToVote(g);
  assert.throws(() => D.castVote(g, "p0", "p0", all, seeded()), /yourself/);
  D.castVote(g, "p0", "p1", all, seeded());
  D.castVote(g, "p0", "p2", all, seeded());
  assert.equal(g.r.votes.p0, "p2");
});

test("clue turns skip sleeping phones and time out on the clock", () => {
  const g = D.newGame(rules({ clueLaps: 1, clueSeconds: 10 }), ids(4), seeded(6));
  for (const p of g.r.seated) D.markSeen(g, p, 0, all);
  const asleep = g.r.seated[1];
  D.nextClue(g, 0, (p) => p !== asleep);
  assert.equal(D.speaker(g), g.r.seated[2]);
  D.tick(g, 5_000, all);
  assert.equal(D.speaker(g), g.r.seated[2]);
  D.tick(g, 10_001, all);
  assert.equal(D.speaker(g), g.r.seated[3]);
});

test("reveal waits only for awake phones", () => {
  const g = D.newGame(rules(), ids(4), seeded(8));
  const [a, b, c, d] = g.r.seated;
  const awake: D.Present = (p) => p !== d;
  D.markSeen(g, a, 0, awake); D.markSeen(g, b, 0, awake);
  assert.equal(g.phase, "reveal");
  D.markSeen(g, c, 0, awake);
  assert.equal(g.phase, "clues");
});

test("players leaving: speaker leaves passes the turn on, last odd one leaving calls the round off", () => {
  const g = D.newGame(rules({ clueLaps: 1 }), ids(5), seeded(12));
  for (const p of g.r.seated) D.markSeen(g, p, 0, all);
  D.nextClue(g, 0, all);
  const spk = D.speaker(g)!, next = g.r.seated[2];
  if (!g.r.odd.includes(spk)) {
    D.removePlayer(g, spk, 0, all, seeded());
    assert.equal(D.speaker(g), next);
  }
  for (const o of [...g.r.odd]) D.removePlayer(g, o, 0, all, seeded());
  assert.equal(g.phase, "result");
  assert.equal(g.r.voided, true);
  assert.ok(Object.values(g.r.deltas).every((n) => n === 0));
});

test("rounds end in game over; play again resets scores", () => {
  const g = D.newGame(rules({ rounds: 3 }), ids(3), seeded(13));
  for (let i = 0; i < 3; i++) {
    playToVote(g);
    D.countVotes(g, seeded());
    assert.equal(g.phase, "result");
    D.nextRound(g, ids(3), seeded());
  }
  assert.equal(g.phase, "gameOver");
  D.playAgain(g, ids(3), seeded());
  assert.equal(g.round, 1);
  assert.ok(Object.values(g.scores).every((n) => n === 0));
});

test("word list: no duplicate words, every pair has two different emoji", () => {
  const words = WORD_PAIRS.flatMap((p) => [p.main.word, p.close.word]);
  assert.equal(new Set(words).size, words.length);
  for (const p of WORD_PAIRS) assert.notEqual(p.main.emoji, p.close.emoji);
});
