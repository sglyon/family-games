// Unit tests for Story Chain's domain and per-viewer projection.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom, fakeRoster } from "../src/kit/testing";
import * as D from "../src/games/storychain/domain";
import { decide, rulesFrom, viewFor } from "../src/games/storychain/index";
import { ENDS, MIDDLES, STARTS } from "../src/games/storychain/sparks";
import type { Actor } from "../src/types";

const seeded = (seed = 7): D.Env["rng"] => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const room = (n: number, asleep: string[] = []) => ({ players: Object.fromEntries(ids(n).map((p) => [p, 0])), asleep });
const env = (n: number, now = 0, rng = seeded(), asleep: string[] = []): D.Env => ({ now, rng, roster: fakeRoster(room(n, asleep)) });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);
const P = (pid: string): Actor => ({ kind: "player", pid });
const HOST: Actor = { kind: "host" };

/** Everyone holding a story writes a line, until writing is over. */
const writeAll = (g: D.StoryChain, e: D.Env, text = (pid: string, k: number) => `line ${k} by ${pid}`): D.StoryChain => {
  let k = 0;
  while (g.phase === "write") {
    const holders = g.stories.filter((s) => s.turn !== null).map((s) => s.turn!);
    for (const pid of holders) g = D.addLine(g, pid, text(pid, k++), e);
  }
  return g;
};

test("sparks: plenty of each kind, no repeats, all short enough", () => {
  for (const list of [STARTS, MIDDLES, ENDS]) {
    assert.equal(new Set(list).size, list.length);
    for (const t of list) assert.ok(t.length <= D.MAX_LINE, t);
  }
  assert.ok(STARTS.length >= 25 && MIDDLES.length >= 40 && ENDS.length >= 20);
});

test("big rooms split into even stories; every writer gets at least one line", () => {
  assert.deepEqual(D.formStories(ids(9), 4).map((s) => s.length), [3, 3, 3]);
  assert.deepEqual(D.formStories(ids(30), 4).map((s) => s.length), [4, 4, 4, 4, 4, 4, 3, 3]);
  assert.deepEqual(D.formStories(ids(3), 6).map((s) => s.length), [3]);
  const g = D.newGame(rules({ lines: 6, perStory: 6 }), env(30));
  assert.equal(g.stories.length, 5);
  assert.ok(g.stories.every((s) => s.length === 6 && s.turn === s.writers[0] && s.sparks.length === D.SPARKS));
  assert.deepEqual(g.stories.flatMap((s) => s.writers).sort(), ids(30).sort());
});

test("the story passes around its writers in order, skipping sleeping phones and never the same writer twice", () => {
  assert.equal(D.nextWriter(["a", "b", "c"], "a", () => true), "b");
  assert.equal(D.nextWriter(["a", "b", "c"], "c", () => true), "a");
  assert.equal(D.nextWriter(["a", "b", "c"], "a", (p) => p !== "b"), "c");
  assert.equal(D.nextWriter(["a", "b", "c"], "a", (p) => p === "a"), "b", "everyone else asleep: still not a twice");
  assert.equal(D.nextWriter(["a"], "a", () => true), "a");
  const e = env(3);
  let g = D.newGame(rules({ lines: 6 }), e);
  const order = g.stories[0].writers;
  const seen: string[] = [];
  while (g.phase === "write") {
    const s = g.stories[0];
    seen.push(s.turn!);
    g = D.addLine(g, s.turn!, `line ${seen.length}`, e);
  }
  assert.deepEqual(seen, [...order, ...order]);
  assert.equal(g.phase, "read");
});

test("only the writer holding a story may add to it, and an empty line is refused", () => {
  const e = env(4);
  const g = D.newGame(rules(), e);
  const s = g.stories[0];
  const other = s.writers.find((p) => p !== s.turn)!;
  assert.throws(() => D.addLine(g, other, "Hi", e), /Not your turn/);
  assert.throws(() => D.addLine(g, s.turn!, "   ", e), /Write a line/);
  const g2 = D.addLine(g, s.turn!, "  A   dragon\nsneezed.  ", e);
  assert.equal(g2.stories[0].lines[0].text, "A dragon sneezed.");
  assert.notEqual(g2.stories[0].turn, s.turn);
});

test("a turn that runs out of time gets its first spark, and the story moves on", () => {
  const e0 = env(3, 0);
  const g = D.newGame(rules({ seconds: 45 }), e0);
  const s = g.stories[0];
  assert.equal(D.nextAlarm(g), 45_000);
  assert.equal(D.settle(g, env(3, 44_999)), g);
  const g2 = D.settle(g, env(3, 45_000));
  const line = g2.stories[0].lines[0];
  assert.deepEqual(line, { by: s.turn, text: s.sparks[0], auto: true });
  assert.equal(g2.stories[0].timer.deadline, 90_000);
});

test("no clock: the helper can skip a stuck turn, other players can't", () => {
  const ctx = fakeRoom({ players: { p0: 0, p1: 0, p2: 0 }, vip: "p0" });
  const g = D.newGame(rules({ seconds: 0 }), env(3));
  assert.equal(D.nextAlarm(g), null);
  assert.throws(() => decide(ctx, g, P("p1"), { t: "act", scope: "game", a: "scSkip", story: 0 }), /host or helper/);
  const g2 = decide(ctx, g, HOST, { t: "act", scope: "game", a: "scSkip", story: 0 });
  assert.equal(g2.stories[0].lines.length, 1);
  assert.ok(g2.stories[0].lines[0].auto);
});

