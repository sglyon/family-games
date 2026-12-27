// The drawing pad: a Submodel that owns the strokes being drawn on a phone. Pure Model,
// Messages, and update; the canvas is a function of the Model (foldkit/canvas).
import { Schema } from "effect";
import * as Canvas from "foldkit/canvas";
import type { Html } from "foldkit/html";
import { defineMessageUnion } from "foldkit/message";
import { modifyFields } from "foldkit/struct";
import { Submodel, type Update } from "foldkit";
import { MAX_SKETCH_CHARS, MAX_STROKES, PALETTE, SKETCH_SIZE, WIDTHS, paperOf, type Sketch } from "../../../../src/games/doodle/protocol";

// ---------- MODEL ----------

/** A stroke as drawn: palette index, width index, flat [x0, y0, x1, y1, ...] in pad units. */
export const Line = Schema.Struct({ c: Schema.Number, w: Schema.Number, pts: Schema.Array(Schema.Number) });
export type Line = typeof Line.Type;

export const Model = Schema.Struct({
  lines: Schema.Array(Line),
  live: Schema.NullOr(Line), // the stroke under the finger right now
  bg: Schema.optional(Schema.Number), // paper color (palette index); none = plain paper
  color: Schema.Number,
  width: Schema.Number,
  rev: Schema.Number, // bumped whenever the finished lines or the paper change (a draft is out of date)
});
export type Model = typeof Model.Type;

export const empty: Model = { lines: [], live: null, color: 0, width: 1, rev: 0 };

// ---------- MESSAGE ----------

export const Message = defineMessageUnion({
  PressedPen: { x: Schema.Number, y: Schema.Number },
  MovedPen: { x: Schema.Number, y: Schema.Number },
  LiftedPen: {},
  PickedColor: { color: Schema.Number },
  PickedWidth: { width: Schema.Number },
  PickedPaper: { bg: Schema.optional(Schema.Number) },
  ClickedUndo: {},
  ClickedClear: {},
});
export type Message = typeof Message.Type;

// ---------- UPDATE ----------

const MIN_STEP = 3; // pad units between kept points; thins out jittery fingers
const clamp = (v: number) => Math.max(0, Math.min(SKETCH_SIZE, Math.round(v)));

const finish = (m: Model): Model =>
  m.live ? modifyFields(m, { lines: (ls) => [...ls, m.live!].slice(-MAX_STROKES), live: () => null, rev: (r) => r + 1 }) : m;

export const update = (m: Model, msg: Message): Update.Return<Model, Message> =>
  Message.match<Update.Return<Model, Message>>(msg, {
    PressedPen: ({ x, y }) => ({
      model: modifyFields(finish(m), { live: () => ({ c: m.color, w: m.width, pts: [clamp(x), clamp(y)] }) }),
    }),
    MovedPen: ({ x, y }) => {
      const live = m.live;
      if (!live) return { model: m };
      const [px, py] = live.pts.slice(-2);
      const nx = clamp(x), ny = clamp(y);
      if (Math.hypot(nx - px, ny - py) < MIN_STEP) return { model: m };
      return { model: modifyFields(m, { live: () => ({ ...live, pts: [...live.pts, nx, ny] }) }) };
    },
    LiftedPen: () => ({ model: finish(m) }),
    PickedColor: ({ color }) => ({ model: modifyFields(finish(m), { color: () => color }) }),
    PickedWidth: ({ width }) => ({ model: modifyFields(finish(m), { width: () => width }) }),
    // only the paper: the strokes on it stay, and so does the pen
    PickedPaper: ({ bg }) => ({ model: bg === m.bg ? m : { ...finish(m), bg, rev: finish(m).rev + 1 } }),
    ClickedUndo: () => ({ model: modifyFields(finish(m), { lines: (ls) => ls.slice(0, -1), rev: (r) => r + 1 }) }),
    ClickedClear: () => ({ model: modifyFields(m, { lines: () => [], live: () => null, rev: (r) => r + 1 }) }),
  });

// ---------- to the wire ----------

