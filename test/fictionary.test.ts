// Unit tests for Fictionary's domain and per-viewer projection.
import { test } from "vitest";
import assert from "node:assert/strict";
import { fakeRoom, fakeRoster } from "../src/kit/testing";
import * as D from "../src/games/fictionary/domain";
import { decide, rulesFrom, viewFor } from "../src/games/fictionary/index";
import { GROWN, KIDS } from "../src/games/fictionary/words";

const seeded = (seed = 7): D.Env["rng"] => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const room = (n: number, asleep: string[] = []) => ({ players: Object.fromEntries(ids(n).map((p) => [p, 0])), asleep });
const env = (n: number, now = 0, rng = seeded(), asleep: string[] = []): D.Env => ({ now, rng, roster: fakeRoster(room(n, asleep)) });
const rules = (o: Record<string, unknown> = {}) => rulesFrom(o);
const fakesOf = (g: D.Fictionary) => g.r.ballot.filter((e) => e.source !== "real");

test("word packs: every word has a real meaning, three different fakes, and no duplicates", () => {
  const all = [...KIDS, ...GROWN];
  assert.equal(new Set(all.map((w) => w.word)).size, all.length);
  for (const w of all) {
    assert.ok(w.real.length <= D.MAX_TEXT, w.word);
    assert.equal(new Set([w.real, ...w.fakes]).size, 4, w.word);
    for (const f of w.fakes) assert.ok(f.length <= D.MAX_TEXT, f);
  }
  assert.ok(KIDS.length >= 30 && GROWN.length >= 30);
});

test("everyone writes in a small room; big rooms take turns, fewest-written first", () => {
  const g = D.newGame(rules(), env(5));
  assert.deepEqual([...g.r.writers].sort(), ids(5));
  const rng = seeded(3);
  const count: Record<string, number> = {};
  let wrote: Record<string, number> = {};
  for (let k = 0; k < 4; k++) {
    const ws = D.pickWriters(ids(20), wrote, 8, rng);
    assert.equal(ws.length, 8);
    for (const p of ws) count[p] = (count[p] ?? 0) + 1;
    wrote = { ...count };
  }
  // 32 turns over 20 players: everyone wrote once or twice, nobody three times
  assert.ok(ids(20).every((p) => (count[p] ?? 0) >= 1 && (count[p] ?? 0) <= 2));
});

test("the ballot merges matching fakes, pads from the box, and catches the real meaning", () => {
  const word = KIDS[0];
  const { ballot, knew } = D.buildBallot(word, [["a", "A tiny dragon"], ["b", "a TINY dragon!"], ["c", word.real.toLowerCase()]], seeded());
  assert.deepEqual(knew, ["c"]);
  const dragon = ballot.find((e) => e.source === "player")!;
  assert.deepEqual(dragon.authors, ["a", "b"]);
  assert.equal(ballot.length, D.MIN_BALLOT, "padded to the minimum with box fakes");
  assert.equal(ballot.filter((e) => e.source === "real").length, 1);
  assert.deepEqual(ballot.map((e) => e.id), ["A", "B", "C", "D"]);
  // a kid tapping a box fake is still its author, and the box doesn't add it twice
  const b2 = D.buildBallot(word, [["a", word.fakes[0]]], seeded()).ballot;
  const picked = b2.filter((e) => e.text === word.fakes[0]);
  assert.equal(picked.length, 1);
  assert.deepEqual(picked[0].authors, ["a"]);
});

test("scoring: 2 for finding it, 1 per player fooled to each author, 3 for knowing it", () => {
  const ballot: D.Entry[] = [
    { id: "A", text: "x", source: "player", authors: ["a", "b"] },
    { id: "B", text: "real", source: "real", authors: [] },
    { id: "C", text: "y", source: "box", authors: [] },
  ];
  const d = D.score(ballot, [["c", "A"], ["d", "A"], ["a", "B"], ["e", "C"]], ["f"]);
  assert.deepEqual(d, { a: 2 + 2, b: 2, f: 3 });
});

