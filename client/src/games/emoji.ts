// Emoji Riddles screens. TV: the big riddle card (the emoji, then hints as they come out: a kind
// tag and letter tiles), who's got it so far, then the reveal with who got it first and the best
// wrong tries. Phone: type a guess (or ask for four choices), see "So close!" as you go; in write
// mode, make your own riddle.
import type { Attribute, Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { EmojiRow, EmojiView } from "../../../src/games/emoji/protocol";
import { G, Message, confirm, roomAct, type Model } from "../main";
import { andList, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = EmojiView;
type Kind = "movie" | "song" | "animal" | "food" | "place" | "phrase" | "thing";

const KEY = "er";
const MAX_GUESS = 60;
const KINDS: ReadonlyArray<readonly [Kind, string, string]> = [
  ["movie", "🎬", "Movie"],
  ["song", "🎵", "Song"],
  ["animal", "🐾", "Animal"],
  ["food", "🍽️", "Food"],
  ["place", "📍", "Place"],
  ["phrase", "💬", "Saying"],
  ["thing", "📦", "Thing"],
];
// mirrors the server's TYPED_POINTS / ORDER_BONUS / CHOICE_POINTS
const TYPED = [10, 8, 6, 4];
const CHOICE_POINTS = 3;

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const timed = (g: V) => g.deadline !== null || g.pausedLeft !== null;
const names = (s: P.State, ids: ReadonlyArray<string>) => andList(ids.map((id) => nameOf(s.room, id)));
const of = (g: V) => (g.total ? `Riddle ${g.round} of ${g.total}` : "");

/** The answer's letters as board-game tiles: blanks, shown letters, and punctuation. */
const tiles = (h: H, mask: string, cls = ""): Html =>
  h.div(
    [h.Class(`er-tiles ${cls}`), h.AriaLabel(`Letters: ${mask.replace(/_/g, " blank ")}`)],
    mask.split(/\s+/).filter(Boolean).map((word) =>
      h.span(
        [h.Class("w")],
        Array.from(word).map((c, i) =>
          h.span([h.Class(c === "_" ? "t" : /[\p{L}\p{N}]/u.test(c) ? "t on" : "p"), h.Style({ "--i": String(i) })], [c === "_" ? "" : c]),
        ),
      ),
    ),
  );

/** Lit and unlit hint bulbs. */
const pegs = (h: H, g: V): Html | null =>
  g.maxHints
    ? h.div([h.Class("er-pegs"), h.AriaLabel(`${g.hints} of ${g.maxHints} hints`)], Array.from({ length: g.maxHints }, (_, i) => h.span([h.Class(i < g.hints ? "on" : "")], ["💡"])))
    : null;

const card = (h: H, g: V, cls = ""): Html => {
  const r = g.riddle!;
  return h.div([h.Class(`panel er-card ${cls}`)], [
    h.div([h.Class("er-emoji"), h.Role("img"), h.AriaLabel("The riddle")], [r.emoji]),
    r.label || r.mask || g.result
      ? h.div([h.Class("er-hints")], [
          r.label ? h.span([h.Class("er-label in")], [r.label]) : null,
          g.result ? null : r.mask ? tiles(h, r.mask) : null,
        ])
      : null,
    g.result ? h.div([h.Class("er-answer in")], [g.result.answer]) : null,
  ]);
};

// ---------- TV ----------

const placeTag = (r: EmojiRow): string => (r.via === "choice" ? "picked it" : r.place === 1 ? "⚡ first!" : ordinal(r.place ?? 0));

const rowsList = (h: H, s: P.State, rows: ReadonlyArray<EmojiRow>, limit: number): Html =>
  h.div(
    [h.Class("panel er-rows")],
    [
      h.h3([], [rows.length ? `Got it (${rows.length})` : "Nobody got it!"]),
      ...rows.slice(0, limit).map((r, i) =>
        h.div([h.Class(`row ${r.place === 1 ? "first" : ""}`), h.Style({ "--i": String(i) })], [
          h.span([h.Class("av")], [playerOf(s.room, r.pid)?.avatar ?? "?"]),
          h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
          h.span([h.Class("tag")], [placeTag(r)]),
          h.span([h.Class("pts")], [`+${r.points}`]),
        ]),
      ),
      rows.length > limit ? h.p([h.Class("more")], [`and ${rows.length - limit} more`]) : null,
    ],
  );

const missList = (h: H, s: P.State, misses: ReadonlyArray<{ pid: string; text: string }>): Html | null =>
  misses.length
    ? h.div(
        [h.Class("er-misses")],
        [h.h3([], ["Good tries"]), ...misses.slice(0, 6).map((m, i) =>
          h.div([h.Class("bubble"), h.Style({ "--i": String(i) })], [h.span([h.Class("txt")], [`“${m.text}”`]), h.small([], [`${playerOf(s.room, m.pid)?.avatar ?? ""} ${nameOf(s.room, m.pid)}`])]),
        )],
      )
    : null;

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html =>
  h.div(
    [h.Class("panel er-scores")],
    g.standings.filter((r) => playerOf(s.room, r.pid)).slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("av")], [playerOf(s.room, r.pid)?.avatar ?? "?"]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );

const hintBtn = (h: H, g: V, cls: string): Html | null =>
  g.hints < g.maxHints ? btn(h, cls, G({ a: "erHint" }), g.hints ? "Another hint" : "Give a hint", "plus") : null;

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "write":
      return [
        h.div([h.Class("er-write-tv")], [
          h.div([h.Class("er-write-top")], [
            h.div([h.Class("panel er-card er-example in")], [
              h.div([h.Class("er-emoji")], ["🦁👑"]),
              h.div([h.Class("er-answer")], ["The Lion King"]),
            ]),
            h.div([h.Class("er-write-say")], [
              h.h1([], ["Make an emoji riddle!"]),
              h.p([], ["On your phone: pick something, spell it in emoji, and type the answer. Everyone else guesses it."]),
            ]),
            timed(g) ? pie(h, clock(g), m.now, "big") : null,
          ]),
          whosIn(h, s.room, g.seated, g.done, "var(--mustard)"),
          h.p([h.Class("subline")], [`${g.done.length} of ${g.seated.length} riddles in`]),
        ]),
        [btn(h, "go", G({ a: "erStartGuessing" }), "Start guessing", "play")],
        "",
      ];
    case "guess": {
      const by = g.riddle?.by;
      return [
        h.div([h.Class("er-ask")], [
          h.div([h.Class("er-ask-top")], [
            card(h, g, "in"),
            h.div([h.Class("er-side")], [
              timed(g) ? pie(h, clock(g), m.now, "big") : null,
              pegs(h, g),
              by ? h.p([h.Class("er-by")], [`${playerOf(s.room, by)?.avatar ?? ""} by ${nameOf(s.room, by)}`]) : null,
            ]),
          ]),
          whosIn(h, s.room, g.seated, g.solved, "var(--teal)"),
          h.p([h.Class("subline")], [g.solved.length ? `${g.solved.length} of ${g.seated.length} got it` : "Type what you think it is on your phone!"]),
        ]),
        [hintBtn(h, g, "plain"), btn(h, "go", G({ a: "reveal" }), "Show the answer", "eye")].filter((x): x is Html => x !== null),
        of(g),
      ];
    }
    case "reveal": {
      const r = g.result!;
      const w = r.writer;
      return [
        h.div([h.Class("er-reveal")], [
          card(h, g, "small"),
          h.div([h.Class("er-reveal-foot")], [
            rowsList(h, s, r.rows, 10),
            h.div([h.Class("er-reveal-side")], [
              w ? h.div([h.Class("panel er-writer in2")], [h.span([h.Class("pic")], [playerOf(s.room, w.pid)?.avatar ?? "✏️"]), h.div([], [h.b([], [`Riddle by ${nameOf(s.room, w.pid)}`]), h.small([], [w.points ? `+${plural(w.points, "point")}` : "Nobody got it. Too tricky!"])])]) : null,
              missList(h, s, r.misses),
            ]),
          ]),
        ]),
        [btn(h, "go", G({ a: "next" }), g.round >= g.total ? "See who won" : "Next riddle", "play")],
        of(g),
      ];
    }
    case "gameOver": {
      const ws = g.winners;
      return [
        h.div([h.Class("er-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--mustard)" })], [
            h.div([h.Class("big")], ws.length ? ws.slice(0, 4).map((id) => playerOf(s.room, id)?.avatar ?? "?") : ["🤔"]),
            h.h1([], [ws.length === 0 ? "Those were tricky!" : ws.length > 1 ? `${names(s, ws)} tie!` : `${nameOf(s.room, ws[0])} wins!`]),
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

const field = (m: Model, h: H, key: string, max: number, cls: string, attrs: Attribute<Message>[]): Html =>
  h.input([h.Class(`field ${cls}`), h.Value(m.inputs[key] ?? ""), h.OnInput((value) => Message.ChangedText({ key, value, max })), h.Maxlength(max), h.Autocomplete("off"), ...attrs]);

const writePhone = (m: Model, h: H, g: V): [Html[], Html[]] => {
  if (!g.me.seated) return [[h.div([h.Class("big-pic in")], ["👀"]), say(h, "You can write one next game", "Get ready to guess!")], []];
  const w = g.me.wrote;
  if (w && m.inputs.erEdit !== "1")
    return [
      [
        say(h, "Riddle sent!", "Shh, don't tell anyone the answer."),
        h.div([h.Class("panel er-card er-mine")], [h.div([h.Class("er-emoji")], [w.emoji]), h.div([h.Class("er-answer")], [w.answer])]),
        h.p([h.Class("count-note")], [g.seated.length - g.done.length > 0 ? `Waiting for ${plural(g.seated.length - g.done.length, "more riddle")}…` : "Here we go!"]),
      ],
      [h.button([h.Class("btn plain block"), h.Type("button"), h.OnClick(Message.ChangedText({ key: "erEdit", value: "1", max: 2 }))], [icon(h, "undo"), "Change it"])],
    ];
  const emoji = (m.inputs.erEmoji ?? "").trim();
  const answer = (m.inputs.erAnswer ?? "").trim();
  const kind = (m.inputs.erKind ?? w?.kind ?? "") as Kind | "";
  const act = { t: "act" as const, scope: "game" as const, a: "erWrite" as const, emoji, answer, kind };
  return [
    [
      timed(g) ? h.div([h.Class("turn-bar")], [pie(h, clock(g), m.now), say(h, "Make an emoji riddle!")]) : say(h, "Make an emoji riddle!"),
      h.label([h.Class("er-lbl"), h.For("er-emoji")], ["1. Spell it in emoji"]),
      field(m, h, "erEmoji", 48, "er-emoji-field", [h.Id("er-emoji"), h.Placeholder(w?.emoji ?? "🦁👑"), h.AriaLabel("Your emoji riddle")]),
      h.label([h.Class("er-lbl"), h.For("er-ans")], ["2. What's the answer?"]),
      field(m, h, "erAnswer", 40, "", [h.Id("er-ans"), h.Placeholder(w?.answer ?? "The Lion King"), h.AriaLabel("The answer"), h.EnterKeyHint("done")]),
      h.p([h.Class("er-lbl")], ["3. What kind of thing is it?"]),
      h.div(
        [h.Class("er-kinds"), h.Role("radiogroup"), h.AriaLabel("Kind of answer")],
        KINDS.map(([k, e, label]) =>
          h.button([h.Type("button"), h.Class(kind === k ? "on" : ""), h.Role("radio"), h.AriaChecked(kind === k), h.OnClick(Message.ChangedText({ key: "erKind", value: k, max: 10 }))], [h.span([], [e]), label]),
        ),
      ),
      g.me.ideas.length ? h.p([h.Class("count-note")], [`Stuck? Try one of these: ${g.me.ideas.join(" · ")}`]) : null,
    ],
    [
      btn(h, "go block", Message.SubmittedText({ key: "erAnswer", act }), w ? "Send the new one" : "Send my riddle", "check", !emoji || !answer || !kind),
      w ? h.button([h.Class("btn plain sm block"), h.Type("button"), h.OnClick(Message.ChangedText({ key: "erEdit", value: "", max: 2 }))], ["Keep my first one"]) : null,
    ],
  ];
};

const guessPhone = (m: Model, h: H, g: V): [Html[], Html[]] => {
  if (g.me.mine) return [[card(h, g, "er-mobile"), h.div([h.Class("big-pic in")], ["🤫"]), say(h, "This one's yours!", "No telling. You score a point for everyone who gets it.", "h1")], []];
  if (!g.me.seated) return [[card(h, g, "er-mobile"), say(h, "You're in next riddle!", "Watch the big screen.")], []];
  const o = g.me.outcome;
  if (o)
    return [
      [
        card(h, g, "er-mobile"),
        o.right
          ? h.div([h.Class("er-got in")], [say(h, "You got it! 🎉", `+${plural(o.points, "point")}${o.place === 1 ? ", and you were first!" : o.place ? `, ${ordinal(o.place)} to get it` : ""}`, "h1")])
          : say(h, "Not that one!", "Watch the big screen for the answer.", "h1"),
        h.p([h.Class("count-note")], [`${g.solved.length} of ${g.seated.length} got it so far`]),
      ],
      [],
    ];
  if (g.me.choices)
    return [
      [
        card(h, g, "er-mobile"),
        say(h, "Which one is it?", `One pick, worth ${CHOICE_POINTS} points.`),
        h.div([h.Class("er-choices")], g.me.choices.map((c, i) => h.button([h.Type("button"), h.Class(`c${i}`), h.OnClick(G({ a: "erPick", i }))], [c]))),
      ],
      [],
    ];
  const text = m.inputs[KEY] ?? "";
  const last = g.me.tries.at(-1);
  const worth = TYPED[Math.min(g.hints, TYPED.length - 1)];
  return [
    [
      h.div([h.Class("turn-bar er-bar")], [timed(g) ? pie(h, clock(g), m.now) : null, card(h, g, "er-mobile")]),
      last
        ? h.div([h.Class(`er-verdict ${last.verdict}`), h.Role("status")], [
            h.b([], [last.verdict === "close" ? "🔥 So close!" : "Not it. Try again!"]),
            h.small([], [`You said “${last.text}”`]),
          ])
        : h.p([h.Class("count-note")], [`What do these emoji spell? Worth ${worth} now.`]),
      g.me.tries.length > 1
        ? h.div([h.Class("er-tries")], g.me.tries.slice(-6, -1).reverse().map((t) => h.span([h.Class(t.verdict)], [t.text])))
        : null,
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: KEY, act: { t: "act", scope: "game", a: "erGuess", text: text.trim() } }))], [
        h.input([
          h.Id("er-guess"), h.Class("field"), h.Value(text), h.OnInput((value) => Message.ChangedText({ key: KEY, value, max: MAX_GUESS })),
          h.Placeholder("I think it's…"), h.Maxlength(MAX_GUESS), h.Autocomplete("off"), h.EnterKeyHint("send"), h.AriaLabel("Your guess"),
        ]),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!text.trim())], [icon(h, "check"), "Guess"]),
      ]),
      h.button([h.Class("btn plain sm block"), h.Type("button"), h.OnClick(G({ a: "erChoices" }))], [`Pick from 4 instead (${CHOICE_POINTS} points)`]),
    ],
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "write":
      return writePhone(m, h, g);
    case "guess":
      return guessPhone(m, h, g);
    case "reveal": {
      const r = g.result!;
      const mine = r.rows.find((x) => x.pid === me.id);
      const w = r.writer?.pid === me.id ? r.writer : null;
      return [
        [
          card(h, g, "er-mobile"),
          w
            ? say(h, w.points ? `${plural(w.points, "player")} got yours!` : "Nobody got yours!", w.points ? `+${plural(w.points, "point")}` : "Too tricky this time.", "h1")
            : mine
              ? say(h, mine.place === 1 ? "⚡ First!" : "You got it!", `+${plural(mine.points, "point")}`, "h1")
              : say(h, "So that's what it was!", `It was ${r.answer}.`, "h1"),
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
    case "write":
      return [btn(h, "go sm", G({ a: "erStartGuessing" }), "Start guessing", "play")];
    case "guess":
      return [hintBtn(h, g, "plain sm"), btn(h, "go sm", G({ a: "reveal" }), "Show answer", "eye")].filter((x): x is Html => x !== null);
    case "reveal":
      return [btn(h, "go sm", G({ a: "next" }), g.round >= g.total ? "See who won" : "Next riddle", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Riddles", ["kids", "mix", "grown"], o.deck, set("deck"), (v) => (v === "kids" ? "Kids" : v === "mix" ? "Mix" : "Grown-ups")),
  seg(h, "How many", [5, 8, 12], o.riddles, set("riddles")),
  seg(h, "Seconds", [45, 60, 90, 0], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Hints", ["auto", "tap", "off"], o.hints, set("hints"), (v) => (v === "auto" ? "On the clock" : v === "tap" ? "When tapped" : "None")),
  seg(h, "Write your own first", [true, false], o.own, set("own"), yesNo),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** What the TV says when a hint comes out. */
export const hintLine = (g: V): string | null => {
  const r = g.riddle;
  if (!r) return null;
  if (g.hints === 1 && r.label) return `Here's a hint: it's ${r.label.toLowerCase()}.`;
  if (g.hints === 2 && r.mask) {
    const n = r.mask.split(/\s+/).filter(Boolean).length;
    return n === 1 ? "Another hint: it's one word. Count the letters!" : `Another hint: it's ${n} words.`;
  }
  if (g.hints === 3) return "Last hint: here are the first letters.";
  return null;
};

export const EMOJI_LINES = { write: "Make an emoji riddle on your phone!", first: "What do these emoji spell? Type it on your phone!" } as const;
export const riddleLine = (round: number) => (round === 1 ? EMOJI_LINES.first : `Riddle ${round}. What do these emoji spell?`);
export const itsLine = (answer: string) => `It's ${answer}!`;

const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const fresh = g.phase === "guess" && (!prev || prev.round !== g.round || prev.phase !== "guess");
  const revealed = g.phase === "reveal" && prev?.phase === "guess";
  if (onTv) {
    if (!g.rules.readAloud) return [];
    if (g.phase === "write" && (!prev || prev.phase !== "write")) return [{ kind: "say", text: EMOJI_LINES.write }];
    if (fresh) return [{ kind: "say", text: riddleLine(g.round) }];
    if (g.phase === "guess" && prev && prev.round === g.round && g.hints > prev.hints) {
      const line = hintLine(g);
      return line ? [{ kind: "say", text: line }] : [];
    }
    if (revealed && g.result) return [{ kind: "say", text: itsLine(g.result.answer) }];
    return [];
  }
  if (!me || !prev) return [];
  if (fresh) return [{ kind: "phone", cue: "nudge" }];
  if (g.phase === "guess" && !prev.me.outcome && g.me.outcome) return [{ kind: "phone", cue: g.me.outcome.right ? "yay" : "oops" }];
  if (g.phase === "guess" && g.me.tries.length > prev.me.tries.length) return [{ kind: "buzz", pattern: g.me.tries.at(-1)?.verdict === "close" ? [60, 40, 60] : [30] }];
  return [];
};

export const EmojiUi: GameUi<V> = {
  teamless: true,
  lobbyNote: (o) => (o.hints === "auto" && o.seconds === 0 ? "No clock, so tap for each hint" : null),
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🧩"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
