// Unit tests for Hot Potato: tasks, throwing, the hidden fuse and heat, pops, both modes,
// guests acting for each other on one phone, and that the fuse and the answer never reach a screen.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom } from "../src/kit/testing";
import * as D from "../src/games/hotpotato/domain";
import { PICTURES, pictureById } from "../src/games/hotpotato/deck";
import { HotPotato, rulesFrom, viewFor } from "../src/games/hotpotato/index";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const env = (now: number, o: Partial<D.Env> = {}): D.Env => ({ now, rng: seeded(), present: () => true, deviceOf: (p) => p, ...o });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);
const P = ["a", "b", "c", "d"];

/** Start and run the countdown out: the potato is live. */
const live = (o: Record<string, unknown> = {}, seated = P, e: Partial<D.Env> = {}) => {
  const g = D.start(rules(o), seated, env(0, e));
  return D.tick(g, env(D.READY_MS, e));
};
const rightOf = (g: D.Potato) => (g.task?.kind === "tap" ? g.task.right : -1);
/** Do the holder's task at `now`. */
const doTask = (g: D.Potato, now: number, e: Partial<D.Env> = {}) =>
  g.task!.kind === "tap" ? D.tapTile(g, g.holder!, rightOf(g), env(now, e)) : D.said(D.tick(g, env(now, e)), g.holder!, env(now, e));

test("deck: every picture belongs to exactly one category", () => {
  const seen = new Map<string, string>();
  for (const c of PICTURES) for (const t of c.things) {
    assert.ok(!seen.has(t.text), `${t.text} is in ${seen.get(t.text)} and ${c.id}`);
    seen.set(t.text, c.id);
  }
});

test("tiles: four, exactly one in the category", () => {
  const rng = seeded(3);
  for (const c of PICTURES) for (let i = 0; i < 20; i++) {
    const { tiles, right } = D.dealTiles(c.id, [], rng);
    assert.equal(tiles.length, D.TILES);
    const ins = tiles.filter((t) => pictureById(c.id)!.things.some((x) => x.text === t.text));
    assert.equal(ins.length, 1);
    assert.equal(ins[0], tiles[right]);
  }
});

test("needs two players; starts with a countdown, then one holder and a lit fuse", () => {
  assert.throws(() => D.start(rules(), ["a"], env(0)));
  const g0 = D.start(rules(), P, env(0));
  assert.equal(g0.phase, "ready");
  assert.equal(g0.holder, null);
  assert.throws(() => D.tapTile(g0, "a", 0, env(10)), /Wait for the potato/);
  const g = D.tick(g0, env(D.READY_MS));
  assert.equal(g.phase, "live");
  assert.ok(P.includes(g.holder!));
  assert.ok(g.fuse.len >= D.FUSE.medium.min && g.fuse.len <= D.FUSE.medium.max);
  assert.equal(g.heat, 1);
});

