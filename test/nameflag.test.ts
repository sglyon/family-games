// Name That Flag: the deck (every flag has a picture, a place and fair wrong choices), typed names,
// points, the climb, closing the round, and that no answer leaks before the reveal.
import { existsSync, readdirSync } from "node:fs";
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/nameflag/domain";
import { FLAGS, STATE_FLAGS, WORLD_FLAGS, choicesFor, flagById, judgeName } from "../src/games/nameflag/flags";
import { Options, viewFor } from "../src/games/nameflag/index";
import { ALSO, FACTS, FLAG_IDS, MIXUPS, TOO_CLOSE } from "../src/games/nameflag/lists";
import { shapesOf } from "../src/games/pindrop/geo";
import { Refusal } from "../src/kit";

const seeded = (seed = 7): (() => number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const rules = (o: Record<string, unknown> = {}) => Options.parse({ seconds: 0, ...o }) as D.Rules;
const ids = ["mia", "leo", "ava"];
const byName = (name: string) => FLAGS.find((f) => f.name === name)!;

test("the deck: one picture each, on the map, and the hand-written lists only name flags we have", () => {
  assert.equal(new Set(FLAG_IDS).size, FLAG_IDS.length);
  assert.deepEqual(FLAGS.map((f) => f.id), FLAG_IDS, "flags.json is up to date: run scripts/flags.mjs");
  assert.equal(STATE_FLAGS.length, 50);
  assert.equal(new Set(FLAGS.map((f) => f.art)).size, FLAGS.length);
  for (const f of FLAGS) {
    assert.ok(existsSync(new URL(`../public/flags/${f.art}.webp`, import.meta.url)), f.id);
    const map = f.id.startsWith("us-") ? "us" : "world";
    assert.ok(f.at || f.shapes!.every((x) => shapesOf[map]().some((s) => String(s.id) === x)), `${f.id} is on the map`);
  }
  assert.equal(readdirSync(new URL("../public/flags/", import.meta.url)).length, FLAGS.length, "no leftovers");
  for (const id of [...Object.keys(ALSO), ...Object.keys(FACTS), ...MIXUPS.flat(), ...TOO_CLOSE.flat()]) assert.ok(flagById(id), id);
  for (const g of MIXUPS) assert.equal(new Set(g.map((id) => id.startsWith("us-"))).size, 1, `${g} mixes states and countries`);
});

test("choices: four different ones with the answer, never two nobody can tell apart", () => {
  const rng = seeded();
  for (const f of FLAGS)
    for (const tricky of [true, false]) {
      const from = f.id.startsWith("us-") ? STATE_FLAGS : WORLD_FLAGS;
      const four = choicesFor(f.id, from, tricky, rng);
      assert.equal(new Set(four).size, 4, f.id);
      assert.ok(four.includes(f.id));
      assert.ok(four.every((id) => from.some((x) => x.id === id)));
      for (const pair of TOO_CLOSE) assert.ok(pair.filter((id) => four.includes(id)).length < 2, `${four}`);
    }
});

test("every flag's own name and other names are right, and nobody else's are", () => {
  for (const f of FLAGS) for (const n of [f.name, f.name.toUpperCase(), ...(ALSO[f.id] ?? [])]) assert.equal(judgeName(n, f.id), "right", `${n} for ${f.id}`);
  const fine = new Set(["ro td", "td ro", "id mc", "mc id"]);
  for (const list of [WORLD_FLAGS, STATE_FLAGS])
    for (const a of list) for (const b of list) if (a !== b && !fine.has(`${a.id} ${b.id}`)) assert.notEqual(judgeName(b.name, a.id), "right", `${b.name} for ${a.name}`);
});

test("spelling slips count, near misses say so close", () => {
  const ok: [string, string][] = [["brasil", "Brazil"], ["turkey", "Türkiye"], ["the philipines", "Philippines"], ["Cote d’Ivoire", "Ivory Coast"], ["america", "USA"], ["swizerland", "Switzerland"], ["sao tome", "São Tomé and Príncipe"], ["st. lucia", "Saint Lucia"], ["trinidad & tobago", "Trinidad and Tobago"], ["congo", "DR Congo"], ["congo", "Republic of the Congo"], ["austrailia", "Australia"], ["Missisippi", "Mississippi"], ["indonesia", "Monaco"]];
  for (const [said, name] of ok) assert.equal(judgeName(said, byName(name).id), "right", said);
  assert.equal(judgeName("Austria", "au"), "close");
  assert.equal(judgeName("Gambia", "zm"), "close");
  assert.equal(judgeName("North Korea", "kr"), "close");
  assert.equal(judgeName("France", "jp"), "no");
  assert.equal(judgeName("?!", "jp"), "no");
});

test("a climb goes famous, then known, then hard, counting 1, 2, 3 times", () => {
  for (const rounds of [6, 9, 12, 18]) {
    const r = rules({ rounds });
    const t = Array.from({ length: rounds }, (_, i) => D.timesAt(r, i + 1));
    assert.deepEqual(t, [1, 2, 3].flatMap((n) => Array(rounds / 3).fill(n)));
  }
  assert.equal(D.timesAt(rules({ flags: "world" }), 9), 1);
});

test("typing: wrong costs nothing, right is 100; picking from four is 50; the round closes when all are in", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  const name = D.flagOf(g).name;
  g = D.type(g, "mia", "Atlantis", 0, all);
  assert.equal(g.tries.mia.length, 1);
  assert.throws(() => D.pick(g, "mia", 0, 0, all), Refusal, "hasn't asked for four");
  g = D.type(g, "mia", name, 0, all);
  assert.equal(D.type(g, "mia", "Atlantis", 0, all), g, "a late second guess does nothing");
  g = D.ask(g, "leo");
  assert.throws(() => D.type(g, "leo", name, 0, all), Refusal, "chose to pick");
  assert.throws(() => D.pick(g, "leo", 7, 0, all), Refusal);
  const right = g.choices.indexOf(g.flag);
  g = D.pick(g, "leo", (right + 1) % 4, 0, all);
  g = D.pick(g, "leo", right, 0, all);
  assert.equal(g.phase, "guess", "waits for ava");
  g = D.type(g, "ava", "Atlantis", 0, all);
  assert.equal(g.phase, "guess", "a wrong name isn't an answer");
  g = D.tick(g, 0, (p) => p !== "ava");
  assert.equal(g.phase, "reveal");
  assert.deepEqual([g.scores.mia, g.scores.leo, g.scores.ava], [100, 50, 0]);
  assert.equal(g.result!.ava.said, "Atlantis");
});

