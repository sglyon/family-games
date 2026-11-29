// Unit tests for Two Truths and a Lie: the domain rules and the per-viewer projection.
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/twotruths/domain";
import { Options, viewFor } from "../src/games/twotruths/index";

const seeded = (seed = 7): D.Env["rng"] => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const envOf = (players: string[], o: { now?: number; asleep?: string[]; seed?: number } = {}): D.Env => ({
  now: o.now ?? 0,
  rng: seeded(o.seed ?? 3),
  ids: players,
  present: (p) => !(o.asleep ?? []).includes(p),
});
const rules = (o: Record<string, unknown> = {}) => Options.parse(o);
const set = (pid: string): [string, string, string] => [`${pid} has a cat`, `${pid} can fly`, `${pid} likes soup`];
const TV = { kind: "host" } as const;
const as = (pid: string) => ({ kind: "player", pid }) as const;

function writeAll(g: D.TwoTruths, env: D.Env, lie = 1): D.TwoTruths {
  for (const p of env.ids) if (g.phase === "write") g = D.submit(g, p, set(p), lie, env);
  return g;
}

test("checkEntry tidies text and refuses empty, duplicate or unmarked sets", () => {
  const e = D.checkEntry(["  I   have a cat ", "I can whistle", "I met a dinosaur"], 2);
  assert.deepEqual(e.statements, ["I have a cat", "I can whistle", "I met a dinosaur"]);
  assert.throws(() => D.checkEntry(["a", "", "c"], 0), /all three/);
  assert.throws(() => D.checkEntry(["Cat!", "cat", "dog"], 0), /different/);
  assert.throws(() => D.checkEntry(["a", "b", "c"], 3), /lie/);
  assert.throws(() => D.checkEntry(["a", "b"], 0), /three/);
  assert.equal(D.checkEntry(["x".repeat(200), "b", "c"], 0).statements[0].length, D.MAX_STATEMENT);
});

test("dealing shuffles statements but the lie follows its words", () => {
  const rng = seeded(11);
  for (let k = 0; k < 40; k++) {
    const t = D.deal("p0", { statements: ["a", "b", "c"], lie: 1 }, rng);
    assert.equal(t.statements[t.lie], "b");
    assert.deepEqual([...t.statements].sort(), ["a", "b", "c"]);
  }
});

test("scoring: +1 per spotter, +1 to the teller per voter fooled", () => {
  const t: D.Telling = { teller: "p0", statements: ["a", "b", "c"], lie: 2 };
  assert.deepEqual(D.score(t, { p1: 2, p2: 0, p3: 1 }), { p0: 2, p1: 1, p2: 0, p3: 0 });
  assert.deepEqual(D.score(t, {}), { p0: 0 });
});

test("a full game: everyone writes, each set is told once, and points add up", () => {
  const players = ids(5);
  const env = envOf(players);
  let g = D.start(rules(), env);
  assert.equal(g.phase, "write");
  g = writeAll(g, env);
  assert.equal(g.phase, "vote", "writing closes when the last set is in");
  assert.equal(g.total, 5);
  const tellers = new Set<string>();
  let expected: Record<string, number> = Object.fromEntries(players.map((p) => [p, 0]));
  while (g.phase !== "gameOver") {
    assert.equal(g.phase, "vote");
    const t = g.current!;
    assert.ok(!tellers.has(t.teller), "nobody tells twice");
    tellers.add(t.teller);
    assert.throws(() => D.vote(g, t.teller, 0, env), /own/);
    const voters = players.filter((p) => p !== t.teller);
    const votes: Record<string, D.Choice> = {};
    voters.forEach((p, i) => (votes[p] = (i % 3) as D.Choice));
    for (const p of voters) g = D.vote(g, p, votes[p], env);
    assert.equal(g.phase, "reveal", "vote closes when every voter is in");
    for (const [p, n] of Object.entries(D.score(t, votes))) expected[p] += n;
    assert.deepEqual(g.scores, expected);
    g = D.next(g, env);
  }
  assert.equal(tellers.size, 5);
  assert.equal(g.told, 5);
  g = D.playAgain(g, env);
  assert.equal(g.phase, "write");
  assert.equal(g.edition, 2);
  assert.ok(Object.values(g.scores).every((n) => n === 0));
});

