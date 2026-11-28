// Game-box primitives shared by the TV and phone views: drawn icons, the hat of names,
// the spinner timer (pie), team board lanes (pile), name tags.
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../src/protocol";
import type { Message } from "./main";

type H = HtmlBuilder<Message>;

// One stroke family (24 grid, 2.6 round) for every control icon.
const ICONS = {
  play: ["M8 5.2v13.6L19 12z"],
  check: ["M4.5 12.8l5 5L19.5 6.8"],
  skip: ["M5 6l6.5 6L5 18", "M12.5 6l6.5 6-6.5 6"],
  undo: ["M9 14L4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"],
  pause: ["M8.5 5v14", "M15.5 5v14"],
  stop: ["M6.5 6.5h11v11h-11z"],
  shuffle: ["M3 7h3.5c4 0 6.5 10 11 10H21", "M3 17h3.5c1.6 0 2.8-1.6 3.9-3.6", "M13.6 9.6C14.7 8 15.8 7 17.5 7H21", "M18 4l3 3-3 3", "M18 14l3 3-3 3"],
  plus: ["M12 5v14", "M5 12h14"],
  dice: ["M5.5 4h13a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4z", "M9 9h.01", "M15 9h.01", "M12 12h.01", "M9 15h.01", "M15 15h.01"],
  x: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"],
  star: ["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"],
  door: ["M14 4h5v16h-5", "M10 8l-4 4 4 4", "M6 12h10"],
  swap: ["M5 8h13l-3.5-3.5", "M19 16H6l3.5 3.5"],
  talk: ["M4 5.5h16v10.5H11l-5 4v-4H4z"],
  act: ["M12 2.8a2 2 0 1 1 0 4 2 2 0 0 1 0-4z", "M12 9v6", "M12 15l-3.5 5.5", "M12 15l3.5 5.5", "M5 6l7 4.5L19 6"],
  moon: ["M19.5 14.5A7.8 7.8 0 1 1 9.5 4.5a6.2 6.2 0 0 0 10 10z"],
  tv: ["M3.5 5.5h17v11h-17z", "M9 20.5h6", "M12 16.5v4"],
  phone: ["M8 2.8h8a1.5 1.5 0 0 1 1.5 1.5v15.4a1.5 1.5 0 0 1-1.5 1.5H8a1.5 1.5 0 0 1-1.5-1.5V4.3A1.5 1.5 0 0 1 8 2.8z", "M11 18h2"],
  home: ["M4 11l8-7 8 7", "M6.5 9.5V20h11V9.5"],
} as const;
export type IconName = keyof typeof ICONS;

export const icon = (h: H, name: IconName): Html =>
  h.svg(
    [h.Class(`i i-${name}`), h.ViewBox("0 0 24 24"), h.AriaHidden(true)],
    ICONS[name].map((d) => h.path([h.D(d)])),
  );

/** Round rule glyph: talk, a single "1", or a figure acting. */
export const roundGlyph = (h: H, round: number): Html =>
  round === 1 ? h.span([h.Class("one")], ["1"]) : icon(h, round === 2 ? "act" : "talk");

export const rule = (h: H, g: P.NameGameView, round = g.round, cls = ""): Html => {
  const r = g.rounds[round];
  if (!r) return null;
  return h.div(
    [h.Class(`rule ${cls}`)],
    [h.span([h.Class("glyph")], [roundGlyph(h, round)]), h.div([], [h.b([], [`Round ${round + 1}: ${r.name}`]), h.small([], [r.rule])])],
  );
};

