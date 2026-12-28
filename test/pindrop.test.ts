// Pin Drop: how far off a pin is (inside a shape, across the date line, oceans, Russia's two
// halves), points, the climb, closing the round, and that no pin or answer leaks before the reveal.
import { test } from "vitest";
import assert from "node:assert/strict";
import { geoCentroid } from "d3-geo";
import * as D from "../src/games/pindrop/domain";
import { kmBetween, kmOff, shapesOf, targetShapes, type LonLat } from "../src/games/pindrop/geo";
import { Options, viewFor } from "../src/games/pindrop/index";
import { LEVELS, PLACES, placeById } from "../src/games/pindrop/places";
import { Refusal } from "../src/kit";

const seeded = (seed = 7): (() => number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const rules = (o: Record<string, unknown> = {}) => Options.parse({ seconds: 0, ...o }) as D.Rules;
const ids = ["mia", "leo", "ava"];
const named = (name: string, level: string) => PLACES.find((p) => p.name === name && p.level === level)!;
const off = (name: string, level: D.Rules["level"], at: LonLat) => {
  const p = named(name, level);
  return kmOff(D.mapOf(p.level), p, at);
};

const PARIS: LonLat = [2.35, 48.86], NOVOSIBIRSK: LonLat = [82.9, 55], MOSCOW: LonLat = [37.6, 55.75], KANSAS: LonLat = [-98, 38.5];

test("places: unique ids, every shape is on its map, every famous list can fill a game", () => {
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
  for (const p of PLACES) {
    assert.equal([p.at, p.shapes, p.ocean].filter(Boolean).length, 1, p.id);
    const drawn = p.shapes && new Set(targetShapes(D.mapOf(p.level), p).map((s) => s.id));
    if (p.shapes) assert.equal(drawn!.size, new Set(p.shapes).size, `${p.id} has all its shapes`);
  }
  for (const l of LEVELS) assert.ok(PLACES.filter((p) => p.level === l && p.easy).length >= 12, l);
  assert.equal(PLACES.filter((p) => p.level === "states").length, 50);
});

test("every city is in the state or country it says it's in", () => {
  const states = PLACES.filter((p) => p.level === "states");
  for (const c of PLACES.filter((p) => p.level === "uscities" && p.where)) {
    const st = states.find((s) => s.name === c.where)!;
    assert.ok(st, c.id);
    assert.ok(kmOff("us", st, c.at!) < 15, `${c.name} is ${kmOff("us", st, c.at!).toFixed(0)} km outside ${st.name}`);
  }
  for (const c of PLACES.filter((p) => p.level === "cities" && p.where)) {
    const home = PLACES.find((p) => p.level === "countries" && p.name === c.where);
    if (home) assert.ok(kmOff("world", home, c.at!) < 30, `${c.name} is ${kmOff("world", home, c.at!).toFixed(0)} km outside ${home.name}`);
  }
});

test("a pin inside the borders is 0 off; outside, it's the way to the nearest edge", () => {
  assert.equal(off("France", "countries", PARIS), 0);
  assert.equal(off("Kansas", "states", KANSAS), 0);
  const fromLondon = off("France", "countries", [-0.12, 51.5]);
  assert.ok(fromLondon > 90 && fromLondon < 190, `London to France: ${fromLondon}`);
  const neb = off("Nebraska", "states", KANSAS);
  assert.ok(neb > 140 && neb < 190, `mid Kansas to Nebraska: ${neb}`);
  assert.ok(off("Brazil", "countries", PARIS) > 5000, "Paris is far from Brazil");
  assert.ok(off("France", "countries", [-53, 4]) > 3000, "French Guiana isn't the France anyone means");
  assert.ok(Math.abs(kmBetween([179.5, 0], [-179.5, 0]) - 111) < 1, "across the date line is a short hop");
});

test("continents: Russia is split at the Urals", () => {
  assert.equal(off("Europe", "continents", MOSCOW), 0);
  assert.equal(off("Asia", "continents", NOVOSIBIRSK), 0);
  assert.equal(off("Asia", "continents", [-172, 66]), 0, "Chukotka, past 180°");
  assert.ok(off("Asia", "continents", MOSCOW) > 400);
  const d = off("Europe", "continents", NOVOSIBIRSK);
  assert.ok(d > 1100 && d < 1700, `Novosibirsk to the Urals: ${d}`);
  assert.equal(off("Antarctica", "continents", [0, -90]), 0);
  assert.equal(off("North America", "continents", KANSAS), 0);
  assert.equal(off("Australia", "continents", [134, -25]), 0);
});

test("oceans: open water is spot on, land isn't", () => {
  const sea: Record<string, LonLat[]> = {
    "Pacific Ocean": [[-150, 0], [170, 20], [-120, -40], [140, 30], [-179, 50], [115, 15]],
    "Atlantic Ocean": [[-40, 30], [-20, -20], [-30, 55], [-60, 35], [-90, 25], [10, -40]],
    "Indian Ocean": [[80, -20], [65, 10], [90, 12], [100, -40], [45, -30]],
    "Arctic Ocean": [[0, 88], [-150, 80], [100, 85]],
    "Southern Ocean": [[0, -63], [-120, -65], [150, -62]],
  };
  for (const [name, pts] of Object.entries(sea))
    for (const other of Object.keys(sea)) for (const p of pts) assert.equal(off(other, "continents", p) === 0, other === name, `${p} in ${other}`);
  assert.ok(off("Atlantic Ocean", "continents", [-45, -5]) > 200, "Brazil isn't the Atlantic");
  assert.ok(off("Pacific Ocean", "continents", KANSAS) > 1000);
});

test("points: 100 for spot on, fading with distance, more for harder levels in a climb", () => {
  for (const l of LEVELS) {
    assert.equal(D.pointsFor(l, 0), 100);
    assert.ok(D.pointsFor(l, 300) > D.pointsFor(l, 600));
    assert.equal(D.pointsFor(l, 20000), 0);
  }
  const climb = rules({ rounds: 10 });
  assert.deepEqual(Array.from({ length: 10 }, (_, i) => D.levelAt(climb, i + 1)), LEVELS.flatMap((l) => [l, l]));
  assert.deepEqual([1, 3, 5, 7, 9].map((r) => D.timesAt(climb, r)), [1, 1, 2, 2, 3]);
  assert.equal(D.timesAt(rules({ level: "cities" }), 1), 1, "one level: everything counts the same");
});

/** The right answer for whatever is being asked. */
const answer = (g: D.PinDrop): LonLat => {
  const p = D.placeOf(g);
  if (p.at) return p.at;
  const c = geoCentroid(shapesOf[D.mapOf(p.level)]().find((s) => s.id === p.shapes![0])!) as [number, number];
  return c;
};

test("the round closes when everyone awake has locked in; the closest pin is best", () => {
  let g = D.newGame(rules({ level: "cities" }), ids, 0, seeded());
  assert.throws(() => D.lock(g, "mia", all, 0), Refusal, "no pin yet");
  const at = answer(g);
  g = D.lock(D.pin(g, "mia", at), "mia", all, 0);
  assert.deepEqual(D.pin(g, "mia", [0, 0]).pins.mia, at, "a late tap doesn't move a locked pin");
  g = D.pin(D.unlock(g, "mia"), "mia", at);
  assert.ok(!D.isLocked(g, "mia"));
  g = D.lock(g, "mia", all, 0);
  g = D.lock(D.pin(g, "leo", [at[0], at[1] > 0 ? at[1] - 12 : at[1] + 12]), "leo", all, 0);
  assert.equal(g.phase, "pin", "waits for ava");
  g = D.tick(g, 0, (p) => p !== "ava");
  assert.equal(g.phase, "reveal", "ava's phone fell asleep");
  assert.equal(g.result!.rows.mia.points, 100);
  assert.ok(g.result!.rows.leo.points > 0 && g.result!.rows.leo.points < 100);
  assert.deepEqual(g.result!.best, ["mia"]);
  assert.ok(!("ava" in g.result!.rows));
  assert.equal(g.scores.mia, 100);
});

test("time up: pins that were never locked still count", () => {
  let g = D.newGame(rules({ level: "cities", seconds: 30 }), ids, 0, seeded());
  g = D.pin(g, "leo", answer(g));
  g = D.tick(g, 29_000, all);
  assert.equal(g.phase, "pin");
  g = D.tick(g, 30_001, all);
  assert.equal(g.result!.rows.leo.points, 100);
});

test("nobody repeats a place, even past the end of a short level", () => {
  let g = D.newGame(rules({ level: "continents", rounds: 15 }), ids, 0, seeded());
  const asked = [g.place];
  while (g.phase !== "gameOver") {
    g = D.next(D.reveal(g), ids, 0, seeded(asked.length + 1));
    if (g.phase === "pin") asked.push(g.place);
  }
  assert.equal(asked.length, 15);
  assert.equal(new Set(asked.slice(0, 12)).size, 12);
  assert.ok(asked.every((p, i) => p !== asked[i - 1]));
  assert.ok(asked.every((p) => placeById(p).level === "continents"));
});

test("leaving: the round closes if everyone else is in; joining late sits out the round", () => {
  let g = D.newGame(rules(), ids, 0, seeded());
  for (const p of ["mia", "leo"]) g = D.lock(D.pin(g, p, [0, 0]), p, all, 0);
  g = D.addPlayer(g, "kai");
  assert.throws(() => D.pin(g, "kai", [0, 0]), Refusal);
  g = D.removePlayer(g, "ava", 0, all);
  assert.equal(g.phase, "reveal");
  g = D.next(g, ["mia", "leo", "kai"], 0, seeded(3));
  assert.ok(D.isSeated(g, "kai"));
});

test("before the reveal a screen sees only its own pin, and never where the place is", () => {
  let g = D.newGame(rules({ level: "cities" }), ids, 0, seeded());
  const at = answer(g);
  g = D.pin(g, "mia", [12.3456, 7.891]);
  for (const v of [{ kind: "host" } as const, { kind: "player", pid: "leo" } as const]) {
    const s = JSON.stringify(viewFor(g, v, ids));
    assert.ok(!s.includes("12.3456") && !s.includes(String(at[0])), v.kind);
  }
  assert.deepEqual(viewFor(g, { kind: "player", pid: "mia" }, ids).me.pin, [12.3456, 7.891]);
  g = D.reveal(g);
  assert.deepEqual(Object.keys(viewFor(g, { kind: "player", pid: "leo" }, ids).result!.rows), []);
  assert.deepEqual(Object.keys(viewFor(g, { kind: "host" }, ids).result!.rows), ["mia"]);
});
