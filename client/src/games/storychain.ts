// Story Chain screens. While writing, the TV shows each story as a board track (squares fill as
// lines go in, the pawn is whoever holds it) with no words at all; the phone holding a story shows
// only the line before. Then the TV reads every story aloud, line by line, and phones vote for the
// funniest. Every view here is already filtered by the server for this screen.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { StoryChainView, StoryLine, StoryText, StoryTrack } from "../../../src/games/storychain/protocol";
import { G as F, Message, confirm, roomAct, type Model } from "../main";
import { andList, avatarOf, btn, icon, nameOf, pie, playerOf, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = StoryChainView;
const KEY = "sc";
const MAX = 120;
const COLORS = ["var(--orange)", "var(--amber)", "var(--mustard)", "var(--teal)"];
const colorOf = (id: number) => COLORS[id % COLORS.length];

const names = (s: P.State, ids: readonly string[]) => andList(ids.map((id) => nameOf(s.room, id)));
const timed = (g: V) => g.turnMs > 0;
const title = (id: number) => `Story ${id + 1}`;
const stories = (n: number) => `${n} ${n === 1 ? "story" : "stories"}`;
const prompts = { start: "Start the story!", middle: "What happens next?", end: "Finish the story!" } as const;

const av = (h: H, s: P.State, id: string, cls = ""): Html => {
  const p = playerOf(s.room, id);
  return h.span([h.Class(`sc-av ${cls} ${p && !p.connected ? "asleep" : ""}`), h.Title(p?.name ?? "")], [p?.avatar ?? "?"]);
};

/** Lines of the story on show that have been reached by the reading. */
const shownLines = (g: V, now: number): number => (g.show ? g.show.times.filter((t) => now >= t - 150).length : 0);

// ---------- TV ----------

/** One story while writing: a lane of squares, the pawn on the next line, its writers in pass order. */
const track = (h: H, s: P.State, g: V, t: StoryTrack, now: number, controller: boolean): Html => {
  const done = t.turn === null;
  return h.div([h.Class(`panel sc-track ${done ? "done" : ""}`), h.Style({ "--story": colorOf(t.id) })], [
    h.div([h.Class("sc-track-head")], [
      h.span([h.Class("sc-tag")], [title(t.id)]),
      done ? h.span([h.Class("sc-fin")], [icon(h, "check"), "Done!"]) : t.deadline !== null || t.pausedLeft !== null ? pie(h, { turnMs: g.turnMs, deadline: t.deadline, pausedLeft: t.pausedLeft }, now, "sm") : null,
    ]),
    h.div(
      [h.Class("sc-squares"), h.AriaLabel(`${t.written} of ${t.length} lines`)],
      Array.from({ length: t.length }, (_, k) =>
        h.i([h.Class(k < t.written ? "on" : k === t.written && !done ? "next" : "")], k === t.written && t.turn ? [h.b([h.Class("sc-pawn")], [avatarOf(s.room, t.turn)])] : []),
      ),
    ),
    h.div([h.Class("sc-writers")], t.writers.map((id) => av(h, s, id, id === t.turn ? "turn" : ""))),
    !done && t.turn
      ? h.div([h.Class("sc-who")], [
          h.span([], [`${nameOf(s.room, t.turn)} is writing`]),
          controller ? h.button([h.Type("button"), h.Class("btn plain sm"), h.OnClick(F({ a: "scSkip", story: t.id }))], [icon(h, "skip"), "Skip"]) : null,
        ])
      : null,
  ]);
};

const lineEl = (h: H, s: P.State, l: StoryLine, k: number, cls = ""): Html =>
  h.p([h.Class(`sc-line ${cls}`), h.Style({ "--k": String(k) })], [h.span([h.Class("txt")], [l.text]), av(h, s, l.by, "sm")]);

/** The storybook page: the story so far, one line landing per beat of the reading. */
const book = (h: H, s: P.State, g: V, st: StoryText, upTo: number, cls = ""): Html =>
  h.div([h.Class(`panel sc-book ${cls}`), h.Style({ "--story": colorOf(st.id) })], [
    h.div([h.Class("sc-book-head")], [
      h.span([h.Class("sc-tag")], [title(st.id)]),
      h.span([h.Class("sc-by")], [`by ${names(s, [...new Set([...st.writers, ...st.lines.map((l) => l.by)])].filter((id) => playerOf(s.room, id)))}`]),
    ]),
    h.div([h.Class("sc-lines")], st.lines.slice(0, upTo).map((l, k) => lineEl(h, s, l, k, cls.includes("big") && k === upTo - 1 ? "now" : ""))),
  ]);

const firstLast = (st: StoryText): string => {
  const a = st.lines[0]?.text ?? "";
  const z = st.lines.length > 1 ? st.lines[st.lines.length - 1].text : "";
  return z ? `${a} … ${z}` : a;
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "write": {
      const done = g.tracks.filter((t) => t.turn === null).length;
      return [
        h.div([h.Class("sc-stage")], [
          h.h1([h.Class("headline")], ["Pass the story along!"]),
          h.p([h.Class("subline")], ["Write the next line on your phone. You only get to see the line before yours."]),
          h.div([h.Class(`sc-tracks n${Math.min(g.tracks.length, 4)}`)], g.tracks.map((t) => track(h, s, g, t, m.now, s.controller))),
        ]),
        [],
        g.tracks.length > 1 ? `${done} of ${stories(g.tracks.length)} done` : `${g.tracks[0]?.written ?? 0} of ${g.tracks[0]?.length ?? 0} lines`,
      ];
    }
    case "read": {
      const show = g.show!;
      const st = g.told.find((x) => x.id === show.id)!;
      const upTo = shownLines(g, m.now);
      const last = show.id + 1 >= show.of;
      return [
        h.div([h.Class("sc-stage")], [
          h.p([h.Class("sc-round")], [`${title(show.id)} of ${show.of}`]),
          book(h, s, g, st, upTo, "big"),
        ]),
        [
          btn(h, "plain", F({ a: "scAgain" }), "Read it again", "undo"),
          btn(h, "go", F({ a: "scNext" }), last ? (g.told.length >= 2 ? "Vote for the funniest" : "The end") : "Next story", "play"),
        ],
        upTo >= st.lines.length ? "The end!" : "Listen…",
      ];
    }
    case "vote":
      return [
        h.div([h.Class("sc-stage")], [
          h.h1([h.Class("headline")], ["Which story was funniest?"]),
          h.p([h.Class("subline")], ["Vote on your phone. Not your own!"]),
          h.div([h.Class("sc-picks")], g.told.map((st) =>
            h.div([h.Class("panel sc-pick"), h.Style({ "--story": colorOf(st.id) })], [h.span([h.Class("sc-tag")], [title(st.id)]), h.p([], [firstLast(st)])]),
          )),
          whosIn(h, s.room, g.voters, g.voted),
        ]),
        [btn(h, "go", F({ a: "scCloseVote" }), "Count the votes", "check")],
        `${g.voted.length} of ${g.voters.length} voted`,
      ];
    case "end": {
      const win = g.told.filter((st) => g.funniest.includes(st.id));
      const shown = win.length ? win : g.told.slice(0, 1);
      return [
        h.div([h.Class("sc-stage")], [
          win.length
            ? h.div([h.Class("sc-ribbon")], [win.length > 1 ? "It's a tie! Funniest stories" : "Funniest story", h.small([], [plural(g.votes[String(win[0].id)] ?? 0, "vote")])])
            : h.h1([h.Class("headline")], ["The End"]),
          h.div([h.Class("sc-winners")], shown.slice(0, 2).map((st) => book(h, s, g, st, st.lines.length, "in"))),
          g.told.length > 1 && !win.length ? h.p([h.Class("subline")], [`${stories(g.told.length)} told`]) : null,
        ]),
        [btn(h, "go", F({ a: "scPlayAgain" }), "New stories", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const writePhone = (m: Model, h: H, s: P.State, g: V): [Html[], Html[]] => {
  const w = g.me.writing;
  if (!w) {
    if (g.me.story === null) return [[h.div([h.Class("big-pic in")], ["📜"]), say(h, "You're in the next story", "Watch the stories grow on the TV!")], []];
    const t = g.tracks.find((x) => x.id === g.me.story);
    const holder = t?.turn ?? null;
    const msg =
      g.me.upIn === null
        ? t && t.turn === null ? "Your story is done! Wait for the others." : "That was your last line. Wait for the reading!"
        : g.me.upIn === 1 ? "You're next! Get ready." : `Your turn comes in ${plural(g.me.upIn, "turn")}.`;
    return [
      [
        h.div([h.Class("big-pic in")], [holder ? avatarOf(s.room, holder) : "📜"]),
        say(h, holder ? `${nameOf(s.room, holder)} has the story` : "Waiting…", msg),
        g.me.wrote ? h.p([h.Class("count-note")], [`You've written ${plural(g.me.wrote, "line")}.`]) : null,
      ],
      [],
    ];
  }
  const text = m.inputs[KEY] ?? "";
  const clock = { turnMs: g.turnMs, deadline: w.deadline, pausedLeft: w.pausedLeft };
  return [
    [
      h.div([h.Class("turn-bar")], [timed(g) ? pie(h, clock, m.now) : null, say(h, prompts[w.place], `Line ${w.line} of ${w.of}`)]),
      w.prev
        ? h.div([h.Class("panel sc-prev")], [
            h.span([h.Class("sc-prev-label")], ["The line before yours:"]),
            h.p([], [w.prev]),
            h.button([h.Type("button"), h.Class("speak"), h.OnClick(Message.ClickedSpeak({ text: w.prev })), h.AriaLabel("Read it to me")], ["🔊"]),
          ])
        : h.div([h.Class("panel sc-prev first")], [h.p([], ["You go first! Start a brand new story."])]),
      h.div([h.Class("sc-sparks")], [
        h.p([h.Class("count-note")], ["Or tap one:"]),
        ...w.sparks.map((t) => h.button([h.Type("button"), h.Class("sc-spark"), h.OnClick(F({ a: "scLine", text: t }))], [t])),
      ]),
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: KEY, act: { t: "act", scope: "game", a: "scLine", text: text.trim() } }))], [
        h.input([
          h.Id("sc-line"), h.Class("field"), h.Value(text), h.OnInput((value) => Message.ChangedText({ key: KEY, value, max: MAX })),
          h.Placeholder(w.place === "start" ? "Once upon a time…" : w.place === "end" ? "And in the end…" : "Then…"),
          h.Maxlength(MAX), h.Autocomplete("off"), h.EnterKeyHint("send"), h.AriaLabel("Your line"),
        ]),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!text.trim())], [icon(h, "check"), "Pass it on"]),
      ]),
    ],
  ];
};

