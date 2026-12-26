// Doodle Relay views: the TV (progress, then the page-by-page show) and the phone
// (pick a starter, draw on the pad, guess a sketch, react during the show).
import type { Html, HtmlBuilder } from "foldkit/html";
import { PICTURE_CARDS } from "../../../../src/deck";
import { PALETTE, SKETCH_SIZE, WIDTHS, type DoodleView, type PageView, type Reaction, type Sketch, type Words } from "../../../../src/games/doodle/protocol";
import type * as P from "../../../../src/protocol";
import { Message, confirm, roomAct, type Model } from "../../main";
import { btn, icon, plural, say, seg } from "../../ui";
import type { Cue, CueCtx, GameUi } from "../types";
import * as Pad from "./pad";
import * as Doodle from "./state";

type H = HtmlBuilder<Message>;
type Pick = Extract<DoodleView, { phase: "pick" }>;
type Play = Extract<DoodleView, { phase: "play" }>;
type Reveal = Extract<DoodleView, { phase: "reveal" }>;
type Over = Extract<DoodleView, { phase: "over" }>;

/** Lift a Doodle Message into the root program. */
export const D = (message: Doodle.Message) => Message.GotDoodleMessage({ message });
const A = (x: Parameters<typeof Doodle.act>[0]) => D(Doodle.Message.ClickedAct({ act: Doodle.act(x) }));

const CREW_COLORS = ["#e2572b", "#2f8f83", "#f29a24", "#a14a8c", "#7a9a2a", "#3a6fb0", "#c8372d"];
const REACTION_FACES: Record<Reaction, string> = { laugh: "😂", love: "😍", wow: "😮" };

const who = (s: P.State, pid: string) => s.room.players.find((p) => p.id === pid) ?? { id: pid, name: "Someone", avatar: "❔" };
const wordsText = (w: Words) => `${w.emoji ? `${w.emoji} ` : ""}${w.text}`;

// ---------- shared pieces ----------

/** A sketch as SVG. `replay` redraws it stroke by stroke (the TV's reveal). */
export const sketchSvg = (h: H, sk: Sketch | null, cls = "", replay = false): Html => {
  if (!sk || sk.strokes.length === 0)
    return h.div([h.Class(`sketch blank ${cls}`)], [h.span([h.Class("blank-face")], ["🙈"]), h.span([], ["Nothing drawn!"])]);
  const lens = sk.strokes.map((st) => st.d.length);
  const sum = lens.reduce((a, b) => a + b, 0) || 1;
  const span = Math.min(4.5, 1.2 + sk.strokes.length * 0.08); // seconds for the whole replay
  let at = 0;
  return h.svg(
    [h.Class(`sketch ${cls} ${replay ? "replay" : ""}`), h.ViewBox(`0 0 ${SKETCH_SIZE} ${SKETCH_SIZE}`), h.Role("img"), h.AriaLabel("A drawing")],
    [
      h.rect([h.Width(String(SKETCH_SIZE)), h.Height(String(SKETCH_SIZE)), h.Fill("#ffffff")]),
      ...sk.strokes.map((st, i) => {
        const dur = Math.max(0.08, (lens[i] / sum) * span);
        const style: Record<string, string> = replay ? { "animation-delay": `${at.toFixed(2)}s`, "animation-duration": `${dur.toFixed(2)}s` } : {};
        at += dur;
        return h.path([
          h.D(st.d), h.Fill("none"), h.Stroke(PALETTE[st.c]), h.StrokeWidth(String(WIDTHS[st.w])),
          h.StrokeLinecap("round"), h.StrokeLinejoin("round"), h.PathLength("1"), h.Style(style),
        ]);
      }),
    ],
  );
};

const spinner = (h: H, deadline: number | null, total: number | null, now: number, cls = ""): Html => {
  if (deadline === null || total === null) return null;
  const left = Math.max(0, deadline - now);
  const secs = Math.ceil(left / 1000);
  return h.div(
    [h.Class(`spinner ${cls} ${secs <= 5 ? "low" : ""}`), h.Style({ "--frac": Math.min(1, left / total).toFixed(4) }), h.Role("timer"), h.AriaLabel(`${secs} seconds left`)],
    [h.span([h.Class("wedge")], []), h.span([h.Class("ticks")], []), h.span([h.Class("arrow")], []), h.span([h.Class("hub")], [String(secs)])],
  );
};

