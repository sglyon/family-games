// Unit tests for Freeze Dance: latency-compensated tap times, who goes out on a stop, the judge,
// speeding up, the end of the game, that phones never learn when the music stops; plus the
// clock-sync estimator the phones and TV use.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import { ClockSync, stampAct, syncReply, syncRequest } from "../src/kit/timesync";
import * as D from "../src/games/freeze/domain";
import { Freeze, rulesFrom, viewFor } from "../src/games/freeze/index";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const env = (now: number, o: Partial<D.Env> = {}): D.Env => ({ now, rng: seeded(), present: () => true, guest: () => false, ...o });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);

/** Start a game and run the countdown out: the first song is playing. */
const dancing = (ids: string[], o: Record<string, unknown> = {}, e: Partial<D.Env> = {}) => {
  const g = D.start(rules(o), ids, env(0));
  return D.tick(g, env(D.READY_MS, e));
};
const stopOf = (g: D.Freeze) => g.song!.stopAt;

test("tap times: the phone's own stamp, trusted only up to MAX_COMP before arrival", () => {
  assert.equal(D.tapTime(10_000, undefined), 10_000);
  assert.equal(D.tapTime(10_000, 9_900), 9_900);
  assert.equal(D.tapTime(10_000, 12_000), 10_000, "never later than it arrived");
  assert.equal(D.tapTime(10_000, 1_000), 10_000 - D.MAX_COMP, "a stamp from long ago is clamped");
  assert.equal(D.tapTime(10_000, NaN), 10_000);
});

test("songs get shorter and faster, and stop at a random moment inside the range", () => {
  const rng = seeded(5);
  for (const pace of ["gentle", "normal", "fast"] as const) {
    const p = D.PACE[pace];
    for (let n = 1; n < 30; n++) {
      const ms = D.songLength(pace, n, rng);
      assert.ok(ms >= p.floLo && ms <= Math.max(p.floHi, p.hi), `${pace} song ${n}: ${ms}`);
    }
    assert.ok(D.windowFor(pace, 10) < D.windowFor(pace, 1));
    assert.equal(D.windowFor(pace, 200), p.winFloor);
  }
  assert.ok(D.tempoFor(5) > D.tempoFor(1));
  assert.equal(D.tempoFor(100), 1.3);
});

test("outs: anyone who froze too soon, anyone who never froze, and the slowest", () => {
  const song = { stopAt: 1000, windowMs: 2000, taps: { a: 900, b: 1300, c: 1500, d: 1200 } };
  assert.deepEqual(D.outsOf(song, ["a", "b", "c", "d"], "one"), { a: "early", c: "slow" });
  assert.deepEqual(D.outsOf(song, ["a", "b", "c", "d", "e"], "one"), { a: "early", e: "slow" }, "the one who never froze is the slowest");
  const late = { ...song, taps: { ...song.taps, e: 3500 } };
  assert.deepEqual(D.outsOf(late, ["a", "b", "c", "d", "e"], "one"), { a: "early", e: "slow" }, "freezing after the window is too slow");
  // a big room: the slowest fifth
  const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
  const taps = Object.fromEntries(ids.map((id, i) => [id, 1100 + i * 10]));
  const out = D.outsOf({ stopAt: 1000, windowMs: 2000, taps }, ids, "auto");
  assert.deepEqual(Object.keys(out).sort(), ["p16", "p17", "p18", "p19"]);
  assert.deepEqual([2, 5, 9, 10, 20].map((n) => D.slowestOut(n, "auto")), [1, 1, 1, 2, 4]);
  // "few" is two or more, but never everyone
  assert.deepEqual([1, 2, 3, 5, 10, 20].map((n) => D.slowestOut(n, "few")), [1, 1, 2, 2, 2, 4]);
  assert.deepEqual([2, 5, 20].map((n) => D.slowestOut(n, "one")), [1, 1, 1]);
  // a tie with the last one out goes out too
  assert.deepEqual(D.outsOf({ stopAt: 1000, windowMs: 2000, taps: { a: 1200, b: 1400, c: 1400 } }, ["a", "b", "c"], "one"), { b: "slow", c: "slow" });
});

