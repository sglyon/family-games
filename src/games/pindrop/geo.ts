// Pin Drop's geography, shared by the server (how far off is a pin?) and the client (what to draw).
// Maps are the committed TopoJSON from scripts/maps.mjs; points are [longitude, latitude].
import { geoArea, geoContains } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import usJson from "./us.json";
import worldJson from "./world.json";

export type LonLat = readonly [number, number];
export type MapId = "world" | "us";
export type OceanId = "pacific" | "atlantic" | "indian" | "arctic" | "southern";
export type Shape = Feature<Polygon | MultiPolygon>;

/** Where a place is: a spot, some shapes on the map, or an ocean. */
export interface Target {
  readonly at?: LonLat;
  readonly shapes?: ReadonlyArray<string>;
  /** Russia is split between Europe and Asia at the Urals. */
  readonly russia?: "west" | "east";
  readonly ocean?: OceanId;
}

const once = <T>(f: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

const topo = (json: unknown) => json as Topology<Record<string, GeometryCollection>>;
export const topology = { world: topo(worldJson), us: topo(usJson) };
const load = (map: MapId, object: string) =>
  once(() => feature(topology[map], topology[map].objects[object]).features as Shape[]);
/** Every country, or every state, as shapes. */
export const shapesOf: Record<MapId, () => Shape[]> = { world: load("world", "countries"), us: load("us", "states") };

export const RUSSIA = "643";
export const URALS = 60; // degrees east

// ---------- oceans: rough outlines that run through the land, which is drawn on top ----------

const PACIFIC: LonLat[] = [
  [-168, 66], [-155, 62], [-145, 62], [-130, 56], [-122, 48], [-119, 38], [-112, 31], [-104, 22], [-96, 17.2], [-90, 15], [-86, 13], [-83.5, 9.7], [-80, 8.9], [-76, 6], [-78, -2],
  [-76, -10], [-69.5, -18], [-70, -30], [-71, -45], [-71, -53], [-67, -55.5], [-67, -60], [-107, -60], [-147, -60], [173, -60], [147, -60], [147, -43], [146, -38], [148, -34], [148, -25],
  [144, -18], [142.5, -11], [138, -5], [125, -9], [113, -7.7], [106, -6.7], [103, -2], [100, 3], [102, 6], [100, 14], [104, 18], [108, 25], [118, 34], [116, 40], [125, 43], [135, 50], [140, 60], [160, 64], [178, 66],
];
const INDIAN: LonLat[] = [
  [20, -60], [60, -60], [100, -60], [147, -60], [147, -43], [146, -38], [140, -34], [133, -28], [128, -20], [132, -14], [138, -17], [142.5, -11], [138, -5], [125, -9], [113, -7.7], [106, -6.7], [103, -2], [100, 3], [100, 14],
  [97, 20], [92, 25], [86, 23], [79, 17], [78, 10], [76, 14], [74, 20], [70, 25], [60, 28], [54, 31], [47, 32.5], [40, 30], [34, 30.5], [32, 28], [34, 20], [37, 14], [42, 10], [45, 6], [40, -1], [37, -8], [34, -18], [30, -27], [27, -32], [20, -33],
];
const ATLANTIC: LonLat[] = [
  [20, -60], [20, -33], [17.5, -28], [15, -20], [15, -10], [13, -2], [12, 5], [8, 9], [-8, 9], [-12, 14], [-13, 22], [-7, 31], [-5.5, 35.5], [-5, 38], [-5, 42], [0, 44], [3, 48], [8, 52], [10, 56], [8, 60], [14, 66], [-15, 66], [-45, 66], [-62, 66],
  [-72, 60], [-66, 52], [-70, 46], [-76, 41], [-82, 34], [-90, 32], [-99, 30], [-100, 23], [-95, 17.3], [-90, 15], [-86, 13], [-83.5, 9.7], [-80, 8.9], [-76, 6], [-70, 8], [-62, 6], [-52, 0], [-45, -10], [-48, -20], [-55, -30], [-65, -40],
  [-70, -50], [-70, -54], [-67, -55.5], [-67, -60], [-25, -60],
];
const parallel = (lat: number): LonLat[] => Array.from({ length: 72 }, (_, i) => [-180 + i * 5, lat]);

/** Straight lines on a flat map, so a side along a parallel stays on it (a globe's shortest path wouldn't). */
const flat = (ring: ReadonlyArray<LonLat>): LonLat[] =>
  ring.flatMap(([x, y], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    const dx = ((x1 - x + 540) % 360) - 180;
    const n = Math.max(1, Math.ceil(Math.abs(dx) / 5));
    return Array.from({ length: n }, (_, k): LonLat => [((x + (dx * k) / n + 540) % 360) - 180, y + ((y1 - y) * k) / n]);
  });

const oceanShape = (ring: ReadonlyArray<LonLat>): Shape => {
  const pts = flat(ring).map((p) => [...p]);
  const poly = (c: number[][]): Shape => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...c, c[0]]] } });
  const f = poly(pts);
  return geoArea(f) < 2 * Math.PI ? f : poly([...pts].reverse()); // the side of the ring that isn't most of the planet
};
export const OCEANS: Record<OceanId, () => Shape> = {
  pacific: once(() => oceanShape(PACIFIC)),
  atlantic: once(() => oceanShape(ATLANTIC)),
  indian: once(() => oceanShape(INDIAN)),
  arctic: once(() => oceanShape(parallel(66))),
  southern: once(() => oceanShape(parallel(-60))),
};