/** Every crew as a row of pawns; a check on each one who has handed in. */
const crewBoard = (h: H, s: P.State, g: DoodleView): Html =>
  h.div(
    [h.Class("crews")],
    g.crews.map((c, i) =>
      h.div(
        [h.Class("panel crew"), h.Style({ "--team": CREW_COLORS[i % CREW_COLORS.length] })],
        [
          g.crews.length > 1 ? h.span([h.Class("crew-name")], [`Crew ${i + 1}`]) : null,
          h.div(
            [h.Class("progress")],
            c.members.map((mb) => {
              const p = who(s, mb.pid);
              const asleep = "connected" in p && !p.connected;
              return h.div(
                [h.Key(mb.pid), h.Class(`p ${asleep ? "asleep" : ""}`)],
                [h.span([h.Class("av")], [p.avatar, mb.done ? h.span([h.Class("done")], [icon(h, "check")]) : null]), p.name],
              );
            }),
          ),
        ],
      ),
    ),
  );

export const reactionRow = (h: H, r: PageView["reactions"]): Html => {
  const shown = (Object.keys(REACTION_FACES) as Reaction[]).filter((k) => r[k] > 0);
  if (!shown.length) return null;
  return h.div([h.Class("reacts")], shown.map((k) => h.span([h.Key(`${k}-${r[k]}`), h.Class("react bump")], [REACTION_FACES[k], h.b([], [String(r[k])])])));
};

export const guessCard = (h: H, by: { name: string; avatar: string }, p: Extract<PageView, { kind: "guess" }>, cls = ""): Html =>
  h.div(
    [h.Class(`guess-card ${cls}`)],
    [
      h.span([h.Class("by")], [`${by.avatar} ${by.name} ${p.auto ? "ran out of time:" : "guessed"}`]),
      h.div([h.Class("words")], [wordsText(p.words)]),
    ],
  );

export const starterCard = (h: H, w: Words, cls = ""): Html =>
  h.div([h.Class(`starter-card ${cls}`)], [w.emoji ? h.div([h.Class("pic")], [w.emoji]) : null, h.div([h.Class("words")], [w.text])]);

/** This game's album, once the room has saved it. */
const savedAlbum = (s: P.State) => s.albums.find((a) => a.current);
/** Opens an album over the room. */
export const albumBtn = (h: H, a: { id: string } | undefined, label = "See the drawings"): Html =>
  a ? btn(h, "plain", Message.OpenedAlbum({ id: a.id }), label, "book") : null;

// ---------- TV ----------

export const tvDoodle = (m: Model, h: H, s: P.State, g: DoodleView): [Html, Html[], string] => {
  switch (g.phase) {
    case "pick": {
      const done = g.crews.flatMap((c) => c.members).filter((x) => x.done).length;
      const all = g.crews.flatMap((c) => c.members).length;
      return [
        h.div([h.Class("fill doodle-tv")], [
          h.h1([h.Class("headline")], ["Pick something to draw!"]),
          h.p([h.Class("subline")], ["Choose a card on your phone, or write your own."]),
          crewBoard(h, s, g),
          h.p([h.Class("subline")], [`${done} of ${all} ready`]),
        ]),
        [btn(h, "go", A({ a: "pickForEveryone" }), "Pick for the rest", "dice")],
        "Then everyone draws their own card first.",
      ];
    }
    case "play": {
      const left = g.crews.flatMap((c) => c.members).filter((x) => !x.done).length;
      const drawing = g.stepKind === "sketch";
      return [
        h.div([h.Class("fill doodle-tv")], [
          h.div([h.Class("step-head")], [
            spinner(h, g.deadline, g.stepMs, m.now, "big"),
            h.div([], [
              h.h1([h.Class("headline")], [drawing ? "Draw it!" : "What is it?"]),
              h.p([h.Class("subline")], [`Page ${g.step + 1} of ${g.steps} · ${drawing ? "draw the words on your phone" : "guess the drawing on your phone"}`]),
              h.div([h.Class("book-track"), h.AriaHidden(true)], Array.from({ length: g.steps }, (_, k) =>
                h.i([h.Class(k < g.step ? "on" : k === g.step ? "now" : "")], [k % 2 === 0 ? "✏️" : "💬"]))),
            ]),
          ]),
          crewBoard(h, s, g),
          h.p([h.Class("subline")], [left ? `Waiting for ${plural(left, "player")}…` : "Passing the sketchbooks…"]),
        ]),
        [btn(h, "plain", A({ a: "hurry" }), "Hurry up (20 s)", "skip")],
        g.opts.passing === "mixed" && g.crews.some((c) => c.members.length > 3)
          ? "Mixed passing: the player who hands you a sketchbook keeps changing."
          : "Each sketchbook moves one seat along after every page.",
      ];
    }
    case "reveal":
      return [tvReveal(h, s, g), [btn(h, "plain", A({ a: "skipBook" }), "Skip this book", "skip"), btn(h, "go", A({ a: "nextPage" }), revealNextLabel(g), "play")], ""];
    case "over":
      return [tvOver(h, s, g), [btn(h, "go", A({ a: "playAgain" }), "Play again", "undo")], savedAlbum(s) ? "Drawings saved. Find them under Old drawings on your phone." : "Same players, new crews, new cards."];
  }
};