test("picking games pay full points, and the clock closes the round", () => {
  for (const play of ["four", "find"]) {
    let g = D.newGame(rules({ play, seconds: 30 }), ids, 0, seeded());
    assert.throws(() => D.type(g, "mia", "Japan", 0, all), Refusal);
    g = D.pick(g, "mia", g.choices.indexOf(g.flag), 0, all);
    g = D.tick(g, 29_000, all);
    assert.equal(g.phase, "guess");
    g = D.tick(g, 30_001, all);
    assert.equal(g.scores.mia, 100);
    assert.equal(g.result!.leo.said, null);
  }
});

test("a whole game repeats no flag; a new one puts seen flags last", () => {
  let g = D.newGame(rules({ rounds: 18 }), ids, 0, seeded());
  const dealt = [g.flag];
  while (g.phase !== "gameOver") {
    g = D.next(D.reveal(g), ids, 0, seeded(dealt.length + 1));
    if (g.phase === "guess") dealt.push(g.flag);
  }
  assert.equal(dealt.length, 18);
  assert.equal(new Set(dealt).size, 18);
  const again = D.newGame(rules({ rounds: 6 }), ids, 0, seeded(3), dealt);
  assert.ok(Object.values(again.decks).every((d) => !dealt.includes(d![0])));
  assert.notEqual(D.skip(again, ids, 0, seeded()).flag, again.flag);
});

test("leaving closes the round if everyone else is in; joining late sits out the round", () => {
  let g = D.newGame(rules({ play: "four" }), ids, 0, seeded());
  for (const p of ["mia", "leo"]) g = D.pick(g, p, 0, 0, all);
  g = D.addPlayer(g, "kai");
  assert.throws(() => D.pick(g, "kai", 0, 0, all), Refusal);
  g = D.removePlayer(g, "ava", 0, all);
  assert.equal(g.phase, "reveal");
  assert.ok(D.isSeated(D.next(g, ["mia", "leo", "kai"], 0, seeded(3)), "kai"));
});

test("before the reveal no screen learns the answer, or what anyone else said", () => {
  const host = { kind: "host" } as const, leo = { kind: "player", pid: "leo" } as const;
  let g = D.newGame(rules({ flags: "world" }), ids, 0, seeded());
  const { name, id, art } = D.flagOf(g);
  g = D.type(D.type(g, "mia", "Atlantis", 0, all), "mia", name, 0, all);
  for (const v of [host, leo]) {
    const s = JSON.stringify(viewFor(g, v, ids));
    assert.ok(!s.includes(name) && !s.includes(`"${id}"`) && !s.includes("Atlantis"), v.kind);
  }
  assert.ok(viewFor(D.ask(g, "leo"), leo, ids).choices!.includes(name));
  assert.equal(viewFor(D.ask(g, "leo"), host, ids).choices, null, "asking is private");
  const shown = D.reveal(g);
  assert.deepEqual(Object.keys(viewFor(shown, leo, ids).result!.rows), ["leo"]);
  assert.deepEqual(Object.keys(viewFor(shown, host, ids).result!.rows), ids);

  // finding: the name is the question, and nothing says which of the four pictures it is
  const f = D.newGame(rules({ play: "find", flags: "world" }), ids, 0, seeded());
  const v = viewFor(f, leo, ids);
  assert.equal(art, D.flagOf(f).art, "same seed, same flag");
  assert.ok(v.art === null && v.name === name && v.choices!.includes(art) && v.result === null);
});