test("writing: change your set, host starts early, clock waits for at least one set", () => {
  const players = ids(4);
  let g = D.start(rules({ writeSeconds: 120 }), envOf(players));
  g = D.submit(g, "p0", set("p0"), 0, envOf(players));
  g = D.unsubmit(g, "p0");
  assert.equal(Object.keys(g.writing.box).length, 0);
  assert.throws(() => D.startTelling(g, envOf(players)), /Nobody/);
  // time runs out with nothing in: the clock stops and writing stays open
  g = D.tick(g, envOf(players, { now: 121_000 }));
  assert.equal(g.phase, "write");
  assert.equal(D.nextAlarm(g), null);
  g = D.submit(g, "p1", set("p1"), 2, envOf(players, { now: 122_000 }));
  g = D.startTelling(g, envOf(players, { now: 122_000 }));
  assert.equal(g.phase, "vote");
  assert.equal(g.total, 1);
  assert.equal(g.current!.teller, "p1");
});

test("sleeping phones aren't waited for, and the vote clock closes the vote", () => {
  const players = ids(4);
  const env = envOf(players, { asleep: ["p3"] });
  let g = D.start(rules({ voteSeconds: 20 }), env);
  g = writeAll({ ...g }, envOf(["p0", "p1", "p2"], { asleep: ["p3"] }));
  assert.equal(g.phase, "vote", "p3 is asleep, so three sets is everyone");
  const t = g.current!;
  const voter = players.find((p) => p !== t.teller && p !== "p3")!;
  g = D.vote(g, voter, t.lie, env);
  assert.equal(g.phase, "vote");
  assert.equal(D.nextAlarm(g), 20_000);
  g = D.tick(g, { ...env, now: 20_000 });
  assert.equal(g.phase, "reveal");
  assert.equal(g.deltas[voter], 1);
});

test("late joiners can still write; leavers are dropped and their set skipped", () => {
  const env = envOf(ids(3));
  let g = D.start(rules(), env);
  g = D.join(g, "p3");
  assert.ok(g.writing.seated.includes("p3"));
  const env4 = envOf(ids(4));
  g = writeAll(g, env4);
  assert.equal(g.total, 4);
  const teller = g.current!.teller;
  g = D.leave(g, teller, env4);
  assert.notEqual(g.current?.teller, teller, "the leaver's set is skipped");
  assert.equal(g.total, 3);
  assert.equal(g.told, 1);
  assert.ok(!(teller in g.scores));
  // a voter leaving mid-vote: the vote closes once the rest are in
  const env3 = envOf(ids(4).filter((p) => p !== teller));
  const voters = env3.ids.filter((p) => p !== g.current!.teller);
  g = D.vote(g, voters[0], 0, env3);
  g = D.leave(g, voters[1], env3);
  assert.equal(g.phase, "reveal");
});

test("projection: the lie and the votes stay hidden until the reveal", () => {
  const players = ids(4);
  const env = envOf(players);
  let g = D.start(rules(), env);
  g = D.submit(g, "p0", set("p0"), 2, env);
  const w0 = viewFor(g, as("p0"), players);
  const w1 = viewFor(g, as("p1"), players);
  assert.equal(w0.me.entry?.lie, 2);
  assert.equal(w1.me.entry, null, "nobody sees another phone's set");
  assert.equal(JSON.stringify(viewFor(g, TV, players)).includes("p0 has a cat"), false);
  g = writeAll(g, env);
  const t = g.current!;
  const voter = players.find((p) => p !== t.teller)!;
  g = D.vote(g, voter, 0, env);
  for (const v of [viewFor(g, TV, players), viewFor(g, as(voter), players)]) {
    assert.equal(v.lie, null);
    assert.equal(v.votes, null);
    assert.equal(v.me.myLie, null);
    assert.deepEqual(v.statements, t.statements);
  }
  assert.equal(viewFor(g, as(t.teller), players).me.myLie, t.lie, "the teller sees their own lie");
  assert.equal(viewFor(g, as(voter), players).me.vote, 0, "you see your own vote");
  assert.equal(viewFor(g, as(players.find((p) => p !== t.teller && p !== voter)!), players).me.vote, null);
  g = D.revealNow(g);
  const r = viewFor(g, TV, players);
  assert.equal(r.lie, t.lie);
  assert.deepEqual(r.votes, { [voter]: 0 });
});

test("options clamp to the lobby's choices", () => {
  assert.deepEqual(Options.parse({}), { writeSeconds: 0, voteSeconds: 30, readAloud: true });
  assert.deepEqual(Options.parse({ writeSeconds: 99, voteSeconds: 20, readAloud: false }), { writeSeconds: 0, voteSeconds: 20, readAloud: false });
});