const readPhone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const show = g.show!;
  const st = g.told.find((x) => x.id === show.id)!;
  const ours = g.me.story === st.id || st.lines.some((l) => l.by === me.id);
  const upTo = shownLines(g, m.now);
  return [
    [
      say(h, ours ? "This is your story!" : `${title(st.id)} of ${show.of}`, "Listen to the TV"),
      h.div([h.Class("sc-lines on-phone")], st.lines.slice(0, upTo).map((l, k) => lineEl(h, s, l, k, l.by === me.id ? "mine" : ""))),
    ],
    [],
  ];
};

const votePhone = (h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.voters.includes(me.id)) return [[h.div([h.Class("big-pic in")], ["👀"]), say(h, "You can vote next game", "Watch the big screen!")], []];
  return [
    [
      say(h, "Which was funniest?", g.me.vote !== null ? `You picked ${title(g.me.vote)}. Tap another to change.` : "Not your own story!"),
      h.div(
        [h.Class("sc-votes")],
        g.told.map((st) => {
          const yours = g.me.story === st.id || st.lines.some((l) => l.by === me.id);
          return h.button(
            [h.Type("button"), h.Class(`${g.me.vote === st.id ? "on" : ""} ${yours ? "yours" : ""}`), h.Style({ "--story": colorOf(st.id) }), h.Disabled(yours), h.OnClick(F({ a: "scVote", story: st.id }))],
            [h.span([h.Class("sc-tag")], [title(st.id)]), h.span([h.Class("txt")], [firstLast(st)]), yours ? h.small([], ["yours"]) : null],
          );
        }),
      ),
    ],
    [],
  ];
};