test("while writing, no screen sees any line but the one before the holder's", () => {
  const ctx = fakeRoom({ players: Object.fromEntries(ids(9).map((p) => [p, 0])) });
  const e = env(9);
  let g = D.newGame(rules({ lines: 6, perStory: 3 }), e);
  let k = 0;
  while (g.phase === "write") {
    for (const s of g.stories.filter((x) => x.turn !== null)) g = D.addLine(g, s.turn!, `SECRET-${k++}`, e);
    if (g.phase !== "write") break;
    const tv = JSON.stringify(viewFor(ctx, g, HOST));
    assert.ok(!tv.includes("SECRET-"), "TV sees no lines while writing");
    for (const pid of ids(9)) {
      const v = viewFor(ctx, g, P(pid));
      const held = D.storyHeldBy(g, pid);
      const allowed = held ? D.lastLine(held)?.text : undefined;
      const seen = JSON.stringify(v).match(/SECRET-\d+/g) ?? [];
      assert.deepEqual(seen, allowed ? [allowed] : [], `${pid} sees only the line before theirs`);
      if (held) assert.equal(v.me.writing?.prev, allowed);
    }
  }
  // reading: stories arrive one at a time
  assert.equal(g.phase, "read");
  assert.equal(viewFor(ctx, g, HOST).told.length, 1);
  g = D.readNext(g, e);
  assert.equal(viewFor(ctx, g, P("p3")).told.length, 2);
});

test("reading times give each line its own beat after the title", () => {
  const s: D.Story = { id: 0, writers: ["a"], length: 2, lines: [{ by: "a", text: "abc", auto: false }, { by: "a", text: "de", auto: false }], turn: null, timer: { deadline: null, pausedLeft: null }, sparks: [] };
  assert.deepEqual(D.readTimes(s, 1000), [1000 + D.READ_LEAD_MS, 1000 + D.READ_LEAD_MS + D.beatMs("abc")]);
  assert.equal(D.readEnd(s, 1000), 1000 + D.READ_LEAD_MS + D.beatMs("abc") + D.beatMs("de"));
});

test("read every story, then vote for the funniest (never your own)", () => {
  const e = env(8);
  let g = writeAll(D.newGame(rules({ perStory: 4, lines: 6 }), e), e);
  assert.equal(g.phase, "read");
  assert.equal(g.stories.length, 2);
  g = D.readAgain(g, env(8, 500));
  assert.equal(g.shownAt, 500);
  g = D.readNext(g, e);
  assert.equal(g.show, 1);
  g = D.readNext(g, e);
  assert.equal(g.phase, "vote");
  const [a, b] = g.stories;
  assert.throws(() => D.voteFunniest(g, a.writers[0], a.id, e), /your story/);
  // each story can only vote for the other one
  for (const p of a.writers) g = D.voteFunniest(g, p, b.id, e);
  for (const p of b.writers.slice(0, -1)) g = D.voteFunniest(g, p, a.id, e);
  assert.equal(g.phase, "vote", "still waiting on one voter");
  g = D.voteFunniest(g, b.writers.at(-1)!, a.id, e);
  assert.equal(g.phase, "end");
  assert.deepEqual(D.funniest(g).sort(), [a.id, b.id].sort(), "a tie: both are funniest");
  assert.deepEqual(D.tallyOf(g), { [String(a.id)]: 4, [String(b.id)]: 4 });
  const again = D.playAgain(g, e);
  assert.equal(again.phase, "write");
  assert.ok(again.stories.every((s) => s.lines.length === 0));
});

test("one story: no vote, straight to the end", () => {
  const e = env(3);
  let g = writeAll(D.newGame(rules({ lines: 6 }), e), e);
  g = D.readNext(g, e);
  assert.equal(g.phase, "end");
  assert.deepEqual(D.funniest(g), []);
});

test("someone holding the story leaves: it passes on; a late joiner joins the smallest story", () => {
  const e = env(5);
  let g = D.newGame(rules({ perStory: 3, lines: 6 }), e);
  const small = g.stories.find((s) => s.writers.length === 2)!;
  g = D.playerJoined(g, "late");
  assert.deepEqual(g.stories.find((s) => s.id === small.id)!.writers, [...small.writers, "late"]);
  const s = g.stories[0];
  const holder = s.turn!;
  const after = s.writers[(s.writers.indexOf(holder) + 1) % s.writers.length];
  g = D.playerLeft(g, holder, e);
  assert.equal(g.stories[0].turn, after);
  assert.ok(!g.stories[0].writers.includes(holder));
  // the whole story leaves: it ends with what it has
  for (const p of [...g.stories[0].writers]) g = D.playerLeft(g, p, e);
  assert.equal(g.stories[0].turn, null);
});

test("30 players, random play with clocks and sleepy phones, always finishes", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = seeded(seed);
    const n = 2 + Math.floor(rng() * 29);
    const asleep = ids(n).filter(() => rng() < 0.15);
    let now = 0;
    const E = () => ({ now, rng, roster: fakeRoster(room(n, asleep)) });
    let g = D.newGame(rules({ lines: 6, perStory: 3 + Math.floor(rng() * 4), seconds: 45 }), E());
    let guard = 0;
    while (g.phase === "write" && guard++ < 10_000) {
      const holders = g.stories.filter((s) => s.turn !== null && !asleep.includes(s.turn)).map((s) => s.turn!);
      const pid = holders[Math.floor(rng() * holders.length)];
      if (pid && rng() < 0.7) g = D.addLine(g, pid, `x${guard}`, E());
      else {
        now = D.nextAlarm(g) ?? now;
        g = D.settle(g, E());
      }
    }
    assert.equal(g.phase, "read", `seed ${seed}`);
    assert.ok(g.stories.every((s) => s.lines.length === s.length), `seed ${seed}: every story full`);
  }
});