test("a wrong tap locks the tiles a moment; the right one arms the throw", () => {
  const g = live({ tasks: "pictures" });
  const h = g.holder!;
  const other = P.find((p) => p !== h)!;
  assert.throws(() => D.tapTile(g, other, 0, env(5000)), /don't have the potato/);
  const wrongI = [0, 1, 2, 3].find((i) => i !== rightOf(g))!;
  const w = D.tapTile(g, h, wrongI, env(5000));
  assert.equal(w.armed, false);
  assert.deepEqual(w.task!.kind === "tap" && w.task.wrong, [wrongI]);
  assert.throws(() => D.tapTile(w, h, rightOf(w), env(5500)), /Hot hands/);
  assert.throws(() => D.throwPotato(w, h, other, env(5500)), /right picture first/);
  const r = D.tapTile(w, h, rightOf(w), env(5000 + D.WRONG_MS));
  assert.equal(r.armed, true);
});

test("throwing: to anyone but yourself and not straight back; surprise picks for you", () => {
  let g = live({ tasks: "pictures" });
  const first = g.holder!;
  g = doTask(g, 5000);
  assert.throws(() => D.throwPotato(g, first, first, env(5000)));
  const to = P.find((p) => p !== first)!;
  g = D.throwPotato(g, first, to, env(5000));
  assert.equal(g.holder, to);
  assert.equal(g.from, first);
  assert.equal(g.passes[first], 1);
  assert.equal(g.throws, 1);
  assert.ok(!D.targets(g, env(5000)).includes(first), "no throwing straight back");
  g = doTask(g, 6000);
  assert.throws(() => D.throwPotato(g, to, first, env(6000)), /Not straight back/);
  g = D.throwPotato(g, to, null, env(6000));
  assert.ok(g.holder !== to && g.holder !== first);
});

test("with two players you can throw it back", () => {
  let g = live({ tasks: "pictures" }, ["a", "b"]);
  const h = g.holder!, o = h === "a" ? "b" : "a";
  g = D.throwPotato(doTask(g, 5000), h, o, env(5000));
  g = D.throwPotato(doTask(g, 6000), o, h, env(6000));
  assert.equal(g.holder, h);
});

test("next-player mode: the right answer sends it round the circle", () => {
  let g = live({ tasks: "pictures", pass: "next" });
  const h = g.holder!;
  g = doTask(g, 5000);
  assert.equal(g.holder, P[(P.indexOf(h) + 1) % P.length]);
});

test("say rounds: the button wakes after a moment, then you can throw", () => {
  let g = live({ tasks: "say" });
  const h = g.holder!;
  assert.equal(g.task!.kind, "say");
  assert.throws(() => D.said(g, h, env(D.READY_MS + 100)), /out loud first/);
  assert.equal(D.nextAlarm(g), D.READY_MS + D.SAY_MS, "the room wakes the game when the button arms");
  g = D.tick(g, env(D.READY_MS + D.SAY_MS));
  assert.equal(g.task!.kind === "say" && g.task.ready, true);
  g = D.said(g, h, env(D.READY_MS + D.SAY_MS));
  assert.equal(g.armed, true);
});

test("mix alternates pictures and say-it rounds, without repeating categories", () => {
  const rng = seeded(11);
  const used: string[] = [];
  for (let n = 1; n <= 8; n++) {
    const r = D.nextRound(rules({ tasks: "mix" }), n, used, rng);
    assert.equal(r.kind, n % 2 ? "tap" : "say");
    assert.ok(!used.includes(`${r.kind}:${r.cat}`));
    used.push(`${r.kind}:${r.cat}`);
  }
  for (let i = 0; i < 50; i++) assert.ok(!["state", "cereal", "country"].includes(D.nextRound(rules({ tasks: "say" }), 2, [], rng).cat), "hard prompts stay off by default");
});

test("heat climbs as the fuse burns, the alarm follows it, and the fuse pops on the holder", () => {
  let g = live({ tasks: "pictures" });
  const end = g.fuse.timer.deadline!;
  const len = g.fuse.len;
  assert.equal(D.nextAlarm(g), end - Math.floor(len * (1 - D.HEAT_AT[0])));
  g = D.tick(g, env(end - Math.floor(len * (1 - D.HEAT_AT[0]))));
  assert.equal(g.heat, 2);
  g = D.tick(g, env(end - Math.floor(len * (1 - D.HEAT_AT[1]))));
  assert.equal(g.heat, 3);
  assert.equal(D.nextAlarm(g), end);
  const h = g.holder!;
  g = D.tick(g, env(end));
  assert.equal(g.phase, "boom");
  assert.equal(g.popped, h);
  assert.equal(g.burns[h], 1);
  g = D.tick(g, env(end + D.POP_MS));
  assert.equal(g.phase, "ready");
  assert.equal(g.round!.n, 2);
  g = D.tick(g, env(end + D.POP_MS + D.READY_MS));
  assert.equal(g.holder, h, "the next round starts with whoever popped");
});

test("pausing stops the fuse and the alarm", () => {
  let g = live();
  const left = g.fuse.timer.deadline! - 6000;
  g = D.togglePause(g, 6000);
  assert.equal(D.nextAlarm(g), null);
  assert.throws(() => D.tapTile(g, g.holder!, 0, env(6000)), /paused/);
  g = D.togglePause(g, 60_000);
  assert.equal(g.fuse.timer.deadline, 60_000 + left);
});

/** Pop the current holder: run the fuse out and the pause after it. */
const popRound = (g: D.Potato): D.Potato => {
  const end = g.fuse.timer.deadline!;
  const b = D.tick(g, env(end));
  return D.tick(b, env(end + D.POP_MS));
};

test("rounds mode: after the last round, fewest pops win", () => {
  let g = live({ rounds: 3, tasks: "pictures" });
  const popped: string[] = [];
  for (let r = 0; r < 3; r++) {
    popped.push(g.holder!);
    g = popRound(g);
    if (g.phase === "ready") g = D.tick(g, env(g.timer.deadline!));
  }
  assert.equal(g.phase, "gameOver");
  const least = Math.min(...P.map((p) => g.burns[p]));
  assert.deepEqual([...g.winners].sort(), P.filter((p) => g.burns[p] === least).sort());
  assert.ok(g.winners.every((w) => !popped.includes(w) || g.burns[w] === least));
  assert.equal(D.standings(g)[0].place, 1);
});

test("knock-out mode: a pop puts you out, last one standing wins", () => {
  let g = live({ mode: "out", tasks: "pictures" });
  const out: string[] = [];
  while (g.phase !== "gameOver") {
    out.push(g.holder!);
    g = popRound(g);
    if (g.phase === "ready") {
      g = D.tick(g, env(g.timer.deadline!));
      assert.ok(!out.includes(g.holder!), "the knocked out never hold it again");
    }
  }
  assert.equal(out.length, P.length - 1);
  assert.deepEqual(g.winners, P.filter((p) => !out.includes(p)));
  assert.equal(D.standings(g)[0].pid, g.winners[0]);
  assert.equal(D.standings(g).at(-1)!.pid, out[0], "first out comes last");
});

test("guests: anyone on the holder's phone can act for them", () => {
  const dev = (p: string) => (p === "kid" ? "mom" : p);
  let g = live({ tasks: "pictures" }, ["mom", "kid", "dad"], { deviceOf: dev, rng: seeded(1) });
  // force the potato onto the kid
  g = { ...g, holder: "kid", from: null };
  assert.ok(D.handles(g, "mom", { deviceOf: dev }));
  assert.throws(() => D.tapTile(g, "dad", rightOf(g), env(5000, { deviceOf: dev })), /don't have the potato/);
  g = D.tapTile(g, "mom", rightOf(g), env(5000, { deviceOf: dev }));
  g = D.throwPotato(g, "mom", "mom", env(5000, { deviceOf: dev }));
  assert.equal(g.holder, "mom", "throwing to someone on the same phone is fine");
  assert.equal(g.passes.kid, 1, "the throw counts for the kid");
});

test("someone holding it leaves: it jumps to the next player; too few left ends the game", () => {
  let g = live({ tasks: "pictures" });
  const h = g.holder!;
  g = D.playerLeft(g, h, env(5000));
  assert.ok(g.holder && g.holder !== h);
  assert.ok(g.out.includes(h));
  let two = live({}, ["a", "b"]);
  two = D.playerLeft(two, "a", env(5000));
  assert.equal(two.phase, "gameOver");
  assert.deepEqual(two.winners, ["b"]);
});

test("views: the fuse and the right tile never leave the server; tiles go to the TV and the holder's phone", () => {
  const ctx = fakeRoom({ players: { a: 0, b: 0, c: 0 }, now: 0, guests: { c: "a" } });
  const s = HotPotato.start(ctx, { tasks: "pictures" });
  ctx.now = D.READY_MS;
  HotPotato.tick(ctx, s);
  s.game = { ...s.game, holder: "c" };
  const tvv = viewFor(ctx, s.game, { kind: "host" });
  const json = JSON.stringify(tvv);
  assert.ok(!json.includes(String(s.game.fuse.timer.deadline)), "no fuse deadline on the wire");
  assert.ok(!/"right"|"len"/.test(json));
  assert.equal(tvv.task?.kind, "tap");
  const carrier = viewFor(ctx, s.game, { kind: "player", pid: "a" });
  assert.equal(carrier.me.hot, true, "the guest's carrier phone is hot");
  assert.equal(carrier.task?.kind, "tap");
  const b = viewFor(ctx, s.game, { kind: "player", pid: "b" });
  assert.equal(b.me.hot, false);
  assert.equal(b.task, null);
  assert.deepEqual(HotPotato.waitingOn!(ctx, s), ["c"]);
});
