// The map: <fg-map>, a canvas that draws a globe or a flat map, lets a finger look around it, and
// tells the game where it was tapped. It owns only the camera (how far in, looking where); what is
// on the map comes in as one `scene`. A custom element because a camera under a finger redraws many
// times a second, which has no business going through the app's Model.
import { geoAlbersUsa, geoArea, geoCentroid, geoDistance, geoEqualEarth, geoGraticule10, geoInterpolate, geoOrthographic, geoPath, type GeoProjection } from "d3-geo";
import { mesh } from "topojson-client";
import type { MultiLineString, Polygon } from "geojson";
import { Schema } from "effect";
import * as CustomElement from "foldkit/customElement";
import { OCEANS, RUSSIA, URALS, shapesOf, targetShapes, topology, type LonLat, type MapId, type Shape, type Target } from "../../../../src/games/pindrop/geo";

export interface Pin {
  readonly id: string;
  readonly at: LonLat;
  readonly face: string;
  readonly best?: boolean;
  /** Inside the place: no line to its middle needed. */
  readonly on?: boolean;
}

export interface Scene {
  readonly map: MapId;
  /** A globe to spin; otherwise a flat map that shows everything at once. The USA is always flat. */
  readonly globe: boolean;
  readonly borders: boolean;
  /** Taps drop a pin. Looking around works either way, except on the TV. */
  readonly pick: boolean;
  readonly look: boolean;
  /** Whose face a new pin gets while the server hears about it. */
  readonly face: string;
  readonly pins: ReadonlyArray<Pin>;
  /** Where the place really is, once it's shown. The camera goes there. */
  readonly target: Target | null;
  /** How far in the flat map may go to show it (6 unless said). */
  readonly closest?: number;
}

const FgMap = CustomElement.define({
  tag: "fg-map",
  properties: { scene: Schema.String }, // JSON, so an unchanged scene is an unchanged property
  events: { "map-tap": Schema.Struct({ lon: Schema.Number, lat: Schema.Number }) },
});
export default FgMap;

const SEA = "#a9d3cb", DEEP = "#8fc3ba", LAND = "#fff6df", TABLE = "#e3cf9f", BROWN = "#3b2314", SOFT = "#9a7f63", ORANGE = "#e2572b", MUSTARD = "#f6c63c", TEAL = "#2f8f83";
const MAX_ZOOM = 14;
const SLOP = 9; // px a finger may wander and still be a tap
const HOME: LonLat = [-60, 22];
const DEG = 180 / Math.PI;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => 1 - (1 - t) ** 3;
/** A longitude difference the short way round. */
const turn = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const lines = new Map<string, MultiLineString>();
const linesOf = (map: MapId, inner: boolean): MultiLineString => {
  const key = `${map}${inner}`;
  if (!lines.has(key)) {
    const t = topology[map];
    lines.set(key, mesh(t, t.objects[map === "us" ? "states" : "countries"] as never, (a, b) => (inner ? a !== b : a === b)));
  }
  return lines.get(key)!;
};
const GRATICULE = geoGraticule10();

/** The part of a shape that stands for it: its biggest piece (the USA without Alaska). */
const mainPart = (shapes: ReadonlyArray<Shape>): Polygon | null => {
  const parts = shapes.flatMap((s): Polygon[] => (s.geometry.type === "Polygon" ? [s.geometry] : s.geometry.coordinates.map((coordinates) => ({ type: "Polygon", coordinates }))));
  return parts.length ? parts.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a)) : null;
};
/** Where to look for a target, and to draw the line to. */
const OCEAN_SPOT: Record<NonNullable<Target["ocean"]>, LonLat> = { pacific: [-150, 0], atlantic: [-33, 15], indian: [78, -22], arctic: [0, 84], southern: [0, -63] };
const spots = new Map<string, LonLat>();
const spotOf = (map: MapId, t: Target): LonLat => {
  if (t.at) return t.at;
  if (t.ocean) return OCEAN_SPOT[t.ocean];
  if (t.russia) return t.russia === "west" ? [18, 51] : [88, 45];
  const key = `${map}${t.shapes}`;
  if (!spots.has(key)) {
    const p = mainPart(targetShapes(map, t));
    spots.set(key, p ? (geoCentroid(p) as [number, number]) : [0, 0]);
  }
  return spots.get(key)!;
};

/** Globe: degrees it's turned to, and zoom. Flat: the middle of the view on the unzoomed map (0..1), and zoom. */
interface Camera { x: number; y: number; k: number }

