// Unit tests for Simon Says: judging taps, lives, speeding up, the end of the game, and that
// phones never see an open call.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import * as D from "../src/games/simon/domain";
import { Simon, rulesFrom, viewFor } from "../src/games/simon/index";
import { callLine } from "../client/src/games/simon";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all = () => true;
const env = (now: number, rng = seeded()): D.Env => ({ now, rng, present: all });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);

/** Run the countdown out and open the first call. */
const firstCall = (g: D.Simon): D.Simon => D.tick(g, env(D.READY_MS));
const deadline = (g: D.Simon) => g.timer.deadline!;
const other = (c: D.Color): D.Color => D.COLORS.find((x) => x !== c)!;

test("the call window shrinks to a floor", () => {
  assert.equal(D.windowFor("normal", 1), D.PACE.normal.first);
  assert.ok(D.windowFor("normal", 5) < D.windowFor("normal", 4));
  assert.equal(D.windowFor("normal", 200), D.PACE.normal.floor);
  assert.ok(D.windowFor("gentle", 3) > D.windowFor("fast", 3));
});

test("calls: warm-up is always Simon, never three tricks in a row, never the same color twice", () => {
  const rng = seeded(3);
  let g: Pick<D.Simon, "rules" | "call" | "tricks"> = { rules: rules(), call: null, tricks: 0 };
  let simons = 0;
  for (let i = 0; i < 400; i++) {
    const c = D.nextCall(g, rng);
    if (c.n <= D.WARMUP) assert.ok(c.simon);
    if (g.call) assert.notEqual(c.color, g.call.color);
    const tricks = c.simon ? 0 : g.tricks + 1;
    assert.ok(tricks <= D.MAX_TRICKS);
    simons += c.simon ? 1 : 0;
    g = { ...g, call: c, tricks };
  }
  assert.ok(simons > 220 && simons < 340, `Simon says about two thirds of the time (${simons}/400)`);
});

test("judging one tap", () => {
  const says: D.Call = { n: 3, color: "red", simon: true, windowMs: 3000, taps: {} };
  const trick = { ...says, simon: false };
  assert.equal(D.missOf(says, { color: "red", ms: 500 }), null);
  assert.equal(D.missOf(says, { color: "blue", ms: 500 }), "wrong");
  assert.equal(D.missOf(says, undefined), "slow");
  assert.equal(D.missOf(trick, undefined), null);
  assert.equal(D.missOf(trick, { color: "red", ms: 500 }), "tricked");
});

test("needs two players; everyone starts with the lives the lobby picked", () => {
  assert.throws(() => D.start(rules(), ["a"], env(0)));
  const g = D.start(rules({ lives: 3 }), ["a", "b", "c"], env(0));
  assert.equal(g.phase, "ready");
  assert.deepEqual(g.lives, { a: 3, b: 3, c: 3 });
  assert.throws(() => D.tap(g, "a", "red", env(10)), /Wait for Simon/);
});

test("a call closes early once everyone standing has tapped, and wrong taps knock you out", () => {
  let g = firstCall(D.start(rules(), ["a", "b", "c"], env(0)));
  assert.equal(g.phase, "call");
  const c = g.call!;
  assert.ok(c.simon && c.n === 1);
  g = D.tap(g, "a", c.color, env(D.READY_MS + 400));
  assert.equal(g.call!.taps.a.ms, 400);
  g = D.tap(g, "a", other(c.color), env(D.READY_MS + 500)); // second tap ignored
  assert.equal(g.call!.taps.a.color, c.color);
  g = D.tap(g, "b", other(c.color), env(D.READY_MS + 600));
  assert.equal(g.phase, "call");
  g = D.tap(g, "c", c.color, env(D.READY_MS + 700));
  assert.equal(g.phase, "result");
  assert.deepEqual(g.misses, { b: "wrong" });
  assert.equal(g.lives.b, 0);
  assert.equal(g.outOn.b, 1);
  assert.throws(() => D.tap(g, "a", "red", env(D.READY_MS + 800)), /Too late/);
});

test("the slow lose a life when the clock runs out; with lives left they stay in", () => {
  let g = firstCall(D.start(rules({ lives: 2 }), ["a", "b", "c"], env(0)));
  g = D.tap(g, "a", g.call!.color, env(D.READY_MS + 100));
  g = D.tick(g, env(deadline(g)));
  assert.equal(g.phase, "result");
  assert.deepEqual(g.misses, { b: "slow", c: "slow" });
  assert.deepEqual(g.lives, { a: 2, b: 1, c: 1 });
  assert.deepEqual(D.alive(g), ["a", "b", "c"]);
  // the beat after the call, then a faster one
  g = D.tick(g, env(deadline(g)));
  assert.equal(g.phase, "call");
  assert.equal(g.call!.n, 2);
  assert.ok(g.call!.windowMs < D.PACE.gentle.first);
  assert.deepEqual(g.misses, {});
});

test("tapping when Simon didn't say knocks you out; last one standing wins", () => {
  let g = firstCall(D.start(rules(), ["a", "b"], env(0)));
  g = { ...g, call: { ...g.call!, simon: false } };
  g = D.tap(g, "a", "red", env(D.READY_MS + 100));
  g = D.tick(g, env(deadline(g)));
  assert.equal(g.phase, "gameOver");
  assert.deepEqual(g.misses, { a: "tricked" });
  assert.deepEqual(g.winners, ["b"]);
  assert.equal(D.nextAlarm(g), null);
  const st = D.standings(g);
  assert.deepEqual(st.map((r) => [r.pid, r.place]), [["b", 1], ["a", 2]]);
});

