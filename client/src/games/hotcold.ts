// Hot or Cold screens. TV: the question card and who's guessed, then the reveal: every pawn lands
// on a heat strip whose colored bands are the scoring zones, the answer flag drops in, and the
// list ranks everyone hottest first. Phone: a big number pad, then your own thermometer.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { Heat, HotColdRow, HotColdView } from "../../../src/games/hotcold/protocol";
import { G, Message, confirm, roomAct, type Model } from "../main";
import { andList, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = HotColdView;

const MAX_DIGITS = 7;
const fmt = (n: number) => n.toLocaleString("en-US");
/** Read out when the answer is shown. */
export const answerLine = (n: number) => `The answer is ${fmt(n)}!`;

export const HEAT: Readonly<Record<Heat, { emoji: string; label: string; level: number }>> = {
  bullseye: { emoji: "🎯", label: "Bullseye!", level: 1 },
  fire: { emoji: "🔥", label: "On fire!", level: 0.9 },
  hot: { emoji: "🌶️", label: "Hot", level: 0.74 },
  warm: { emoji: "☀️", label: "Warm", level: 0.56 },
  cool: { emoji: "💧", label: "Cool", level: 0.38 },
  cold: { emoji: "🧊", label: "Cold", level: 0.18 },
  bust: { emoji: "💥", label: "Too high!", level: 0.1 },
};

// The scoring bands, as shares of the answer (mirrors the server's BANDS).
const BANDS: ReadonlyArray<readonly [Heat, number]> = [["fire", 0.05], ["hot", 0.15], ["warm", 0.35], ["cool", 0.7]];
const COLOR: Readonly<Record<Heat, string>> = {
  bullseye: "var(--hc-fire)", fire: "var(--hc-fire)", hot: "var(--hc-hot)", warm: "var(--hc-warm)", cool: "var(--hc-cool)", cold: "var(--hc-cold)", bust: "var(--hc-bust)",
};

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const pct = (v: number, top: number) => Math.min(100, Math.max(0, (v / Math.max(1, top)) * 100));

/** The heat strip's background: hard-edged bands, hottest at the answer. */
export const stripGradient = (answer: number, top: number, under: boolean): string => {
  const stops: Array<[number, Heat]> = []; // [band upper edge in value, heat below it]
  const below = [...BANDS].reverse(); // cool, warm, hot, fire (outermost first)
  stops.push([answer * (1 - 0.7), "cold"]);
  for (let i = 0; i < below.length - 1; i++) stops.push([answer * (1 - below[i + 1][1]), below[i][0]]);
  if (under) {
    stops.push([answer, "fire"]);
    stops.push([Infinity, "bust"]);
  } else {
    for (const [heat, w] of BANDS) stops.push([answer * (1 + w), heat]);
    stops.push([Infinity, "cold"]);
  }
  let from = 0;
  const parts: string[] = [];
  for (const [edge, heat] of stops) {
    const to = edge === Infinity ? 100 : pct(edge, top);
    if (to > from) parts.push(`${COLOR[heat]} ${from.toFixed(2)}% ${to.toFixed(2)}%`);
    from = Math.max(from, to);
    if (from >= 100) break;
  }
  return `linear-gradient(90deg, ${parts.join(", ")})`;
};

/** Stack pawns that would overlap into lanes above the strip. */
export const lanes = (xs: ReadonlyArray<number>, gap: number, maxLanes = 7): number[] => {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const ends: number[] = [];
  const out = new Array<number>(xs.length).fill(0);
  for (const [x, i] of order) {
    let lane = ends.findIndex((e) => x - e >= gap);
    if (lane === -1) lane = ends.length < maxLanes ? ends.length : ends.indexOf(Math.min(...ends));
    ends[lane] = x;
    out[i] = lane;
  }
  return out;
};

const heatChip = (h: H, heat: Heat, cls = ""): Html =>
  h.span([h.Class(`hc-chip ${cls}`), h.Style({ "--heat": COLOR[heat] })], [HEAT[heat].emoji, " ", HEAT[heat].label]);

const questionCard = (h: H, g: V, cls = ""): Html =>
  h.div([h.Class(`panel hc-q ${cls}`)], [h.span([h.Class("pic")], [g.question.emoji]), h.h2([], [g.question.text])]);

const hintLine = (h: H, g: V): Html | null =>
  g.rules.hints || g.rules.scoring === "under"
    ? h.div([h.Class("hc-hints")], [
        g.rules.hints ? h.span([h.Class("hc-range")], [`Between 0 and ${fmt(g.top)}`]) : null,
        g.rules.scoring === "under" ? h.span([h.Class("hc-range under")], ["Don't go over!"]) : null,
      ])
    : null;

// ---------- TV ----------

const strip = (h: H, s: P.State, g: V): Html => {
  const r = g.result!;
  const xs = r.rows.map((row) => pct(row.guess, g.top));
  const ln = lanes(xs, r.rows.length > 16 ? 2.6 : 3.6);
  const depth = Math.max(1, ...ln.map((l) => l + 1));
  const ax = pct(r.answer, g.top);
  return h.div([h.Class(`hc-track ${r.rows.length > 16 ? "many" : ""}`), h.Style({ "--lanes": String(depth) })], [
    h.div(
      [h.Class("pawns")],
      r.rows.map((row, i) =>
        h.span(
          [
            h.Class(`hc-pawn ${row.guess > g.top ? "off" : ""} ${row.closest ? "best" : ""}`),
            h.Style({ left: `${xs[i]}%`, "--lane": String(ln[i]), "--i": String(i), "--heat": COLOR[row.heat] }),
            h.Title(`${nameOf(s.room, row.pid)}: ${fmt(row.guess)}`),
          ],
          [h.span([], [playerOf(s.room, row.pid)?.avatar ?? "?"])],
        ),
      ),
    ),
    h.div([h.Class("strip"), h.Style({ background: stripGradient(r.answer, g.top, g.rules.scoring === "under") })], [h.span([h.Class("cover")], [])]),
    h.div([h.Class("flag"), h.Style({ left: `${ax}%` })], [h.span([h.Class("pole")], []), h.b([], [fmt(r.answer)])]),
    h.div([h.Class("ends")], [h.span([], ["0"]), h.span([], [fmt(g.top)])]),
  ]);
};

const rowsList = (h: H, s: P.State, rows: ReadonlyArray<HotColdRow>, limit: number): Html =>
  h.div(
    [h.Class("panel hc-rows")],
    rows.slice(0, limit).map((r, i) =>
      h.div([h.Class(`row ${r.closest ? "best" : ""}`), h.Style({ "--i": String(i) })], [
        h.span([h.Class("av")], [playerOf(s.room, r.pid)?.avatar ?? "?"]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class("num")], [fmt(r.guess)]),
        heatChip(h, r.heat),
        h.span([h.Class("pts")], [r.points ? `+${r.points}` : ""]),
      ]),
    ).concat(rows.length > limit ? [h.p([h.Class("more")], [`and ${rows.length - limit} more`])] : []),
  );

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html =>
  h.div(
    [h.Class("panel hc-scores")],
    g.standings.filter((r) => playerOf(s.room, r.pid)).slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("av")], [playerOf(s.room, r.pid)?.avatar ?? "?"]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const of = `Question ${g.round} of ${g.rules.rounds}`;
  switch (g.phase) {
    case "guess":
      return [
        h.div([h.Class("hc-ask")], [
          h.div([h.Class("hc-ask-top")], [
            questionCard(h, g, "in"),
            g.rules.seconds > 0 ? pie(h, clock(g), m.now, "big") : h.div([h.Class("hc-therm big"), h.AriaHidden(true)], [h.span([h.Class("bulb")], []), h.span([h.Class("tube")], [])]),
          ]),
          hintLine(h, g),
          whosIn(h, s.room, g.seated, g.guessed, "var(--hc-hot)"),
          h.p([h.Class("subline")], [`${g.guessed.length} of ${g.seated.length} guessed`]),
        ]),
        [btn(h, "go", G({ a: "reveal" }), "Show the answer", "eye")],
        of,
      ];
    case "reveal": {
      const r = g.result!;
      const best = r.rows.filter((x) => x.closest).map((x) => nameOf(s.room, x.pid));
      return [
        h.div([h.Class("hc-reveal")], [
          h.div([h.Class("hc-reveal-head")], [
            questionCard(h, g, "small"),
            h.div([h.Class("hc-answer in")], [h.small([], ["The answer"]), h.b([], [fmt(r.answer)]), r.fact ? h.p([], [r.fact]) : null]),
          ]),
          r.rows.length ? strip(h, s, g) : h.p([h.Class("subline")], ["Nobody guessed this one!"]),
          h.div([h.Class("hc-reveal-foot")], [
            r.rows.length ? rowsList(h, s, r.rows, 8) : null,
            best.length ? h.div([h.Class("panel hc-best in2")], [h.span([h.Class("pic")], ["🏅"]), h.div([], [h.b([], [andList(best)]), h.small([], [best.length > 1 ? `Closest! +2 each` : "Closest! +2"])])]) : null,
          ]),
        ]),
        [btn(h, "go", G({ a: "next" }), g.round >= g.rules.rounds ? "See who won" : "Next question", "play")],
        of,
      ];
    }
    case "gameOver": {
      const ws = g.winners;
      return [
        h.div([h.Class("hc-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--hc-fire)" })], [
            h.div([h.Class("big")], ws.length ? ws.slice(0, 4).map((id) => playerOf(s.room, id)?.avatar ?? "?") : ["🧊"]),
            h.h1([], [ws.length === 0 ? "Everyone's frozen!" : ws.length > 1 ? `${andList(ws.map((id) => nameOf(s.room, id)))} tie!` : `${nameOf(s.room, ws[0])} wins!`]),
          ]),
          scoreboard(h, s, g, 10),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

/** Typed digits live in the text input "hc" as `round|digits`, so a new question starts empty. */
const typed = (m: Model, g: V): string => {
  const raw = m.inputs.hc ?? "";
  const [r, d] = raw.split("|");
  return r === String(g.round) ? (d ?? "") : "";
};
const setTyped = (g: V, digits: string) => Message.ChangedText({ key: "hc", value: `${g.round}|${digits}`, max: 12 + MAX_DIGITS });
const editKey = (g: V) => `${g.round}:${g.me.guess}`;

const keypad = (h: H, g: V, digits: string): Html => {
  const key = (label: string, next: string, cls = "", aria?: string) =>
    h.button([h.Type("button"), h.Class(`k ${cls}`), h.OnClick(setTyped(g, next)), ...(aria ? [h.AriaLabel(aria)] : [])], [label]);
  const add = (d: string) => (digits === "0" ? d : digits.length >= MAX_DIGITS ? digits : digits + d);
  return h.div([h.Class("hc-pad")], [
    ..."123456789".split("").map((d) => key(d, add(d))),
    key("C", "", "clear", "Clear"),
    key("0", add("0")),
    key("⌫", digits.slice(0, -1), "back", "Delete"),
  ]);
};

const thermometer = (h: H, heat: Heat | null): Html =>
  h.div([h.Class(`hc-therm ${heat ?? "none"}`), h.Style({ "--level": String(heat ? HEAT[heat].level : 0.05), "--heat": heat ? COLOR[heat] : "var(--hc-cold)" }), h.AriaHidden(true)], [
    h.span([h.Class("tube")], [h.span([h.Class("mercury")], [])]),
    h.span([h.Class("bulb")], []),
  ]);

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated && g.phase === "guess")
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen and think of a number.", "h1")], []];
  switch (g.phase) {
    case "guess": {
      const editing = g.me.guess !== null && m.inputs.hcEdit === editKey(g);
      if (g.me.guess !== null && !editing) {
        const left = g.seated.length - g.guessed.length;
        return [
          [
            questionCard(h, g, "hc-mobile"),
            h.div([h.Class("hc-locked in")], [h.small([], ["Your guess"]), h.b([], [fmt(g.me.guess)])]),
            h.p([h.Class("count-note")], [left > 0 ? `Waiting for ${plural(left, "more player")}…` : "Here comes the answer!"]),
          ],
          [h.button([h.Class("btn plain block"), h.Type("button"), h.OnClick(Message.ChangedText({ key: "hcEdit", value: editKey(g), max: 40 }))], [icon(h, "undo"), "Change my number"])],
        ];
      }
      const digits = typed(m, g);
      const n = Number(digits);
      return [
        [
          h.div([h.Class("turn-bar hc-bar")], [g.rules.seconds > 0 ? pie(h, clock(g), m.now) : null, questionCard(h, g, "hc-mobile")]),
          hintLine(h, g),
          h.div([h.Class(`hc-display ${digits ? "" : "empty"}`), h.Role("status"), h.AriaLabel(digits ? `Your number: ${fmt(n)}` : "Type a number")], [digits ? fmt(n) : "?"]),
          keypad(h, g, digits),
        ],
        [
          btn(h, "go xl block", Message.SubmittedText({ key: "hc", act: { t: "act", scope: "game", a: "hcGuess", n } }), editing ? "Change it" : "Lock it in", "check", !digits),
          editing ? h.button([h.Class("btn plain sm block"), h.Type("button"), h.OnClick(Message.ChangedText({ key: "hcEdit", value: "", max: 40 }))], [`Keep ${fmt(g.me.guess!)}`]) : null,
        ],
      ];
    }
    case "reveal": {
      const r = g.result!;
      const mine = r.rows.find((x) => x.pid === me.id);
      if (!mine)
        return [[thermometer(h, null), say(h, "No guess this time", `The answer was ${fmt(r.answer)}.`, "h1")], []];
      const place = r.rows.indexOf(mine) + 1;
      return [
        [
          thermometer(h, mine.heat),
          h.div([h.Class("hc-say"), h.Style({ "--heat": COLOR[mine.heat] })], [say(h, `${HEAT[mine.heat].emoji} ${HEAT[mine.heat].label}`, `You said ${fmt(mine.guess)}. The answer was ${fmt(r.answer)}.`, "h1")]),
          h.div([h.Class("hc-mine")], [
            mine.closest ? h.span([h.Class("hc-chip"), h.Style({ "--heat": "var(--mustard)" })], ["🏅 Closest!"]) : h.span([h.Class("hc-chip plain")], [`${ordinal(place)} of ${r.rows.length}`]),
            h.span([h.Class("hc-chip plain")], [mine.points ? `+${plural(mine.points, "point")}` : "No points"]),
          ]),
        ],
        [],
      ];
    }
    case "gameOver": {
      const row = g.standings.find((r) => r.pid === me.id);
      const won = g.winners.includes(me.id);
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : row ? `You came ${ordinal(row.place)}!` : "Good game!", plural(row?.score ?? 0, "point"), "h1")], []];
    }
  }
};