const revealNextLabel = (g: Reveal) => {
  const last = g.book.shown >= g.book.total - 1;
  if (!last) return g.book.shown < 0 ? "Show the first page" : "Next page";
  return g.bookIndex + 1 >= g.bookCount ? "See the favorites" : "Next sketchbook";
};

const tvReveal = (h: H, s: P.State, g: Reveal): Html => {
  const b = g.book;
  const owner = who(s, b.owner);
  const current = b.shown >= 0 ? b.pages[b.shown - b.from] : null;
  const earlier = b.pages.slice(0, Math.max(0, b.shown - b.from));
  const last = b.shown === b.total - 1;
  const ending = last && current?.kind === "guess" ? current.words : null;
  return h.div(
    [h.Class("show")],
    [
      h.div([h.Class("show-head")], [
        h.span([h.Class("book-tag")], [h.span([h.Class("av")], [owner.avatar]), `${owner.name}'s sketchbook`]),
        h.span([h.Class("book-count")], [`${g.bookIndex + 1} of ${g.bookCount}`]),
      ]),
      h.div([h.Class("show-stage")], [
        current === null
          ? h.div([h.Key(`${b.id}-start`), h.Class("show-page dropped")], [h.p([h.Class("subline")], ["It started as…"]), starterCard(h, b.starter, "big")])
          : current.kind === "sketch"
            ? h.div([h.Key(`${b.id}-${b.shown}`), h.Class("show-page pulled")], [
                h.p([h.Class("subline")], [`${who(s, current.by).avatar} ${who(s, current.by).name} drew…`]),
                sketchSvg(h, current.sketch, "big", true),
                reactionRow(h, current.reactions),
              ])
            : h.div([h.Key(`${b.id}-${b.shown}`), h.Class("show-page dropped")], [
                guessCard(h, who(s, current.by), current, "big"),
                reactionRow(h, current.reactions),
                ending ? h.div([h.Class("ending in2")], [starterCard(h, b.starter, "sm"), h.span([h.Class("arrow-to")], ["→"]), starterCard(h, ending, "sm")]) : null,
              ]),
      ]),
      h.div([h.Class("strip"), h.AriaHidden(true)], [
        starterCard(h, b.starter, "thumb"),
        ...earlier.map((p, k) => h.div([h.Key(`t${k}`), h.Class("thumb-page")], [p.kind === "sketch" ? sketchSvg(h, p.sketch, "thumb") : h.div([h.Class("thumb-words")], [wordsText(p.words)])])),
        ...Array.from({ length: b.total - Math.max(0, b.shown + 1) }, (_, k) => h.div([h.Key(`q${k}`), h.Class("thumb-page hidden")], ["?"])),
      ]),
    ],
  );
};

const RIBBONS = ["🥇", "🥈", "🥉"];

const tvOver = (h: H, s: P.State, g: Over): Html =>
  h.div([h.Class("fill doodle-tv")], [
    h.h1([h.Class("headline")], [g.favorites.length ? "Crowd favorites" : "That's every sketchbook!"]),
    g.favorites.length
      ? h.div(
          [h.Class("favorites")],
          g.favorites.map((f, i) =>
            h.div([h.Class(`panel fav in`), h.Style({ "animation-delay": `${i * 120}ms` })], [
              h.span([h.Class("ribbon")], [RIBBONS[i] ?? "⭐"]),
              f.page.kind === "sketch" ? sketchSvg(h, f.page.sketch, "fav-sketch") : guessCard(h, who(s, f.page.by), f.page),
              h.p([h.Class("fav-by")], [f.page.kind === "sketch" ? `by ${who(s, f.page.by).name}` : "", ` · started as ${wordsText(f.starter)}`]),
              reactionRow(h, f.page.reactions),
            ]),
          ),
        )
      : null,
    h.div(
      [h.Class("endings")],
      g.books.map((b) =>
        h.div([h.Class("ending-row")], [
          h.span([h.Class("av")], [who(s, b.owner).avatar]),
          h.span([], [wordsText(b.starter)]),
          h.span([h.Class("arrow-to")], ["→"]),
          h.b([], [b.ending ? wordsText(b.ending) : "a drawing"]),
        ]),
      ),
    ),
  ]);

