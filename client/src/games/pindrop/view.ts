// Pin Drop screens. TV: the place in big letters over an empty map, then where it really is with
// everyone's pins and how far off each one was. Phone: a map of your own to look around and pin.
// Everything renders a view the server already filtered for this screen; the map draws itself (map.ts).
import type { Html } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import type { PinDropView } from "../../../../src/games/pindrop/protocol";
import { G, confirm, roomAct, type Model } from "../../main";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, plural, say, seg, whosIn, yesNo } from "../../ui";
import type { Cue, GameUi, H, SetOpt } from "../types";
import FgMap, { type Pin, type Scene } from "./map";

type V = PinDropView;
type Place = V["place"];
type Row = NonNullable<V["result"]>["rows"][string];

const LEVEL: Record<V["level"], string> = { continents: "Continents and oceans", states: "US states", countries: "Countries", uscities: "US cities", cities: "World cities" };

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });
const roundLabel = (g: V) => `Round ${g.round} of ${g.rounds}`;
const times = (g: V) => (g.times === 1 ? "" : g.times === 2 ? "Double points!" : "Triple points!");

const THE = /Ocean$|^(USA|United |Netherlands|Philippines|Bahamas|DR Congo|Republic |Central African |Dominican |Solomon )/;
/** "the Pacific Ocean", "Peru", "Boise, Idaho". */
export const spoken = (p: Pick<Place, "name" | "where">): string => {
  const the = (n: string) => (THE.test(n) ? `the ${n}` : n);
  return p.where ? `${p.name}, ${the(p.where)}` : the(p.name);
};
export const placeLine = (p: Pick<Place, "name" | "where">) => `Where is ${spoken(p)}?`;

/** How far off, the way a family says it. */
export const away = (km: number): string => {
  if (km < 1) return "Right on it!";
  const miles = Math.max(1, Math.round(km * 0.621371));
  return `${miles.toLocaleString("en-US")} ${miles === 1 ? "mile" : "miles"} away`;
};

const map = (h: H, key: string, cls: string, scene: Scene, tappable: boolean): Html => {
  const el = FgMap.withMessage(h);
  return el(
    [
      h.Key(key),
      h.Class(`pin-map ${cls}`),
      h.Role("img"),
      h.AriaLabel(scene.map === "us" ? "Map of the USA" : "Map of the world"),
      el.Scene(JSON.stringify(scene)),
      ...(tappable ? [el.OnMapTap(({ lon, lat }) => G({ a: "pdPin", at: [lon, lat] }))] : []),
    ],
    [],
  );
};

const borders = (g: V) => g.borders && g.level !== "continents";

const headline = (h: H, g: V, size: "tv" | "phone"): Html =>
  h.div([h.Class(`pin-head on-${size}`)], [
    g.place.emoji ? h.span([h.Class("pin-pic")], [g.place.emoji]) : null,
    h.div([], [
      h.h1([h.Class(size === "tv" ? "headline pin-name" : "pin-name")], [g.place.name]),
      g.place.where ? h.p([h.Class("pin-where")], [g.place.where]) : null,
    ]),
  ]);

// ---------- TV ----------

/** The rows of the TV's round table: closest first. */
const byPoints = (g: V): [string, Row][] => Object.entries(g.result!.rows).sort(([, a], [, b]) => b.points - a.points || a.km - b.km);
const MAX_ROWS = 9;