test("a whole stop: the slow wifi phone isn't judged late, the early one is out", () => {
  let g = dancing(["a", "b", "c"]);
  const stop = stopOf(g);
  // a taps before the stop (arrives before it too)
  g = D.freeze(g, "a", stop - 300, env(stop - 250));
  assert.equal(g.phase, "dance");
  // b really froze at +200ms, but on slow wifi it arrives at +700ms
  g = D.freeze(g, "b", stop + 200, env(stop + 700));
  // c froze at +400ms on fast wifi
  g = D.freeze(g, "c", stop + 400, env(stop + 420));
  assert.equal(g.phase, "result", "everyone froze: judged right away");
  assert.deepEqual(g.misses, { a: "early", c: "slow" });
  assert.equal(g.lives.a, 0);
  assert.equal(g.lives.b, 1);
  assert.deepEqual(D.reactions(g), [{ pid: "b", ms: 200 }]);
  // the pause runs out: a and c are out, b wins
  g = D.tick(g, env(g.deadline!));
  assert.equal(g.phase, "gameOver");
  assert.deepEqual(g.winners, ["b"]);
  assert.deepEqual(D.standings(g)[0], { pid: "b", score: 1, place: 1 });
});

test("the window closes on the clock when someone never freezes", () => {
  let g = dancing(["a", "b", "c"]);
  const stop = stopOf(g);
  g = D.freeze(g, "a", stop + 300, env(stop + 330));
  g = D.freeze(g, "b", stop + 500, env(stop + 530));
  assert.equal(D.nextAlarm(g), D.endOf(g));
  assert.equal(D.tick(g, env(D.endOf(g) - 1)).phase, "dance");
  g = D.tick(g, env(D.endOf(g)));
  assert.deepEqual(g.misses, { c: "slow" });
  g = D.tick(g, env(g.deadline!));
  assert.equal(g.phase, "dance", "next song");
  assert.equal(g.song!.n, 2);
  assert.deepEqual(D.alive(g), ["a", "b"]);
  assert.ok(g.song!.tempo > 1);
});

test("everyone freezing early can't knock everybody out: same song again", () => {
  let g = dancing(["a", "b"]);
  const stop = stopOf(g);
  g = D.freeze(g, "a", stop - 500, env(stop - 500));
  g = D.freeze(g, "b", stop - 400, env(stop - 400));
  assert.equal(g.song!.full, true);
  assert.equal(D.nextAlarm(g), stop, "judged right at the stop");
  g = D.tick(g, env(stop));
  assert.equal(g.phase, "result");
  assert.equal(g.redo, true);
  assert.deepEqual(D.alive(g), ["a", "b"]);
  g = D.tick(g, env(g.deadline!));
  assert.equal(g.song!.n, 1, "the same song number again");
});

test("when everyone would be out, the fastest fair freeze stays in and wins", () => {
  let g = dancing(["a", "b"], { cut: "one" });
  const stop = stopOf(g);
  g = D.freeze(g, "a", stop - 50, env(stop - 40)); // early
  g = D.freeze(g, "b", stop + 300, env(stop + 320)); // the only fair freeze, and the slowest
  assert.deepEqual(g.misses, { a: "early" });
  g = D.tick(g, env(g.deadline!));
  assert.deepEqual(g.winners, ["b"]);
});

test("taps: first one counts, guests and judge mode don't tap, no tapping in the countdown", () => {
  const g0 = D.start(rules(), ["a", "b"], env(0));
  assert.throws(() => D.freeze(g0, "a", undefined, env(10)), /Wait for the music/);
  let g = dancing(["a", "b", "c"]);
  const stop = stopOf(g);
  g = D.freeze(g, "a", stop + 100, env(stop + 120));
  assert.equal(D.freeze(g, "a", stop + 900, env(stop + 920)), g);
  const guest = (pid: string) => pid === "c";
  assert.throws(() => D.freeze(g, "c", stop, env(stop, { guest })), /judge is watching/);
  const j = dancing(["a", "b"], { mode: "judge" });
  assert.throws(() => D.freeze(j, "a", undefined, env(stopOf(j))), /statue/);
});

test("kids without phones: the judge marks them, and the result waits for Next song", () => {
  const guest = (pid: string) => pid === "kid";
  let g = dancing(["mom", "dad", "kid"], { cut: "one" }, { guest });
  const stop = stopOf(g);
  g = D.freeze(g, "mom", stop + 200, env(stop + 220, { guest }));
  g = D.freeze(g, "dad", stop + 300, env(stop + 320, { guest }));
  assert.equal(g.phase, "result", "only phone players are waited on");
  assert.deepEqual(g.misses, { dad: "slow" });
  assert.equal(g.deadline, null, "waiting on the judge");
  assert.ok(D.needsJudge(g, guest));
  g = D.mark(g, "kid", env(stop + 2000, { guest }));
  assert.deepEqual(g.misses, { dad: "slow", kid: "judged" });
  g = D.mark(g, "dad", env(stop + 2100, { guest })); // "no, Dad was fine"
  assert.deepEqual(g.misses, { kid: "judged" });
  g = D.next(g, env(stop + 3000, { guest }));
  assert.equal(g.phase, "dance", "mom and dad dance on");
  assert.deepEqual(D.alive(g), ["mom", "dad"]);
});