// ---------- PHONE ----------

export const phoneDoodle = (m: Model, h: H, s: P.State, g: DoodleView): [Html[], Html[]] => {
  const d = m.doodle;
  if (!g.playing && g.phase !== "reveal" && g.phase !== "over")
    return [[h.div([h.Class("big-pic in")], ["⏳"]), say(h, "You're in the next one!", "This game started before you joined. Watch the big screen.")], []];
  switch (g.phase) {
    case "pick":
      return phonePick(h, d, g);
    case "play":
      return phonePlay(m, h, s, g);
    case "reveal":
      return phoneReveal(h, s, g);
    case "over":
      return [[h.div([h.Class("big-pic sm in")], ["🎨"]), say(h, "What a show!", "Look at the big screen for the favorites.", "h1"), albumBtn(h, savedAlbum(s))], []];
  }
};


const phonePick = (h: H, d: Doodle.Model, g: Pick): [Html[], Html[]] => {
  if (g.picked) return [[say(h, "Got it!", "You'll draw this first:"), starterCard(h, g.picked, "in"), h.p([h.Class("count-note")], ["Waiting for everyone else…"])], []];
  return [
    [
      say(h, "Pick one to draw", "The next person has to guess it!"),
      h.div(
        [h.Class("choices")],
        g.choices.map((w, i) => h.button([h.Type("button"), h.Class("choice in"), h.Style({ "animation-delay": `${i * 70}ms` }), h.OnClick(A({ a: "pickStarter", index: i }))], [w.emoji ? h.span([h.Class("pic")], [w.emoji]) : null, h.span([], [w.text])])),
      ),
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(D(Doodle.Message.SubmittedStarter()))], [
        h.input([
          h.Class("field"), h.Value(d.starter), h.OnInput((value) => D(Doodle.Message.ChangedStarter({ value }))),
          h.Placeholder("Or write your own"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Write your own thing to draw"),
        ]),
        d.starter.trim() ? h.button([h.Class("btn go block"), h.Type("submit")], [icon(h, "check"), "Use mine"]) : null,
      ]),
    ],
  ];
};

const phonePlay = (m: Model, h: H, s: P.State, g: Play): [Html[], Html[]] => {
  const d = m.doodle;
  const t = g.task;
  const clock = spinner(h, g.deadline, g.stepMs, m.now, "mini");
  if (!t) {
    const left = g.crews.flatMap((c) => c.members).filter((x) => !x.done).length;
    return [[h.div([h.Class("big-pic in")], ["👍"]), say(h, "Handed in!", left ? `Waiting for ${plural(left, "player")}…` : "Passing the sketchbooks…"), clock ? h.div([h.Class("center-row")], [clock]) : null], []];
  }
  if (t.kind === "sketch")
    return [
      [
        h.div([h.Class("task-bar")], [h.div([h.Class("task-words")], [h.small([], ["Draw:"]), h.b([], [wordsText(t.words)])]), clock]),
        h.submodel({ slotId: "doodle-pad", view: Pad.view, model: d.pad, toParentMessage: (message: Pad.Message) => D(Doodle.Message.GotPadMessage({ message })) }),
      ],
      [btn(h, "go xl block", D(Doodle.Message.ClickedSubmitSketch({ book: t.book, page: t.page })), "Done!", "check", Pad.isBlank(d.pad))],
    ];
  const typed = d.guess.trim().length > 0 || d.guessPic !== null;
  return [
    [
      h.div([h.Class("task-bar")], [h.div([h.Class("task-words")], [h.b([], ["What is it?"])]), clock]),
      h.div([h.Class(`guess-area ${d.picker ? "picking" : ""}`)], [
      sketchSvg(h, t.sketch, "to-guess"),
      d.picker
        ? h.div(
            [h.Class("pics"), h.Role("listbox"), h.AriaLabel("Pick a picture")],
            PICTURE_CARDS.map((c) => h.button([h.Type("button"), h.AriaLabel(c.word), h.OnClick(D(Doodle.Message.PickedPicture({ words: { text: c.word, emoji: c.emoji } })))], [c.emoji])),
          )
        : null,
      ]),
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(D(Doodle.Message.SubmittedGuess({ book: t.book, page: t.page })))], [
        d.guessPic
          ? h.button([h.Type("button"), h.Class("slip picked"), h.OnClick(D(Doodle.Message.ToggledPicker()))], [wordsText(d.guessPic)])
          : h.input([
              h.Class("field"), h.Value(d.guess), h.OnInput((value) => D(Doodle.Message.ChangedGuess({ value }))),
              h.Placeholder("Type your guess"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("send"), h.AriaLabel("Your guess"),
            ]),
        h.div([h.Class("row2")], [
          btn(h, "plain", D(Doodle.Message.ToggledPicker()), d.picker ? "Hide" : "Pictures", "dice"),
          h.button([h.Class("btn go"), h.Type("submit"), h.Disabled(!typed)], [icon(h, "check"), "Send"]),
        ]),
      ]),
    ],
  ];
};