// ---------- how far ----------

const EARTH_KM = 6371;
const RAD = Math.PI / 180;
type Vec = readonly [number, number, number];
const vec = ([x, y]: LonLat): Vec => [Math.cos(y * RAD) * Math.cos(x * RAD), Math.cos(y * RAD) * Math.sin(x * RAD), Math.sin(y * RAD)];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angle = (a: Vec, b: Vec) => { const c = cross(a, b); return Math.atan2(Math.sqrt(dot(c, c)), dot(a, b)); };

export const kmBetween = (a: LonLat, b: LonLat): number => angle(vec(a), vec(b)) * EARTH_KM;

/** From p to the nearest point of the side a–b, in radians. */
const toSide = (p: Vec, a: Vec, b: Vec): number => {
  const n = cross(a, b);
  const len = Math.sqrt(dot(n, n));
  if (len > 1e-12) {
    const d = dot(p, n) / len;
    const q: Vec = [p[0] - (d * n[0]) / len, p[1] - (d * n[1]) / len, p[2] - (d * n[2]) / len];
    if (dot(cross(a, q), n) >= 0 && dot(cross(q, b), n) >= 0) return Math.asin(Math.min(1, Math.abs(d)));
  }
  return Math.min(angle(p, a), angle(p, b));
};

const ringsOf = (s: Shape): LonLat[][] => (s.geometry.type === "Polygon" ? s.geometry.coordinates : s.geometry.coordinates.flat()) as unknown as LonLat[][];

const nearestSide = (p: LonLat, rings: ReadonlyArray<ReadonlyArray<LonLat>>): number => {
  const v = vec(p);
  let best = Math.PI;
  for (const ring of rings) {
    let a = vec(ring[0]);
    for (let i = 1; i < ring.length; i++) {
      const b = vec(ring[i]);
      best = Math.min(best, toSide(v, a, b));
      a = b;
    }
  }
  return best * EARTH_KM;
};

const contains = (s: Shape, p: LonLat) => geoContains(s, [p[0], p[1]]);
/** Is this part of Russia on the asked side of the Urals? (Its far east runs past 180°.) */
export const onSide = (side: "west" | "east", lon: number) => (lon > URALS || lon < -100) === (side === "east");

/** Russia's outline on one side of the Urals, closed by the line between them. */
const halfOfRussia = (side: "west" | "east"): LonLat[][] => {
  const russia = shapesOf.world().find((s) => s.id === RUSSIA)!;
  const line: LonLat[] = [[URALS, 51], [URALS, 60], [URALS, 69]];
  const pieces: LonLat[][] = [line];
  for (const ring of ringsOf(russia)) {
    let run: LonLat[] = [];
    for (const p of ring) {
      if (onSide(side, p[0])) run.push(p);
      else if (run.length) pieces.push(run), (run = []);
    }
    if (run.length) pieces.push(run);
  }
  return pieces;
};

/** The target's own shapes on a map. */
export const targetShapes = (map: MapId, t: Target): Shape[] => {
  const ids = new Set(t.shapes);
  return shapesOf[map]().filter((s) => ids.has(String(s.id)));
};

/** How far a pin is from a place: 0 inside its borders, else to the nearest edge (or to the city). */
export const kmOff = (map: MapId, t: Target, p: LonLat): number => {
  if (t.at) return kmBetween(p, t.at);
  if (t.ocean) {
    const sea = OCEANS[t.ocean]();
    if (!contains(sea, p)) return nearestSide(p, ringsOf(sea));
    const land = shapesOf.world().find((s) => contains(s, p));
    return land ? nearestSide(p, ringsOf(land)) : 0;
  }
  const shapes = targetShapes(map, t);
  if (shapes.some((s) => contains(s, p))) return 0;
  if (t.russia && onSide(t.russia, p[0]) && contains(shapesOf.world().find((s) => s.id === RUSSIA)!, p)) return 0;
  return nearestSide(p, [...shapes.flatMap(ringsOf), ...(t.russia ? halfOfRussia(t.russia) : [])]);
};