test("judge mode: hold the statue, then the judge picks", () => {
  let g = dancing(["a", "b", "c"], { mode: "judge" });
  const stop = stopOf(g);
  assert.equal(D.endOf(g), stop + D.HOLD_MS);
  g = D.tick(g, env(stop + D.HOLD_MS));
  assert.equal(g.phase, "result");
  assert.deepEqual(g.misses, {});
  assert.equal(g.deadline, null);
  g = D.mark(g, "b", env(stop + 5000));
  g = D.next(g, env(stop + 6000));
  assert.equal(g.phase, "dance");
  assert.deepEqual(D.alive(g), ["a", "c"]);
});

test("lives: a miss costs one, you're out at zero", () => {
  let g = dancing(["a", "b"], { lives: 2 });
  const stop = stopOf(g);
  g = D.freeze(g, "a", stop + 100, env(stop + 100));
  g = D.freeze(g, "b", stop + 600, env(stop + 600));
  assert.deepEqual(g.lives, { a: 2, b: 1 });
  g = D.tick(g, env(g.deadline!));
  assert.equal(g.phase, "dance");
  assert.deepEqual(D.alive(g), ["a", "b"]);
});

test("someone leaving mid-song can end it", () => {
  let g = dancing(["a", "b"]);
  g = D.playerLeft(g, "b", env(stopOf(g) - 1000));
  assert.equal(g.phase, "gameOver");
  assert.deepEqual(g.winners, ["a"]);
});

test("views: only the TV knows when the music stops; phones look the same until it's judged", () => {
  const ctx = fakeRoom({ players: { a: 0, b: 0, c: 0 }, now: 0 });
  const s = Freeze.start(ctx, { pace: "fast" });
  ctx.now = D.READY_MS;
  Freeze.tick(ctx, s);
  assert.equal(s.game.phase, "dance");
  const tv = viewFor(ctx, s.game, { kind: "host" });
  assert.ok(tv.song && tv.song.stopAt > ctx.now);
  const before = viewFor(ctx, s.game, { kind: "player", pid: "a" });
  assert.equal(before.song, null);
  assert.equal(before.deadline, null);
  // after the stop, with b frozen, a's phone still shows exactly the same
  ctx.now = s.game.song!.stopAt + 50;
  Freeze.action(ctx, s, { kind: "player", pid: "b" }, { t: "act", scope: "game", a: "freezeTap", sentAt: ctx.now - 30 });
  const after = viewFor(ctx, s.game, { kind: "player", pid: "a" });
  assert.deepEqual(after, before);
  assert.equal(viewFor(ctx, s.game, { kind: "player", pid: "b" }).me.frozen, true);
  assert.deepEqual(viewFor(ctx, s.game, { kind: "host" }).frozen, ["b"]);
});

test("clock sync: the quickest round trip wins, and acts get stamped", () => {
  const c = new ClockSync();
  assert.equal(c.offset(), null);
  // server is 5000ms ahead. A slow trip with lopsided delays, then a quick one.
  c.add(1000, 1000 + 5000 + 400, 1500); // 400 up, 100 down: estimate off by 150
  c.add(2000, 2000 + 5000 + 10, 2020); // 10 up, 10 down
  assert.equal(c.offset(), 5000);
  assert.equal(c.rtt(), 20);
  assert.ok(c.take(JSON.stringify({ t: "time", c: 3000, s: 8005, x: 0 }), 3010));
  assert.equal(c.offset(), 5000, "an equally quick trip doesn't replace the first");
  assert.equal(c.take('{"t":"state"}', 0), false);
  const req = syncRequest(42);
  assert.deepEqual(JSON.parse(syncReply(req, 99)!), { t: "time", c: 42, s: 99 });
  assert.equal(syncReply('{"t":"act"}', 1), null);
  assert.equal(stampAct('{"t":"act","scope":"game","a":"freezeTap"}', 123.4), '{"t":"act","scope":"game","a":"freezeTap","sentAt":123}');
  assert.equal(stampAct('{"t":"act","scope":"room","a":"kick"}', 5), '{"t":"act","scope":"room","a":"kick"}');
  assert.equal(stampAct('{"t":"act","scope":"game","a":"x"}', null), '{"t":"act","scope":"game","a":"x"}');
});