test("a full round: write, vote, reveal, with the rules enforced", () => {
  let g = D.newGame(rules({ writeSeconds: 60 }), env(3, 0));
  assert.equal(g.phase, "write");
  assert.equal(D.nextAlarm(g), 60_000);
  assert.throws(() => D.submitFake(g, "p0", "   ", env(3)), /Write a meaning/);
  g = D.submitFake(g, "p0", "A sort of hat", env(3));
  g = D.takeBack(g, "p0");
  assert.equal(g.phase, "write");
  g = D.submitFake(g, "p0", "A sort of hat", env(3));
  g = D.submitFake(g, "p1", "A sort of boat", env(3));
  assert.equal(g.phase, "write", "still waiting for p2");
  g = D.submitFake(g, "p2", "A noisy bird", env(3));
  assert.equal(g.phase, "vote", "closes when everyone is in");
  assert.equal(D.nextAlarm(g), 60_000, "vote clock starts at close");
  const p0s = D.mine(g, "p0")[0];
  assert.throws(() => D.castVote(g, "p0", p0s, env(3)), /That's yours/);
  assert.throws(() => D.castVote(g, "p0", "Z", env(3)), /isn't on the list/);
  const real = D.realEntry(g)!.id;
  g = D.castVote(g, "p0", real, env(3));
  g = D.castVote(g, "p1", p0s, env(3));
  g = D.castVote(g, "p2", real, env(3));
  assert.equal(g.phase, "reveal");
  assert.deepEqual(g.r.deltas, { p0: 2 + 1, p2: 2 });
  assert.equal(g.scores.p0, 3);
});

test("clocks and sleeping phones close the windows", () => {
  let g = D.newGame(rules({ writeSeconds: 60 }), env(4));
  g = D.submitFake(g, "p0", "One", env(4));
  g = D.settle(g, env(4, 30_000));
  assert.equal(g.phase, "write");
  g = D.settle(g, env(4, 60_000));
  assert.equal(g.phase, "vote");
  assert.ok(g.r.ballot.length >= D.MIN_BALLOT);
  // two phones asleep: the other two voting is enough
  g = D.castVote(g, "p0", D.realEntry(g)!.id, env(4, 61_000, seeded(), ["p2", "p3"]));
  g = D.castVote(g, "p1", D.realEntry(g)!.id, env(4, 61_000, seeded(), ["p2", "p3"]));
  assert.equal(g.phase, "reveal");
});

test("no clock: only everyone-in or the helper closes writing", () => {
  let g = D.newGame(rules({ writeSeconds: 0 }), env(3));
  assert.equal(D.nextAlarm(g), null);
  g = D.settle(g, env(3, 10_000_000));
  assert.equal(g.phase, "write");
  g = D.openVote(g, env(3));
  assert.equal(g.phase, "vote");
  assert.equal(D.nextAlarm(g), null);
});

test("a player leaving stops the wait but their fake stays on the ballot", () => {
  let g = D.newGame(rules(), env(3));
  g = D.submitFake(g, "p0", "Left behind", env(3));
  g = D.submitFake(g, "p1", "Still here", env(3));
  g = D.playerLeft(g, "p2", { ...env(3), roster: fakeRoster(room(2)) });
  assert.equal(g.phase, "vote");
  g = D.playerLeft(g, "p0", { ...env(3), roster: fakeRoster(room(2)) });
  assert.ok(g.r.ballot.some((e) => e.text === "Left behind"));
});

test("game runs the set number of words, then play again starts fresh scores", () => {
  let g = D.newGame(rules({ rounds: 3, writeSeconds: 0 }), env(3));
  const words = new Set<string>();
  for (let k = 0; k < 3; k++) {
    words.add(g.r.word.word);
    g = D.reveal(D.openVote(g, env(3)));
    g = D.next(g, env(3));
  }
  assert.equal(g.phase, "gameOver");
  assert.equal(words.size, 3, "no word twice");
  g = D.playAgain(g, env(3));
  assert.equal(g.round, 1);
  assert.ok(Object.values(g.scores).every((n) => n === 0));
});

test("projection: nobody sees another's fake, the authors, or the meaning before the reveal", () => {
  const ctx = fakeRoom({ ...room(3), vip: "p0" });
  const st = { game: D.newGame(rules(), env(3)) };
  const act = (pid: string | null, m: Parameters<typeof decide>[3]) =>
    (st.game = decide(ctx, st.game, pid ? { kind: "player", pid } : { kind: "host" }, m));
  const a = <A extends string>(name: A, f: object = {}) => ({ t: "act", scope: "game", a: name, ...f }) as any;
  act("p0", a("writeFake", { text: "SECRET-ZERO" }));
  act("p1", a("writeFake", { text: "SECRET-ONE" }));
  const seen = (pid: string | null) => JSON.stringify(viewFor(ctx, st.game, pid ? { kind: "player", pid } : { kind: "host" }));
  assert.ok(seen("p0").includes("SECRET-ZERO") && !seen("p0").includes("SECRET-ONE"));
  assert.ok(!seen(null).includes("SECRET"), "TV sees no fakes while writing");
  assert.ok(!seen(null).includes(st.game.r.word.real));
  assert.throws(() => act("p1", a("closeWrite")), /Only the host or helper/);
  act(null, a("closeWrite"));
  const tv = viewFor(ctx, st.game, { kind: "host" });
  assert.equal(tv.phase, "vote");
  assert.ok(tv.ballot.some((e) => e.text === st.game.r.word.real), "the real one is on the ballot…");
  assert.equal(tv.reveal, null, "…but nothing says which");
  assert.ok(!seen(null).includes("authors"));
  assert.deepEqual(viewFor(ctx, st.game, { kind: "player", pid: "p0" }).me.mine, D.mine(st.game, "p0"));
  act(null, a("closeVote"));
  const rv = viewFor(ctx, st.game, { kind: "host" }).reveal!;
  assert.equal(rv.meaning, st.game.r.word.real);
  assert.deepEqual(rv.lines.find((l) => l.text === "SECRET-ZERO")!.authors, ["p0"]);
});