const roundTable = (h: H, s: P.State, g: V): Html => {
  const rows = byPoints(g);
  const missed = g.seated.filter((p) => !(p in g.result!.rows)).length;
  return h.div([h.Class(`panel pin-table ${rows.length > 5 ? "lots" : ""}`)], [
    ...rows.slice(0, MAX_ROWS).map(([pid, r]) =>
      h.div([h.Class(`row ${g.result!.best.includes(pid) ? "best" : ""}`)], [
        h.span([h.Class("pin-av")], [avatarOf(s.room, pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, pid), h.small([], [away(r.km)])]),
        h.span([h.Class("plus")], [`+${r.points}`]),
      ]),
    ),
    rows.length > MAX_ROWS ? h.p([h.Class("more")], [`and ${rows.length - MAX_ROWS} more. Yours is on your phone.`]) : null,
    missed && rows.length <= MAX_ROWS ? h.p([h.Class("more")], [rows.length ? `${plural(missed, "player")} didn't drop a pin.` : "Nobody dropped a pin!"]) : null,
  ]);
};

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html =>
  h.div(
    [h.Class("panel pin-scores")],
    g.standings.slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("pin-av")], [avatarOf(s.room, r.pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );

const tvMap = (m: Model, h: H, s: P.State, g: V): Html => {
  const r = g.result;
  const pins: Pin[] = r ? Object.entries(r.rows).map(([id, x]) => ({ id, at: x.at, face: avatarOf(s.room, id), best: r.best.includes(id), on: x.km === 0 })) : [];
  return h.div([h.Class("pin-tv")], [
    h.div([h.Class("pin-top")], [
      headline(h, g, "tv"),
      h.div([h.Class("pin-level")], [h.b([], [LEVEL[g.level]]), times(g) ? h.span([], [times(g)]) : null]),
    ]),
    h.div([h.Class("pin-split")], [
      map(h, "tv", "on-tv", { map: g.map, globe: false, borders: borders(g), pick: false, look: false, face: "", pins, target: r?.target ?? null }, false),
      h.div([h.Class(`pin-aside ${g.seated.length > 6 ? "lots" : ""}`)], r
        ? [roundTable(h, s, g), g.round > 1 && Object.keys(r.rows).length <= 4 ? h.div([h.Class("pin-lead")], [h.h2([], ["Leading"]), scoreboard(h, s, g, 3)]) : null]
        : [
            g.deadline !== null ? pie(h, clock(g), m.now) : null,
            h.p([h.Class("subline")], [`${g.done.length} of ${g.seated.length} locked in`]),
            whosIn(h, s.room, g.seated, g.done),
          ]),
    ]),
  ]);
};

const tvOver = (h: H, s: P.State, g: V): Html => {
  const top = g.standings.filter((r) => r.place === 1);
  return h.div([h.Class("pin-over")], [
    h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
      h.div([h.Class("big")], top.slice(0, 4).map((r) => avatarOf(s.room, r.pid))),
      h.h1([], [top.length > 1 ? "It's a tie!" : `${nameOf(s.room, top[0]?.pid)} wins!`]),
      h.p([], [plural(top[0]?.score ?? 0, "point")]),
    ]),
    scoreboard(h, s, g, 10),
  ]);
};

const nextLabel = (g: V) => (g.round >= g.rounds ? "See who won" : "Next place");

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "pin":
      return [tvMap(m, h, s, g), [btn(h, "go", G({ a: "pdShow" }), "Show answer", "check"), btn(h, "plain", G({ a: "pdSkip" }), "New place", "shuffle")], roundLabel(g)];
    case "reveal":
      return [tvMap(m, h, s, g), [btn(h, "go", G({ a: "pdNext" }), nextLabel(g), "play")], roundLabel(g)];
    case "gameOver":
      return [tvOver(h, s, g), [btn(h, "go", G({ a: "pdAgain" }), "Play again", "undo")], ""];
  }
};

// ---------- PHONE ----------

const phoneMap = (h: H, me: P.PlayerView, g: V): Html => {
  const row = g.result?.rows[me.id];
  const at = row?.at ?? g.me.pin;
  return map(
    h,
    `${me.id}:${g.round}:${g.place.id}`, // a new place, or another kid's turn on this phone, starts from the top
    g.me.locked && !g.result ? "locked" : "",
    { map: g.map, globe: g.map === "world", borders: borders(g), pick: g.phase === "pin" && !g.me.locked, look: true, face: me.avatar, pins: at ? [{ id: me.id, at, face: me.avatar, on: row?.km === 0 }] : [], target: g.result?.target ?? null },
    g.phase === "pin" && !g.me.locked,
  );
};

const phonePin = (m: Model, h: H, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const left = g.seated.length - g.done.length;
  return [
    [
      h.div([h.Class("turn-bar")], [g.deadline !== null ? pie(h, clock(g), m.now) : null, headline(h, g, "phone")]),
      phoneMap(h, me, g),
    ],
    g.me.locked
      ? [h.p([h.Class("count-note")], [`Locked in! Waiting for ${plural(left, "more player")}.`]), btn(h, "plain sm", G({ a: "pdMove" }), "Move my pin", "undo")]
      : g.me.pin
        ? [btn(h, "go", G({ a: "pdLock" }), "Lock it in", "check")]
        : [h.p([h.Class("count-note")], [g.map === "us" ? "Tap the map to drop your pin." : "Drag to spin. Tap to drop your pin."])],
  ];
};

