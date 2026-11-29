// Unit tests for Hot or Cold: temperatures, scoring, the round flow, and that guesses stay
// private until the answer is out.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import * as D from "../src/games/hotcold/domain";
import { HotCold, envOf, rulesFrom, viewFor } from "../src/games/hotcold/index";
import { QUESTIONS, ROOM_QUESTIONS } from "../src/games/hotcold/questions";
import { lanes, stripGradient } from "../client/src/games/hotcold";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all = () => true;
const env = (ids: string[], now = 0, rng = seeded()): D.Env => ({ now, rng, seated: ids, facts: { names: ids }, present: all });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);

test("temperatures by how far off", () => {
  assert.equal(D.heatOf(100, 100, "closest"), "bullseye");
  assert.equal(D.heatOf(104, 100, "closest"), "fire");
  assert.equal(D.heatOf(88, 100, "closest"), "hot");
  assert.equal(D.heatOf(130, 100, "closest"), "warm");
  assert.equal(D.heatOf(40, 100, "closest"), "cool");
  assert.equal(D.heatOf(171, 100, "closest"), "cold");
  assert.equal(D.heatOf(0, 8, "closest"), "cold");
  assert.equal(D.heatOf(9, 8, "closest"), "hot");
  assert.equal(D.heatOf(101, 100, "under"), "bust");
  assert.equal(D.heatOf(96, 100, "under"), "fire");
});

test("closest gets the bonus, ties share it, busts never do", () => {
  const rows = D.score([["a", 90], ["b", 110], ["c", 300], ["d", 100]], 100, "closest");
  assert.deepEqual(rows.map((r) => r.pid), ["d", "a", "b", "c"]);
  assert.equal(rows[0].points, D.POINTS.bullseye + D.CLOSEST_BONUS);
  assert.ok(!rows[1].closest);
  const tie = D.score([["a", 90], ["b", 110]], 100, "closest");
  assert.ok(tie.every((r) => r.closest && r.points === D.POINTS.hot + D.CLOSEST_BONUS));
  const under = D.score([["a", 101], ["b", 50], ["c", 99]], 100, "under");
  assert.deepEqual(under.map((r) => [r.pid, r.heat, r.closest]), [["c", "fire", true], ["b", "cool", false], ["a", "bust", false]]);
  assert.equal(under[2].points, 0);
});

test("the track's top puts the answer in its middle and is a round number", () => {
  const rng = seeded(11);
  for (const q of QUESTIONS) for (let i = 0; i < 20; i++) {
    const top = D.topFor(q.answer, rng);
    assert.ok(top > q.answer && top <= q.answer * 3.6 + 10, `${q.id}: ${q.answer} in 0..${top}`);
    assert.equal(top, D.niceCeil(top), `${top} is round`);
  }
});

test("a game asks every question once, room question included, and play again brings new ones", () => {
  const ids = ["mia", "leo", "ava"];
  let g = D.start(rules({ rounds: 8, seconds: 30 }), env(ids));
  const asked = [g.round.question.id];
  while (true) {
    for (const p of ids) g = D.guess(g, p, 5, env(ids));
    assert.equal(g.phase, "reveal", "everyone in closes the round");
    g = D.next(g, env(ids));
    if (g.phase === "gameOver") break;
    asked.push(g.round.question.id);
  }
  assert.equal(asked.length, 8);
  assert.equal(new Set(asked).size, 8);
  assert.equal(asked.filter((id) => id.startsWith("room-")).length, 1);
  assert.notEqual(asked[0].slice(0, 5), "room-", "never opens on a room question");
  g = D.playAgain(g, env(ids));
  assert.equal(g.phase, "guess");
  assert.deepEqual(g.scores, {});
  assert.ok(!asked.includes(g.round.question.id) || g.round.question.id.startsWith("room-"));
});

test("room questions are answered from the players", () => {
  const toes = ROOM_QUESTIONS.find((r) => r.id === "room-toes")!.make({ names: ["a", "b", "c"] });
  assert.equal(toes.answer, 30);
  const letters = ROOM_QUESTIONS.find((r) => r.id === "room-letters")!.make({ names: ["Mia", "Leo J.", "Zoë"] });
  assert.equal(letters.answer, 3 + 4 + 3);
});