export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "guess": return [btn(h, "go sm", G({ a: "reveal" }), "Show answer", "eye")];
    case "reveal": return [btn(h, "go sm", G({ a: "next" }), g.round >= g.rules.rounds ? "See who won" : "Next question", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Questions", [5, 8, 12], o.rounds, set("rounds")),
  seg(h, "Seconds", [20, 30, 45, 60, 0], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Scoring", ["closest", "under"], o.scoring, set("scoring"), (v) => (v === "under" ? "Don't go over" : "Closest wins")),
  seg(h, "Show a range", [true, false], o.hints, set("hints"), yesNo),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const fresh = g.phase === "guess" && (!prev || prev.round !== g.round || prev.phase !== "guess");
  const revealed = g.phase === "reveal" && prev?.phase === "guess";
  if (onTv) {
    if (!g.rules.readAloud) return [];
    if (fresh) return [{ kind: "say", text: g.question.text }];
    if (revealed && g.result) return [{ kind: "say", text: answerLine(g.result.answer) }];
    return [];
  }
  if (!me || !prev) return [];
  if (fresh) return [{ kind: "buzz", pattern: [120, 80, 120] }];
  if (revealed) {
    const mine = g.result?.rows.find((r) => r.pid === me.id);
    if (mine && (mine.heat === "bullseye" || mine.heat === "fire" || mine.heat === "hot")) return [{ kind: "buzz", pattern: [400] }];
    if (mine) return [{ kind: "buzz", pattern: [40, 60, 40, 60, 40] }];
  }
  return [];
};

export const HotColdUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🌡️"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