const phoneReveal = (h: H, s: P.State, g: Reveal): [Html[], Html[]] => {
  const b = g.book;
  const current = b.shown >= 0 ? b.pages[b.shown - b.from] : null;
  const owner = who(s, b.owner);
  const yours = g.myPage === b.shown || (g.myPage === -1 && b.shown === -1);
  const top: Html[] = [
    h.p([h.Class("count-note")], [`${owner.name}'s sketchbook`]),
    current === null
      ? starterCard(h, b.starter, "in")
      : current.kind === "sketch"
        ? sketchSvg(h, current.sketch, "to-guess")
        : guessCard(h, who(s, current.by), current),
    yours ? h.div([h.Class("center-row")], [h.span([h.Class("pill"), h.Style({ "--team": "var(--orange)" })], ["That's yours!"])]) : null,
  ];
  if (!current) return [top, []];
  return [
    top,
    [
      h.div(
        [h.Class("react-pad")],
        (Object.keys(REACTION_FACES) as Reaction[]).map((r) =>
          h.button([h.Type("button"), h.Class("react-btn"), h.AriaLabel(r), h.Disabled(g.reactionsLeft <= 0), h.OnClick(A({ a: "react", reaction: r }))], [REACTION_FACES[r]]),
        ),
      ),
      h.p([h.Class("count-note")], [g.reactionsLeft > 0 ? `${plural(g.reactionsLeft, "tap")} left for this page` : "Out of taps for this page"]),
    ],
  ];
};

/** Buttons for a helper's phone (the ⭐ player who can run the game). */
export const helperDoodle = (m: Model, h: H, g: DoodleView): Html[] => {
  switch (g.phase) {
    case "pick": return [btn(h, "go sm", A({ a: "pickForEveryone" }), "Pick for the rest", "dice")];
    case "play": return [btn(h, "plain sm", A({ a: "hurry" }), "Hurry up", "skip")];
    case "reveal": return [btn(h, "plain sm", A({ a: "skipBook" }), "Skip book", "skip"), btn(h, "go sm", A({ a: "nextPage" }), "Next", "play")];
    case "over":
      return [
        btn(h, "go sm", A({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const PACE_NAMES: Record<string, string> = { quick: "Quick", normal: "Normal", relaxed: "Slow", off: "No timer" };

/** Sounds on the TV and buzzes on phones, as data (main.ts plays them). */
const doodleCues = (prev: DoodleView | null, g: DoodleView, { onTv }: CueCtx): Cue[] => {
  if (!prev) return [];
  const newStep = g.phase === "play" && (prev.phase !== "play" || prev.step !== g.step);
  if (!onTv) return newStep && g.task ? [{ kind: "phone", cue: "nudge" }] : [];
  if (newStep) return [{ kind: "beep", freq: 660, dur: 0.12, wave: "triangle", vol: 0.2 }];
  if (g.phase === "reveal" && prev.phase === "reveal" && (g.book.shown !== prev.book.shown || g.bookIndex !== prev.bookIndex))
    return [{ kind: "beep", freq: 520, dur: 0.08, wave: "sine", vol: 0.2 }, { kind: "beep", freq: 780, dur: 0.12, wave: "sine", vol: 0.2 }];
  return [];
};

export const DoodleUi: GameUi<DoodleView> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["✏️"]),
  lobbyOpts: (h, o, set) => [
    seg(h, "Timer", ["quick", "normal", "relaxed", "off"], o.pace, set("pace"), (v) => PACE_NAMES[String(v)]),
    seg(h, "Pages per book", [4, 6, 8], o.crewSize, set("crewSize")),
    seg(h, "Cards", ["simple", "silly"], o.starters, set("starters"), (v) => (v === "silly" ? "Silly" : "Simple")),
    seg(h, "Passing", ["circle", "mixed"], o.passing, set("passing"), (v) => (v === "mixed" ? "Mixed up" : "Same order")),
  ],
  tv: tvDoodle,
  phone: (m, h, s, _me, g) => phoneDoodle(m, h, s, g),
  helper: (m, h, _s, g) => helperDoodle(m, h, g),
  cues: doodleCues,
};