test("clock, early reveal, guesses replaced, sleepers not waited for, leavers unseated", () => {
  const ids = ["mia", "leo", "ava"];
  let g = D.start(rules({ seconds: 20 }), env(ids, 1000));
  assert.equal(D.nextAlarm(g), 21000);
  g = D.guess(g, "mia", 10, env(ids));
  g = D.guess(g, "mia", 12, env(ids));
  assert.equal(g.round.window.box.mia, 12);
  assert.throws(() => D.guess(g, "mia", 1.5, env(ids)));
  assert.throws(() => D.guess(g, "mia", -1, env(ids)));
  assert.throws(() => D.guess(g, "zed", 3, env(ids)), /next round/);
  assert.equal(D.tick(g, 20999, all).phase, "guess");
  assert.equal(D.tick(g, 21000, all).phase, "reveal");
  assert.equal(D.revealNow(g).phase, "reveal");
  // leo's phone sleeps: ava's guess closes it
  const asleep = (p: string) => p !== "leo";
  assert.equal(D.guess(g, "ava", 3, { now: 2000, present: asleep }).phase, "reveal");
  // ava leaves: leo's guess closes it
  const left = D.playerLeft(g, "ava", 2000, all);
  assert.equal(D.guess(left, "leo", 3, env(ids)).phase, "reveal");
  // no clock
  const free = D.start(rules({ seconds: 0 }), env(ids));
  assert.equal(D.nextAlarm(free), null);
});

test("views: nobody sees another guess or the answer before the reveal", () => {
  const ctx = fakeRoom({ players: { mia: 0, leo: 0, ava: 0 } });
  const s = HotCold.start(ctx, { seconds: 30 });
  HotCold.action(ctx, s, { kind: "player", pid: "mia" }, { t: "act", scope: "game", a: "hcGuess", n: 42 });
  const tv = viewFor(ctx, s.game, { kind: "host" });
  const leo = viewFor(ctx, s.game, { kind: "player", pid: "leo" });
  const mia = viewFor(ctx, s.game, { kind: "player", pid: "mia" });
  for (const v of [tv, leo]) {
    assert.equal(v.result, null);
    assert.equal(v.me.guess, null);
    assert.ok(!JSON.stringify(v).includes("42"));
  }
  assert.equal(mia.me.guess, 42);
  assert.deepEqual(tv.guessed, ["mia"]);
  assert.throws(() => HotCold.action(ctx, s, { kind: "host" }, { t: "act", scope: "game", a: "hcGuess", n: 1 }), /phone/);
  assert.throws(() => HotCold.action(ctx, s, { kind: "player", pid: "leo" }, { t: "act", scope: "game", a: "reveal" }), /host/);
  HotCold.action(ctx, s, { kind: "player", pid: "mia" }, { t: "act", scope: "game", a: "reveal" }); // mia is the helper
  const after = viewFor(ctx, s.game, { kind: "player", pid: "leo" });
  assert.equal(after.phase, "reveal");
  assert.equal(after.result!.rows[0].guess, 42);
  assert.equal(after.result!.answer, s.game.round.question.answer);
});

test("envOf seats players in join order and names them", () => {
  const ctx = fakeRoom({ players: { mia: 0, leo: 1 } });
  const e = envOf(ctx);
  assert.deepEqual(e.seated, ["mia", "leo"]);
  assert.deepEqual(e.facts.names, ["mia", "leo"]);
});

test("client: heat strip bands and pawn lanes", () => {
  const g = stripGradient(100, 200, false);
  assert.ok(g.startsWith("linear-gradient(90deg, var(--hc-cold) 0.00% 15.00%"), g);
  assert.ok(g.includes("var(--hc-fire) 47.50% 52.50%"), g);
  assert.ok(g.endsWith("var(--hc-cold) 85.00% 100.00%)"), g);
  assert.ok(stripGradient(100, 200, true).endsWith("var(--hc-bust) 50.00% 100.00%)"));
  assert.deepEqual(lanes([10, 11, 12, 50], 3), [0, 1, 2, 0]);
  assert.deepEqual(lanes([10, 14, 11], 3), [0, 0, 1]);
});