/** The hat of names, drawn like a board-game piece: thick brown outline, stripe band. */
export const hat = (h: H, count: number | null, size: string, cls = ""): Html =>
  h.div(
    [h.Class(`hat ${cls}`), h.Style({ "--hat": size }), h.AriaLabel(count === null ? "The hat" : `${count} names in the hat`)],
    [
      h.svg(
        [h.ViewBox("0 0 220 190"), h.AriaHidden(true)],
        [
          h.path([h.D("M54 26Q110 12 166 26L156 146Q110 158 64 146Z"), h.Fill("#3b2314")]),
          h.path([h.D("M62 104Q110 114 158 104L157 118Q110 128 63 118Z"), h.Fill("#e2572b")]),
          h.path([h.D("M63 118Q110 128 157 118L156 132Q110 142 64 132Z"), h.Fill("#f29a24")]),
          h.path([h.D("M64 132Q110 142 156 132L156 146Q110 156 64 146Z"), h.Fill("#f6c63c")]),
          h.path([h.D("M8 158Q110 128 212 158Q214 182 110 184Q6 182 8 158Z"), h.Fill("#3b2314")]),
          h.path([h.D("M70 34Q110 26 150 34"), h.Stroke("rgba(255,246,223,.22)"), h.StrokeWidth("5"), h.Fill("none"), h.StrokeLinecap("round")]),
        ],
      ),
      count === null ? null : h.span([h.Class("count")], [String(count)]),
    ],
  );

/** Turn timer: a board-game spinner whose teal wedge shrinks. Readable without the number. */
/** What the spinner needs from any timed game. */
export type Clock = { readonly turnMs: number; readonly deadline: number | null; readonly pausedLeft: number | null };

export const pie = (h: H, g: Clock, now: number, cls = "", inner?: Html): Html => {
  const total = Math.max(1, g.turnMs);
  const left = g.pausedLeft !== null ? g.pausedLeft : g.deadline ? Math.max(0, g.deadline - now) : g.turnMs;
  const secs = Math.ceil(left / 1000);
  const frac = Math.min(1, left / total);
  const low = g.pausedLeft === null && g.deadline !== null && secs <= 5;
  return h.div(
    [
      h.Class(`spinner ${cls} ${low ? "low" : ""} ${g.pausedLeft !== null ? "paused" : ""}`),
      h.Style({ "--frac": frac.toFixed(4) }),
      h.Role("timer"),
      h.AriaLabel(`${secs} seconds left`),
    ],
    [
      h.span([h.Class("wedge")], []),
      h.span([h.Class("ticks")], []),
      h.span([h.Class("arrow")], []),
      h.span([h.Class("hub")], [inner ?? (g.pausedLeft !== null ? icon(h, "pause") : String(secs))]),
    ],
  );
};

export const teamOf = (room: P.RoomView, i: number | null): P.Team =>
  (i === null ? undefined : room.teams[i]) ?? { name: "?", emoji: "❔", color: "#6a6f96" };

/** A team's lane on the board: one square per name caught, the pawn on the latest. */
export const pile = (h: H, room: P.RoomView, g: { readonly totals: ReadonlyArray<number> }, i: number, turn: boolean, len = 12): Html => {
  const t = teamOf(room, i);
  const n = g.totals[i] ?? 0;
  return h.div(
    [h.Class(`lane ${turn ? "turn" : ""}`), h.Style({ "--team": t.color })],
    [
      h.span([h.Class("who")], [h.span([h.Class("em")], [t.emoji]), t.name]),
      h.span(
        [h.Class("squares"), h.AriaHidden(true)],
        Array.from({ length: len }, (_, k) => h.i([h.Class(k < n ? "on" : "")], k === n - 1 || (n === 0 && k === 0) ? [h.b([h.Class(n === 0 ? "pawn start" : "pawn")], [])] : [])),
      ),
      h.span([h.Class("score")], [String(n)]),
    ],
  );
};

export const tag = (h: H, p: P.PlayerView, room: P.RoomView, attrs: ReturnType<H["OnClick"]>[] = [], el: "span" | "button" = "span"): Html =>
  h[el](
    [h.Class(`tag ${p.connected ? "" : "asleep"}`), h.Style({ "--team": teamOf(room, p.team).color }), ...attrs],
    [
      h.span([h.Class("av")], [p.avatar]),
      h.span([h.Class("nm")], [p.name]),
      p.vip ? h.span([h.Class("star"), h.AriaLabel("helper")], [icon(h, "star")]) : null,
      p.connected ? null : h.span([h.Class("zz"), h.AriaLabel("phone asleep")], [icon(h, "moon")]),
    ],
  );

export const btn = (h: H, cls: string, msg: Message, label: string, ic?: IconName, disabled = false): Html =>
  h.button([h.Class(`btn ${cls}`), h.Type("button"), h.OnClick(msg), h.Disabled(disabled)], [ic ? icon(h, ic) : null, label]);