const endPhone = (h: H, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const mine = g.told.find((st) => g.me.story === st.id || st.lines.some((l) => l.by === me.id));
  const won = mine !== undefined && g.funniest.includes(mine.id);
  return [
    [
      h.div([h.Class("big-pic in")], [won ? "🏆" : "📜"]),
      say(h, won ? "Your story won!" : "The End", g.me.wrote ? `You wrote ${plural(g.me.wrote, "line")}.` : undefined, "h1"),
    ],
    [],
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "write": return writePhone(m, h, s, g);
    case "read": return readPhone(m, h, s, me, g);
    case "vote": return votePhone(h, s, me, g);
    case "end": return endPhone(h, me, g);
  }
};

export const helper = (m: Model, h: H, s: P.State, g: V): Html[] => {
  switch (g.phase) {
    case "write":
      return g.tracks
        .filter((t) => t.turn !== null)
        .map((t) => h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(F({ a: "scSkip", story: t.id }))], [icon(h, "skip"), `Skip ${nameOf(s.room, t.turn)}`]));
    case "read": {
      const last = g.show !== null && g.show.id + 1 >= g.show.of;
      return [
        btn(h, "plain sm", F({ a: "scAgain" }), "Again", "undo"),
        btn(h, "go sm", F({ a: "scNext" }), last ? (g.told.length >= 2 ? "Vote" : "The end") : "Next story", "play"),
      ];
    }
    case "vote": return [btn(h, "go sm", F({ a: "scCloseVote" }), "Count votes", "check")];
    case "end":
      return [
        btn(h, "go sm", F({ a: "scPlayAgain" }), "New stories", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Lines per story", [6, 8, 10, 12], o.lines, set("lines")),
  seg(h, "Writers per story", [3, 4, 5, 6], o.perStory, set("perStory")),
  seg(h, "Seconds per line", [45, 60, 90, 0], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Vote for funniest", [true, false], o.vote, set("vote"), yesNo),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** The TV reads each story line by line in time with the page; a phone buzzes when the story reaches it. */
const cues = (prev: V | null, g: V, { onTv }: { onTv: boolean }): Cue[] => {
  if (!onTv) {
    const myTurn = g.me.writing !== null && (prev?.me.writing?.line !== g.me.writing.line || prev?.me.writing?.story !== g.me.writing.story);
    const voting = g.phase === "vote" && prev?.phase !== "vote";
    return myTurn || voting ? [{ kind: "phone", cue: "nudge" }] : [];
  }
  if (!g.readAloud || g.phase !== "read" || !g.show) return [];
  if (prev?.show && prev.show.id === g.show.id && prev.show.at === g.show.at) return [];
  const st = g.told.find((x) => x.id === g.show!.id);
  if (!st) return [];
  return [{ kind: "speak", lines: [{ text: `${title(st.id)}.`, at: g.show.at }, ...st.lines.map((l, i) => ({ text: l.text, at: g.show!.times[i] }))] }];
};

export const StoryChainUi: GameUi<V> = {
  teamless: true,
  lobbyNote: (o, n) => (o.vote === true && n <= Number(o.perStory) ? `With ${n} players: one story, so no vote` : null),
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["📜"]),
  lobbyOpts,
  tv,
  phone,
  helper,
  cues,
};