const CSS = `
:host { display: block; position: relative; overflow: hidden; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; }
.zoom { position: absolute; right: 10px; bottom: 10px; display: flex; flex-direction: column; gap: 8px; }
:host(.on-tv) .zoom { display: none; }
button { width: 52px; height: 52px; border-radius: 50%; border: 4px solid ${BROWN}; background: ${LAND}; color: ${BROWN}; font: 900 30px/1 Nunito, system-ui, sans-serif; padding: 0 0 4px; box-shadow: 0 4px 0 ${BROWN}; touch-action: manipulation; -webkit-tap-highlight-color: transparent; cursor: pointer; }
button:active { translate: 0 3px; box-shadow: 0 1px 0 ${BROWN}; }
`;

// tests import the games' views where there is no DOM
const Base = typeof HTMLElement === "undefined" ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

class MapElement extends Base {
  #scene: Scene | null = null;
  #json = "";
  #canvas = document.createElement("canvas");
  #size = { w: 0, h: 0 };
  #cam: Camera = { x: HOME[0], y: HOME[1], k: 1 };
  #fly: { from: Camera; to: Camera; at: number; ms: number } | null = null;
  #ghost: LonLat | null = null; // a pin just dropped that the server hasn't echoed yet
  #shownAt = 0; // when the answer came up
  #frame = 0;
  #fingers = new Map<number, { x: number; y: number }>();
  #tap: { x: number; y: number } | null = null;
  #watch: ResizeObserver | null = null;
  #calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = CSS;
    const zoom = document.createElement("div");
    zoom.className = "zoom";
    for (const [label, text, by] of [["Closer", "+", 1.8], ["Farther", "−", 1 / 1.8]] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.ariaLabel = label;
      b.textContent = text;
      b.onclick = () => this.#flyTo({ ...this.#goal(), k: this.#goal().k * by }, 220);
      zoom.append(b);
    }
    root.append(style, this.#canvas, zoom);
    const c = this.#canvas;
    c.addEventListener("pointerdown", (e) => this.#down(e));
    c.addEventListener("pointermove", (e) => this.#move(e));
    c.addEventListener("pointerup", (e) => this.#up(e, true));
    c.addEventListener("pointercancel", (e) => this.#up(e, false));
    c.addEventListener("wheel", (e) => {
      if (!this.#scene?.look) return;
      e.preventDefault();
      this.#zoomAt(Math.exp(-e.deltaY / 300), e.offsetX, e.offsetY);
    }, { passive: false });
  }

  connectedCallback() {
    this.#watch = new ResizeObserver(() => this.#measure());
    this.#watch.observe(this);
    this.#measure();
  }
  disconnectedCallback() {
    this.#watch?.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  get scene() { return this.#json; }
  set scene(json: string) {
    if (json === this.#json) return;
    const was = this.#scene;
    this.#json = json;
    const s = (this.#scene = JSON.parse(json) as Scene);
    if (!was || was.map !== s.map || was.globe !== s.globe) this.#cam = this.#home(), (this.#fly = null);
    if (!s.pick || JSON.stringify(was?.pins) !== JSON.stringify(s.pins)) this.#ghost = null;
    if (s.target && !was?.target) this.#shownAt = performance.now(), this.#goToAnswer();
    if (!s.target && was?.target) this.#shownAt = 0, this.#flyTo(this.#home(), 600);
    this.#redraw();
  }

  // ---------- camera ----------

  get #round() { return !!this.#scene?.globe && this.#scene.map === "world"; }
  #home(): Camera { return this.#scene?.globe && this.#scene.map === "world" ? { x: HOME[0], y: HOME[1], k: 1 } : { x: 0.5, y: 0.5, k: 1 }; }
  #goal(): Camera { return this.#fly?.to ?? this.#cam; }

  /** Keep the camera on the map. */
  #hold(c: Camera): Camera {
    const k = clamp(c.k, 1, MAX_ZOOM);
    if (this.#round) return { x: turn(c.x), y: clamp(c.y, -88, 88), k };
    const r = 0.5 / k; // half of what's in view
    return { x: clamp(c.x, r, 1 - r), y: clamp(c.y, r, 1 - r), k };
  }

  #flyTo(to: Camera, ms: number) {
    const goal = this.#hold(to);
    const from = this.#cam;
    // spin the short way round
    if (this.#round) goal.x = from.x + turn(goal.x - from.x);
    if (this.#calm || ms === 0) this.#cam = goal, (this.#fly = null);
    else this.#fly = { from, to: goal, at: performance.now(), ms };
    this.#redraw();
  }

  /** Bring the answer and every pin into view. */
  #goToAnswer() {
    const s = this.#scene;
    if (!s?.target || !this.#size.w) return;
    const spot = spotOf(s.map, s.target);
    if (this.#round) {
      const mine = s.pins[0]?.at;
      const mid = mine ? (geoInterpolate([...mine], [...spot])(0.5) as [number, number]) : spot;
      const apart = mine ? geoDistance([...mine], [...spot]) : 0;
      const part = s.target.at || s.target.ocean || s.target.russia ? null : mainPart(targetShapes(s.map, s.target));
      const wide = s.target.at ? 0.05 : part ? Math.sqrt(geoArea(part)) : 0.8;
      this.#flyTo({ x: mid[0], y: mid[1], k: clamp(1 / Math.sin(clamp(apart / 2 + wide * 0.8, 0.12, Math.PI / 2)), 1, 7) }, 1100);
      return;
    }
    const { w, h } = this.#size;
    const p = this.#projection({ x: 0.5, y: 0.5, k: 1 });
    const xy = [spot, ...s.pins.map((q) => q.at)].flatMap((q) => { const at = p([...q]); return at ? [at] : []; });
    const part = s.target.at ? null : s.target.ocean ? OCEANS[s.target.ocean]() : s.target.russia ? null : mainPart(targetShapes(s.map, s.target));
    if (part) xy.push(...geoPath(p).bounds(part));
    const xs = xy.map((q) => q[0]), ys = xy.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = clamp(Math.min((w * 0.72) / (x1 - x0 + 1), (h * 0.62) / (y1 - y0 + 1)), 1, s.closest ?? 6);
    // pins stand up from their points: leave a little more room on top
    this.#flyTo({ x: (x0 + x1) / 2 / w, y: ((y0 + y1) / 2 - 24 / k) / h, k }, 1100);
  }

  #projection(cam: Camera): GeoProjection {
    const { w, h } = this.#size;
    if (this.#round) {
      const r = Math.min(w, h) / 2 - 10;
      return geoOrthographic().rotate([-cam.x, -cam.y]).scale(r * cam.k).translate([w / 2, h / 2]).clipAngle(90).precision(0.4);
    }
    const p = this.#scene?.map === "us" ? geoAlbersUsa() : geoEqualEarth().precision(0.4);
    const m = 8;
    p.fitExtent([[m, m], [w - m, h - m]], this.#scene?.map === "us" ? { type: "FeatureCollection", features: shapesOf.us() } : { type: "Sphere" });
    const [tx, ty] = p.translate();
    return p.scale(p.scale() * cam.k).translate([(tx - cam.x * w) * cam.k + w / 2, (ty - cam.y * h) * cam.k + h / 2]);
  }

  #zoomAt(by: number, px: number, py: number) {
    this.#fly = null;
    const { w, h } = this.#size;
    const c = this.#cam;
    const k = clamp(c.k * by, 1, MAX_ZOOM);
    // the flat map keeps what's under the fingers there; the globe zooms where it's looking
    this.#cam = this.#hold(this.#round ? { ...c, k } : { x: c.x + ((px - w / 2) / w) * (1 / c.k - 1 / k), y: c.y + ((py - h / 2) / h) * (1 / c.k - 1 / k), k });
    this.#redraw();
  }

  #pan(dx: number, dy: number) {
    this.#fly = null;
    const { w, h } = this.#size;
    const c = this.#cam;
    const r = (Math.min(w, h) / 2 - 10) * c.k;
    this.#cam = this.#hold(this.#round
      ? { ...c, x: c.x - ((dx / r) * DEG) / Math.max(0.35, Math.cos(c.y / DEG)), y: c.y + (dy / r) * DEG }
      : { ...c, x: c.x - dx / w / c.k, y: c.y - dy / h / c.k });
    this.#redraw();
  }

  // ---------- fingers ----------

  #down(e: PointerEvent) {
    if (!this.#scene?.look) return;
    this.#canvas.setPointerCapture(e.pointerId);
    this.#fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    this.#tap = this.#fingers.size === 1 ? { x: e.offsetX, y: e.offsetY } : null;
  }
  #move(e: PointerEvent) {
    const was = this.#fingers.get(e.pointerId);
    if (!was) return;
    const now = { x: e.offsetX, y: e.offsetY };
    if (this.#tap) {
      if (Math.hypot(now.x - this.#tap.x, now.y - this.#tap.y) < SLOP) return;
      this.#tap = null;
    }
    this.#fingers.set(e.pointerId, now);
    const other = [...this.#fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (!other) return this.#pan(now.x - was.x, now.y - was.y);
    const before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y);
    this.#pan((now.x - was.x) / 2, (now.y - was.y) / 2);
    if (before > 0) this.#zoomAt(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
  }
  #up(e: PointerEvent, lifted: boolean) {
    this.#fingers.delete(e.pointerId);
    const tap = this.#tap;
    this.#tap = null;
    if (!tap || !lifted || !this.#scene?.pick) return;
    const at = this.pointAt(tap.x, tap.y);
    if (!at) return;
    this.#ghost = at;
    this.#redraw();
    this.dispatchEvent(new CustomEvent("map-tap", { detail: { lon: at[0], lat: at[1] } }));
  }

  /** The place under a point of the element, or null off the map. */
  pointAt(x: number, y: number): LonLat | null {
    const p = this.#projection(this.#cam);
    const at = p.invert?.([x, y]);
    if (!at || !at.every(Number.isFinite)) return null;
    const back = p(at); // off the edge of the globe (or the flat map) the way back lands elsewhere
    if (!back || Math.hypot(back[0] - x, back[1] - y) > 1.5 || Math.abs(at[1]) > 90 || Math.abs(at[0]) > 180) return null;
    return [Math.round(at[0] * 1000) / 1000, Math.round(at[1] * 1000) / 1000];
  }

  /** Look straight at a place, and say where on the element it is now (browser tests aim with this). */
  aim(at: LonLat, k = 3): { x: number; y: number } | null {
    this.#fly = null;
    if (this.#round) this.#cam = this.#hold({ x: at[0], y: at[1], k });
    else {
      const p = this.#projection({ x: 0.5, y: 0.5, k: 1 })([...at]);
      if (!p) return null;
      this.#cam = this.#hold({ x: p[0] / this.#size.w, y: p[1] / this.#size.h, k });
    }
    this.#redraw();
    const p = this.#projection(this.#cam)([...at]);
    return p && { x: p[0], y: p[1] };
  }

  // ---------- drawing ----------

  #measure() {
    const w = this.clientWidth, h = this.clientHeight;
    if (!w || !h || (w === this.#size.w && h === this.#size.h)) return;
    const first = !this.#size.w;
    this.#size = { w, h };
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.#canvas.width = Math.round(w * dpr);
    this.#canvas.height = Math.round(h * dpr);
    if (first && this.#scene?.target) this.#goToAnswer();
    this.#draw(performance.now());
  }

  #redraw() {
    if (this.#frame || !this.isConnected) return;
    this.#frame = requestAnimationFrame((t) => {
      this.#frame = 0;
      this.#draw(t);
    });
  }

  #draw(now: number) {
    const s = this.#scene;
    const { w, h } = this.#size;
    const g = this.#canvas.getContext("2d");
    if (!s || !w || !g) return;
    let moving = false;
    if (this.#fly) {
      const f = this.#fly;
      const t = clamp((now - f.at) / f.ms, 0, 1);
      const e = ease(t);
      this.#cam = { x: f.from.x + (f.to.x - f.from.x) * e, y: f.from.y + (f.to.y - f.from.y) * e, k: f.from.k * (f.to.k / f.from.k) ** e };
      if (t >= 1) this.#cam = this.#hold(this.#cam), (this.#fly = null);
      else moving = true;
    }
    const dpr = this.#canvas.width / w;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineJoin = g.lineCap = "round";
    const p = this.#projection(this.#cam);
    const path = geoPath(p, g);
    const fill = (o: Parameters<typeof path>[0], color: string) => { g.beginPath(); path(o); g.fillStyle = color; g.fill(); };
    const line = (o: Parameters<typeof path>[0], color: string, width: number) => { g.beginPath(); path(o); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };

    if (s.map === "world") {
      fill({ type: "Sphere" }, SEA);
      line(GRATICULE, DEEP, 1);
    } else {
      g.fillStyle = TABLE;
      g.fillRect(0, 0, w, h);
    }
    // the answer fades in a beat after the pins
    const lit = s.target ? (this.#calm ? 1 : clamp((now - this.#shownAt - 500) / 500, 0, 1)) : 0;
    if (s.target && lit < 1) moving = true;
    const glow = (draw: () => void) => { g.globalAlpha = lit; draw(); g.globalAlpha = 1; };
    if (s.target?.ocean && lit) glow(() => fill(OCEANS[s.target!.ocean!](), TEAL));
    fill({ type: "FeatureCollection", features: shapesOf[s.map]() }, LAND);
    if (s.target && lit && !s.target.at && !s.target.ocean) {
      glow(() => {
        fill({ type: "FeatureCollection", features: targetShapes(s.map, s.target!) }, ORANGE);
        if (s.target!.russia) this.#halfRussia(g, path, s.target!.russia);
      });
    }
    if (s.borders) line(linesOf(s.map, true), SOFT, s.map === "us" ? 1.6 : 1);
    line(linesOf(s.map, false), BROWN, Math.min(2.4, 1.1 + this.#cam.k * 0.25));
    if (s.map === "world") line({ type: "Sphere" }, BROWN, 5);

    const seen = (at: LonLat) => !this.#round || geoDistance([...at], [this.#cam.x, this.#cam.y]) < Math.PI / 2;
    const spot = s.target && spotOf(s.map, s.target);
    if (spot && lit) {
      g.globalAlpha = lit * 0.75;
      g.setLineDash([3, 9]);
      // a big family's lines would cover the map: then only the closest get one
      for (const q of s.pins) if (!q.on && (s.pins.length <= 12 || q.best)) line({ type: "LineString", coordinates: [[...q.at], [...spot]] }, BROWN, 3.5);
      g.setLineDash([]);
      g.globalAlpha = 1;
      const at = s.target!.at && seen(spot) && p([...spot]);
      if (at) star(g, at[0], at[1], (s.look ? 17 : 24) * (0.4 + 0.6 * lit));
    }
    const pins: Pin[] = this.#ghost ? [{ id: "ghost", at: this.#ghost, face: s.face }] : [...s.pins];
    pins.sort((a, b) => Number(!!a.best) - Number(!!b.best) || b.at[1] - a.at[1]);
    const r = s.look ? 21 : pins.length > 14 ? 19 : 25;
    pins.forEach((q, i) => {
      const at = seen(q.at) && p([...q.at]);
      if (!at) return;
      const t = this.#shownAt && !this.#calm && !s.look ? clamp((now - this.#shownAt - i * 40) / 260, 0, 1) : 1;
      if (t < 1) moving = true;
      if (t > 0) drawPin(g, at[0], at[1] - (1 - ease(t)) * 60, r, q.face, q.best ? MUSTARD : ORANGE);
    });
    if (moving) this.#redraw();
  }

  /** Russia, filled only on one side of the Urals. */
  #halfRussia(g: CanvasRenderingContext2D, path: ReturnType<typeof geoPath>, side: "west" | "east") {
    const russia = shapesOf.world().find((x) => x.id === RUSSIA)!;
    // a box over that half, corners joined along parallels closely enough to look straight
    const [a, b] = side === "west" ? [15, URALS] : [URALS, 195];
    const along = (lat: number) => Array.from({ length: 10 }, (_, i): [number, number] => [turn(a + ((b - a) * i) / 9), lat]);
    const ring = [...along(84), ...along(38).reverse()];
    const box = (c: [number, number][]): Polygon => ({ type: "Polygon", coordinates: [[...c, c[0]]] });
    const f = geoArea(box(ring)) < 2 * Math.PI ? box(ring) : box([...ring].reverse());
    g.save();
    g.beginPath();
    path(f);
    g.clip();
    g.beginPath();
    path(russia);
    g.fillStyle = ORANGE;
    g.fill();
    g.restore();
  }
}

function drawPin(g: CanvasRenderingContext2D, x: number, y: number, r: number, face: string, color: string) {
  const cy = y - r * 1.75;
  g.beginPath();
  g.arc(x, cy, r, Math.PI * 0.82, Math.PI * 0.18);
  g.lineTo(x, y);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = BROWN;
  g.lineWidth = 3.5;
  g.stroke();
  g.beginPath();
  g.arc(x, cy, r * 0.74, 0, Math.PI * 2);
  g.fillStyle = LAND;
  g.fill();
  g.font = `${Math.round(r * 1.05)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = BROWN;
  g.fillText(face, x, cy + r * 0.08);
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2, d = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
  g.fillStyle = MUSTARD;
  g.fill();
  g.strokeStyle = BROWN;
  g.lineWidth = 3.5;
  g.stroke();
}

if (typeof customElements !== "undefined" && !customElements.get(FgMap.tag)) customElements.define(FgMap.tag, MapElement);