test("if everyone left falls on the same call, they share the win", () => {
  let g = firstCall(D.start(rules(), ["a", "b", "c"], env(0)));
  const c = g.call!;
  g = D.tap(g, "a", other(c.color), env(D.READY_MS + 100)); // a goes out first
  g = D.tap(g, "b", c.color, env(D.READY_MS + 100));
  g = D.tap(g, "c", c.color, env(D.READY_MS + 100));
  assert.equal(g.phase, "result");
  g = D.tick(g, env(deadline(g)));
  g = D.tick(g, env(deadline(g)));
  assert.equal(g.phase, "gameOver"); // b and c were both slow on call 2
  assert.deepEqual([...g.winners].sort(), ["b", "c"]);
  assert.deepEqual(D.standings(g).map((r) => [r.pid, r.place]), [["b", 1], ["c", 1], ["a", 3]]);
  assert.deepEqual(D.standings(g).map((r) => r.score), [1, 1, 0]); // calls survived
});

test("pausing stops the clock and taps", () => {
  let g = firstCall(D.start(rules(), ["a", "b"], env(0)));
  const left = deadline(g) - (D.READY_MS + 1000);
  g = D.togglePause(g, D.READY_MS + 1000);
  assert.equal(D.nextAlarm(g), null);
  assert.throws(() => D.tap(g, "a", g.call!.color, env(D.READY_MS + 1100)), /break/);
  g = D.tick(g, env(D.READY_MS + 99_999));
  assert.equal(g.phase, "call");
  g = D.togglePause(g, 200_000);
  assert.equal(deadline(g), 200_000 + left);
});

test("leaving knocks you out and can end the game", () => {
  let g = firstCall(D.start(rules(), ["a", "b", "c"], env(0)));
  g = D.tap(g, "a", g.call!.color, env(D.READY_MS + 100));
  g = D.tap(g, "b", g.call!.color, env(D.READY_MS + 100));
  g = D.playerLeft(g, "c", env(D.READY_MS + 200)); // the rest had tapped: judge now
  assert.equal(g.phase, "result");
  assert.equal(g.lives.c, 0);
  g = D.playerLeft(g, "b", env(D.READY_MS + 300));
  assert.equal(g.phase, "gameOver");
  assert.deepEqual(g.winners, ["a"]);
});

test("a game that never ends gets called at MAX_CALLS", () => {
  let g = firstCall(D.start(rules(), ["a", "b"], env(0)));
  let now = D.READY_MS;
  for (let i = 0; i < 500 && g.phase !== "gameOver"; i++) {
    if (g.phase === "call" && g.call!.simon) {
      g = D.tap(g, "a", g.call!.color, env(now));
      g = D.tap(g, "b", g.call!.color, env(now));
    } else {
      now = deadline(g);
      g = D.tick(g, env(now, seeded(i + 1)));
    }
  }
  assert.equal(g.phase, "gameOver");
  assert.equal(g.call!.n, D.MAX_CALLS);
  assert.deepEqual(g.winners, ["a", "b"]);
});

test("views: the TV sees the call, phones only after it's judged; late joiners wait", () => {
  const ctx = fakeRoom({ players: { a: 0, b: 0, c: 0 }, now: 0 });
  const s = Simon.start(ctx, { lives: 2, pace: "fast" });
  assert.equal(s.game.rules.pace, "fast");
  s.game = firstCall(s.game);
  const tv = viewFor(ctx, s.game, { kind: "host" });
  const ph = viewFor(ctx, s.game, { kind: "player", pid: "a" });
  assert.ok(tv.call && tv.call.color === s.game.call!.color);
  assert.equal(ph.call, null);
  assert.equal(JSON.stringify(ph).includes(`"simon":`), false);
  s.game = D.tap(s.game, "a", "red", env(D.READY_MS + 50));
  const mine = viewFor(ctx, s.game, { kind: "player", pid: "a" });
  assert.equal(mine.me.tap, "red");
  assert.deepEqual(mine.tapped, ["a"]);
  assert.equal(viewFor(ctx, s.game, { kind: "player", pid: "b" }).me.tap, null);
  s.game = D.tick(s.game, env(deadline(s.game)));
  assert.ok(viewFor(ctx, s.game, { kind: "player", pid: "b" }).call);
  const late = viewFor(ctx, s.game, { kind: "player", pid: "zed" });
  assert.equal(late.me.seated, false);
});

test("only the host or helper pauses; the TV can't tap", () => {
  const ctx = fakeRoom({ players: { a: 0, b: 0 }, vip: "a", now: D.READY_MS });
  const s = Simon.start({ ...ctx, now: 0 }, {});
  Simon.tick(ctx, s);
  assert.throws(() => Simon.action(ctx, s, { kind: "player", pid: "b" }, { t: "act", scope: "game", a: "pause" }));
  assert.throws(() => Simon.action(ctx, s, { kind: "host" }, { t: "act", scope: "game", a: "simonTap", color: "red" }));
  Simon.action(ctx, s, { kind: "player", pid: "a" }, { t: "act", scope: "game", a: "pause" });
  assert.notEqual(s.game.timer.pausedLeft, null);
});

test("what Simon says out loud", () => {
  assert.equal(callLine({ color: "red", simon: true }), "Simon says tap red!");
  assert.equal(callLine({ color: "blue", simon: false }), "Tap blue!");
});