const pathOf = (pts: ReadonlyArray<number>) => {
  let d = `M${pts[0]} ${pts[1]}`;
  if (pts.length === 2) d += `L${pts[0]} ${pts[1]}`; // a dot
  for (let i = 2; i < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`;
  return d;
};

/** The pad as a Sketch value, trimmed to fit the server's size limit. */
export const toSketch = (m: Model): Sketch => {
  // the stroke still under the finger counts too: keep the sketch within MAX_STROKES
  const lines = (m.live ? [...m.lines, m.live] : m.lines).slice(-MAX_STROKES);
  const strokes: Array<Sketch["strokes"][number]> = [];
  let size = 0;
  for (const l of lines) {
    const d = pathOf(l.pts.slice(0, 3000));
    if (size + d.length > MAX_SKETCH_CHARS) break;
    size += d.length;
    strokes.push({ c: l.c, w: l.w, d });
  }
  return m.bg === undefined ? { strokes } : { bg: m.bg, strokes };
};

export const isBlank = (m: Model) => m.lines.length === 0 && !m.live;

// ---------- VIEW ----------

const shapesOf = (m: Model): Canvas.Shape[] => {
  // the stroke still under the finger counts too: keep the sketch within MAX_STROKES
  const lines = (m.live ? [...m.lines, m.live] : m.lines).slice(-MAX_STROKES);
  return [
    Canvas.Rect({ x: 0, y: 0, width: SKETCH_SIZE, height: SKETCH_SIZE, fill: paperOf(m) }),
    ...lines.map((l) => {
      const ins: Canvas.PathInstruction[] = [Canvas.MoveTo({ x: l.pts[0], y: l.pts[1] })];
      if (l.pts.length === 2) ins.push(Canvas.LineTo({ x: l.pts[0] + 0.1, y: l.pts[1] }));
      for (let i = 2; i < l.pts.length; i += 2) ins.push(Canvas.LineTo({ x: l.pts[i], y: l.pts[i + 1] }));
      return Canvas.Path({ instructions: ins, stroke: PALETTE[l.c], lineWidth: WIDTHS[l.w], lineCap: "Round", lineJoin: "Round" });
    }),
  ];
};

/** The pens in the order the pad shows them; `color` is the palette index a stroke stores. */
export const PENS = [
  { color: 0, name: "Black" },
  { color: 9, name: "Brown" },
  { color: 1, name: "Red" },
  { color: 2, name: "Orange" },
  { color: 3, name: "Yellow" },
  { color: 4, name: "Green" },
  { color: 5, name: "Teal" },
  { color: 6, name: "Blue" },
  { color: 7, name: "Pink" },
  { color: 8, name: "White" },
];

/** Paper colors, plain first. Each colored one has a matching pen, which rubs out on it. */
export const PAPERS: ReadonlyArray<{ bg?: number; name: string }> = [
  { name: "Plain" },
  { bg: 3, name: "Yellow" },
  { bg: 2, name: "Orange" },
  { bg: 7, name: "Pink" },
  { bg: 4, name: "Green" },
  { bg: 5, name: "Teal" },
  { bg: 6, name: "Blue" },
  { bg: 0, name: "Black" },
];

export const view = Submodel.defineView<Model, Message>((m, h): Html =>
  h.div(
    [h.Class("doodle-pad")],
    [
      h.div(
        [h.Class("doodle-pad-sheet")],
        [
          Canvas.view(
            {
              width: SKETCH_SIZE,
              height: SKETCH_SIZE,
              shapes: shapesOf(m),
              className: "doodle-pad-canvas",
              onPointerDown: ({ x, y }) => Message.PressedPen({ x, y }),
              onPointerMove: ({ x, y }) => Message.MovedPen({ x, y }),
              onPointerUp: () => Message.LiftedPen(),
            },
            h,
          ),
        ],
      ),
      h.div(
        [h.Class("doodle-pad-tools")],
        [
          h.div(
            [h.Class("swatches"), h.Role("radiogroup"), h.AriaLabel("Pen color")],
            PENS.map(({ color, name }) =>
              h.button(
                [h.Type("button"), h.Class(color === m.color ? "on" : ""), h.Role("radio"), h.AriaChecked(color === m.color), h.AriaLabel(name), h.Style({ "--sw": PALETTE[color] }), h.OnClick(Message.PickedColor({ color }))],
                [],
              ),
            ),
          ),
          h.div(
            [h.Class("papers"), h.Role("radiogroup"), h.AriaLabel("Paper color")],
            [
              h.span([h.AriaHidden(true)], ["Paper"]),
              ...PAPERS.map(({ bg, name }) =>
                h.button(
                  [h.Type("button"), h.Class(bg === m.bg ? "on" : ""), h.Role("radio"), h.AriaChecked(bg === m.bg), h.AriaLabel(`${name} paper`), h.Style({ "--sw": paperOf({ bg }) }), h.OnClick(Message.PickedPaper({ bg }))],
                  [],
                ),
              ),
            ],
          ),
          h.div(
            [h.Class("doodle-pad-row")],
            [
              h.div(
                [h.Class("widths"), h.Role("radiogroup"), h.AriaLabel("Pen size")],
                WIDTHS.map((w, i) =>
                  h.button(
                    [h.Type("button"), h.Class(i === m.width ? "on" : ""), h.Role("radio"), h.AriaChecked(i === m.width), h.AriaLabel(["Thin", "Medium", "Fat"][i]), h.OnClick(Message.PickedWidth({ width: i }))],
                    [h.span([h.Class("dot"), h.Style({ width: `${8 + i * 9}px`, height: `${8 + i * 9}px`, background: PALETTE[m.color] })], [])],
                  ),
                ),
              ),
              h.button([h.Type("button"), h.Class("btn plain sm"), h.OnClick(Message.ClickedUndo()), h.Disabled(m.lines.length === 0)], ["Undo"]),
              h.button([h.Type("button"), h.Class("btn plain sm"), h.OnClick(Message.ClickedClear()), h.Disabled(m.lines.length === 0)], ["Clear"]),
            ],
          ),
        ],
      ),
    ],
  ),
);