const phoneReveal = (h: H, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const row = g.result!.rows[me.id];
  const best = g.result!.best.includes(me.id);
  const total = g.standings.find((x) => x.pid === me.id)?.score ?? 0;
  return [
    [
      h.div([h.Class("pin-result")], [
        h.b([h.Class("pts")], [row ? `+${row.points}` : "0"]),
        h.div([], [h.h2([], [row ? away(row.km) : g.me.seated ? "No pin this time" : "You're in next round!"]), h.p([], [`${g.place.name}${best && g.seated.length > 1 ? ". You were closest!" : ""}`])]),
      ]),
      phoneMap(h, me, g),
    ],
    [h.p([h.Class("count-note")], [`You have ${plural(total, "point")}`])],
  ];
};

const phone = (m: Model, h: H, _s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "pin":
      if (!g.me.seated) return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen.", "h1")], []];
      return phonePin(m, h, me, g);
    case "reveal":
      return phoneReveal(h, me, g);
    case "gameOver": {
      const row = g.standings.find((x) => x.pid === me.id);
      const won = row?.place === 1;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : `You came ${ordinal(row?.place ?? g.standings.length)}!`, plural(row?.score ?? 0, "point"), "h1")], []];
    }
  }
};

/** Buttons for the ⭐ helper's phone. */
const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "pin":
      return [btn(h, "go sm", G({ a: "pdShow" }), "Show answer", "check"), btn(h, "plain sm", G({ a: "pdSkip" }), "New place", "shuffle")];
    case "reveal":
      return [btn(h, "go sm", G({ a: "pdNext" }), nextLabel(g), "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "pdAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

// ---------- lobby ----------

const levelName = (v: P.Opts[string]) => (v === "climb" ? "Easy to hard" : LEVEL[v as V["level"]]);
const CONTINENTS = 12; // seven continents, five oceans

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] =>
  [
    seg(h, "Find", ["climb", "continents", "states", "countries", "uscities", "cities"], o.level, set("level"), levelName),
    o.level === "continents" || o.level === "states" ? null : seg(h, "Places", ["famous", "all"], o.places, set("places"), (v) => (v === "famous" ? "Famous ones" : "Any")),
    o.level === "continents" ? null : seg(h, "Show borders", [true, false], o.borders, set("borders"), yesNo),
    seg(h, "Rounds", [5, 10, 15], o.rounds, set("rounds")),
    seg(h, "Seconds", [0, 20, 30, 45, 60], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
    seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
  ].filter((x): x is Html => x !== null);

const lobbyNote = (o: P.Opts): string | null =>
  o.level === "continents" && Number(o.rounds) > CONTINENTS ? `There are ${CONTINENTS} continents and oceans, so ${Number(o.rounds) - CONTINENTS} will come up twice.` : null;

// ---------- cues ----------

const cues = (prev: V | null, g: V, { onTv, me, state }: { onTv: boolean; me: P.PlayerView | null; state: P.State }): Cue[] => {
  const fresh = g.phase === "pin" && (!prev || prev.phase !== "pin" || prev.place.id !== g.place.id);
  const shown = prev?.phase === "pin" && g.phase === "reveal";
  const out: Cue[] = [];
  if (onTv) {
    if (fresh && g.readAloud) out.push({ kind: "say", text: placeLine(g.place) });
    if (shown) {
      out.push({ kind: "beep", freq: 440, dur: 0.1, wave: "triangle", vol: 0.25 }, { kind: "beep", freq: 660, dur: 0.18, wave: "triangle", vol: 0.25 });
      const best = g.result!.best;
      if (g.readAloud && best.length && best.length <= 3 && g.seated.length > 1) out.push({ kind: "say", text: `${andList(best.map((p) => nameOf(state.room, p)))} ${best.length > 1 ? "are" : "is"} closest!` });
    }
  } else if (fresh && prev) out.push({ kind: "phone", cue: "nudge" });
  else if (shown && me && g.result!.best.includes(me.id)) out.push({ kind: "phone", cue: "yay" });
  return out;
};

export const PinDropUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["📍"]),
  lobbyOpts,
  lobbyNote,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
