// Name That Flag screens. TV: the flag as big as it goes (or the name, and four flags to choose
// from), then whose it was, where that is on the map, and who got it. Phone: the same flag up close,
// a place to type, and four names for anyone who'd rather pick. Everything renders a view the server
// already filtered for this screen.
import type { Html } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import type { NameFlagView } from "../../../../src/games/nameflag/protocol";
import { HELPED_POINTS, MAX_NAME, POINTS } from "../../../../src/games/nameflag/points";
import { spoken } from "../../../../src/games/nameflag/names";
import { G, Message, confirm, roomAct, type Model } from "../../main";
import { serverUrl } from "../../native";
import { avatarOf, btn, icon, nameOf, ordinal, pie, plural, say, seg, whosIn, yesNo } from "../../ui";
import FgMap, { type Scene } from "../pindrop/map";
import type { Cue, GameUi, H, SetOpt } from "../types";

type V = NameFlagView;
type Row = NonNullable<V["result"]>["rows"][string];
const KEY = "nf";

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });
const roundLabel = (g: V) => `Flag ${g.round} of ${g.rounds}`;
const timesLabel = (g: V) => (g.times === 1 ? null : g.times === 2 ? "Double points!" : "Triple points!");
const sure = <T>(xs: ReadonlyArray<T | null>): T[] => xs.filter((x): x is T => x !== null);

export const WHOSE_LINE = "Whose flag is this?";
export const findLine = (name: string) => `Find the flag of ${spoken(name)}.`;
export const itsLine = (name: string) => `It's ${spoken(name)}!`;

const flag = (h: H, art: string, cls: string, alt = "The flag"): Html =>
  h.img([h.Key(art), h.Class(`nf-flag ${cls}`), h.Src(serverUrl(`/flags/${art}.webp`)), h.Alt(alt), h.Attribute("draggable", "false"), h.Attribute("decoding", "async")]);

const whereLine = (g: V) => [`In ${g.result!.region}`, g.result!.capital ? `Capital: ${g.result!.capital}` : null].filter(Boolean).join(" · ");

// ---------- TV ----------

const aside = (m: Model, h: H, s: P.State, g: V): Html =>
  h.div([h.Class(`nf-aside ${g.seated.length > 6 ? "lots" : ""}`)], [
    timesLabel(g) ? h.div([h.Class("nf-times")], [timesLabel(g)!]) : null,
    g.deadline !== null ? pie(h, clock(g), m.now) : null,
    h.p([h.Class("subline")], [`${g.done.length} of ${g.seated.length} in`]),
    whosIn(h, s.room, g.seated, g.done, "var(--teal)"),
  ]);

const tvGuess = (m: Model, h: H, s: P.State, g: V): Html =>
  h.div([h.Class("nf-tv")], [
    h.h1([h.Class("headline nf-ask")], g.play === "find" ? ["Find the flag of ", h.b([], [spoken(g.name!)])] : [g.states ? "Which state's flag is this?" : WHOSE_LINE]),
    h.div([h.Class("nf-split")], [
      g.play === "find"
        ? h.div([h.Class("nf-four")], g.choices!.map((art, i) => h.div([h.Class("nf-cell")], [flag(h, art, "", `Flag ${i + 1}`)])))
        : h.div([h.Class("nf-stage")], [
            h.div([h.Class("nf-cell")], [flag(h, g.art!, "in")]),
            g.choices ? h.div([h.Class("nf-names")], g.choices.map((n) => h.span([], [n]))) : null,
          ]),
      aside(m, h, s, g),
    ]),
  ]);

const MAX_ROWS = 10;
const saidLine = (r: Row): string => (r.right ? (r.typed ? "Typed it!" : "Picked it") : r.said ? (r.typed ? `Typed “${r.said}”` : `Picked ${r.said}`) : "No answer");

const roundTable = (h: H, s: P.State, g: V): Html => {
  const rows = Object.entries(g.result!.rows).sort(([, a], [, b]) => b.points - a.points || Number(b.said !== null) - Number(a.said !== null));
  const got = rows.filter(([, r]) => r.right).length;
  return h.div([h.Class(`panel nf-table ${rows.length > 6 ? "lots" : ""}`)], [
    h.h2([], [got === 0 ? "Nobody got it!" : got === rows.length && got > 1 ? "Everyone got it!" : `${got} of ${rows.length} got it`]),
    ...rows.slice(0, MAX_ROWS).map(([pid, r]) =>
      h.div([h.Class(`row ${r.right ? "right" : ""}`)], [
        h.span([h.Class("nf-av")], [avatarOf(s.room, pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, pid), h.small([], [saidLine(r)])]),
        h.span([h.Class("plus")], [r.points ? `+${r.points}` : ""]),
      ]),
    ),
    rows.length > MAX_ROWS ? h.p([h.Class("more")], [`and ${rows.length - MAX_ROWS} more. Yours is on your phone.`]) : null,
  ]);
};

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html =>
  h.div(
    [h.Class("panel nf-scores")],
    g.standings.slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("nf-av")], [avatarOf(s.room, r.pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );

const tvReveal = (h: H, s: P.State, g: V): Html => {
  const r = g.result!;
  const map = FgMap.withMessage(h);
  const scene: Scene = { map: g.states ? "us" : "world", globe: false, borders: true, pick: false, look: false, face: "", pins: [], target: r.target, closest: g.states ? 1.8 : 2.6 };
  return h.div([h.Class("nf-tv nf-shown")], [
    h.div([h.Class("nf-split")], [
      h.div([h.Class("nf-answer")], [
        h.div([h.Class("nf-answer-top")], [
          flag(h, g.art!, "", `The flag of ${g.name}`),
          h.div([h.Class("nf-who")], [
            h.h1([h.Class("headline in")], [g.name!]),
            h.p([h.Class("nf-where")], [whereLine(g)]),
            r.fact ? h.p([h.Class("nf-fact")], [r.fact]) : null,
          ]),
        ]),
        map([h.Key("nf-map"), h.Class("nf-map on-tv"), h.Role("img"), h.AriaLabel(`${g.name} on the map`), map.Scene(JSON.stringify(scene))], []),
      ]),
      h.div([h.Class("nf-aside")], [roundTable(h, s, g), g.round > 1 && Object.keys(r.rows).length <= 4 ? h.div([h.Class("nf-lead")], [h.h2([], ["Leading"]), scoreboard(h, s, g, 3)]) : null]),
    ]),
  ]);
};

const tvOver = (h: H, s: P.State, g: V): Html => {
  const top = g.standings.filter((r) => r.place === 1);
  return h.div([h.Class("nf-over")], [
    h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
      h.div([h.Class("big")], top.slice(0, 4).map((r) => avatarOf(s.room, r.pid))),
      h.h1([], [top.length > 1 ? "It's a tie!" : `${nameOf(s.room, top[0]?.pid)} wins!`]),
      h.p([], [plural(top[0]?.score ?? 0, "point")]),
    ]),
    scoreboard(h, s, g, 10),
  ]);
};

const nextLabel = (g: V) => (g.round >= g.rounds ? "See who won" : "Next flag");

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "guess":
      return [tvGuess(m, h, s, g), [btn(h, "go", G({ a: "nfShow" }), "Show answer", "check"), btn(h, "plain", G({ a: "nfSkip" }), "New flag", "shuffle")], roundLabel(g)];
    case "reveal":
      return [tvReveal(h, s, g), [btn(h, "go", G({ a: "nfNext" }), nextLabel(g), "play")], roundLabel(g)];
    case "gameOver":
      return [tvOver(h, s, g), [btn(h, "go", G({ a: "nfAgain" }), "Play again", "undo")], ""];
  }
};

// ---------- PHONE ----------

const fourButtons = (h: H, g: V): Html => {
  const pics = g.play === "find";
  return h.div(
    [h.Class(pics ? "nf-picks nf-pics" : "nf-picks"), h.Role("radiogroup"), h.AriaLabel(pics ? "Pick the flag" : "Pick the name")],
    g.choices!.map((c, i) =>
      h.button(
        [h.Type("button"), h.Class(g.me.pick === i ? "on" : ""), h.Role("radio"), h.AriaChecked(g.me.pick === i), h.AriaLabel(pics ? `Flag ${i + 1}` : c), h.OnClick(G({ a: "nfPick", i }))],
        [pics ? flag(h, c, "", "") : c],
      ),
    ),
  );
};

const waitingNote = (h: H, g: V, lead: string): Html => {
  const left = g.seated.length - g.done.length;
  return h.p([h.Class("count-note")], [`${lead} Waiting for ${plural(left, "more player")}.`]);
};

const phoneGuess = (m: Model, h: H, g: V): [Html[], Html[]] => {
  const timer = g.deadline !== null ? pie(h, clock(g), m.now) : null;
  const top = g.play === "find"
    ? h.div([h.Class("turn-bar")], [timer, h.div([h.Class("nf-find")], ["Find the flag of ", h.b([], [spoken(g.name!)])])])
    : h.div([h.Class("turn-bar nf-bar")], [timer, flag(h, g.art!, "")]);
  if (g.me.got) return [[top, h.div([h.Class("nf-got in")], [say(h, "You got it! 🎉", `+${POINTS * g.times} points. Don't tell!`, "h1")])], [waitingNote(h, g, "")]];
  if (g.choices)
    return [[top, fourButtons(h, g)], [g.me.pick === null ? h.p([h.Class("count-note")], [g.play === "find" ? "Tap the flag." : "Tap the name."]) : waitingNote(h, g, "You're in! Tap another to change it.")]];
  const text = m.inputs[KEY] ?? "";
  const last = g.me.tries.at(-1);
  return [
    [
      top,
      last
        ? h.div([h.Key(`try${g.me.tries.length}${last.text}`), h.Class(`nf-verdict ${last.close ? "close" : ""}`), h.Role("status")], [h.b([], [last.close ? "🔥 So close!" : "Not it. Try again!"]), h.small([], [`You said “${last.text}”`])])
        : h.p([h.Class("count-note")], [g.states ? "Which state's flag is this?" : WHOSE_LINE]),
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: KEY, act: { t: "act", scope: "game", a: "nfType", text: text.trim() } }))], [
        h.input([
          h.Id("nf-guess"), h.Class("field"), h.Value(text), h.OnInput((value) => Message.ChangedText({ key: KEY, value, max: MAX_NAME })),
          h.Placeholder(g.states ? "Type the state" : "Type the country"), h.Maxlength(MAX_NAME), h.Autocomplete("off"), h.EnterKeyHint("send"), h.AriaLabel("Your guess"),
        ]),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!text.trim())], [icon(h, "check"), "Guess"]),
      ]),
      h.button([h.Class("btn plain sm block nf-help"), h.Type("button"), h.OnClick(G({ a: "nfFour" }))], [`Show me 4 names (${HELPED_POINTS * g.times} points)`]),
    ],
  ];
};

const phoneReveal = (h: H, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const row = g.result!.rows[me.id];
  const total = g.standings.find((x) => x.pid === me.id)?.score ?? 0;
  return [
    [
      h.div([h.Class(`nf-result ${row?.right ? "right" : ""}`)], [
        h.b([h.Class("pts")], [row?.points ? `+${row.points}` : "0"]),
        h.h2([], [!row ? "You're in next round!" : row.right ? "You got it!" : row.said ? "Not this time!" : "No answer this time"]),
      ]),
      flag(h, g.art!, "nf-mine", `The flag of ${g.name}`),
      say(h, g.name!, whereLine(g), "h1"),
      g.result!.fact ? h.p([h.Class("nf-fact")], [g.result!.fact]) : null,
    ].filter((x): x is Html => x !== null),
    [h.p([h.Class("count-note")], [`You have ${plural(total, "point")}`])],
  ];
};

const phone = (m: Model, h: H, _s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "guess":
      if (!g.me.seated) return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen.", "h1")], []];
      return phoneGuess(m, h, g);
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
    case "guess":
      return [btn(h, "go sm", G({ a: "nfShow" }), "Show answer", "check"), btn(h, "plain sm", G({ a: "nfSkip" }), "New flag", "shuffle")];
    case "reveal":
      return [btn(h, "go sm", G({ a: "nfNext" }), nextLabel(g), "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "nfAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

// ---------- lobby ----------

const FLAGS: Record<string, string> = { climb: "Easy to hard", famous: "Famous ones", world: "Any country", states: "US states" };
const PLAY: Record<string, string> = { name: "Type it", four: "Pick a name", find: "Pick a flag" };

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Flags", ["climb", "famous", "world", "states"], o.flags, set("flags"), (v) => FLAGS[String(v)]),
  seg(h, "On phones", ["name", "four", "find"], o.play, set("play"), (v) => PLAY[String(v)]),
  seg(h, "How many", [6, 9, 12, 18], o.rounds, set("rounds")),
  seg(h, "Seconds", [0, 20, 30, 45, 60], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

const lobbyNote = (o: P.Opts): string | null => (o.play === "name" ? "Anyone who doesn't want to type can ask for 4 names" : null);

// ---------- cues ----------

const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const fresh = g.phase === "guess" && (!prev || prev.phase !== "guess" || prev.round !== g.round || prev.art !== g.art || prev.name !== g.name);
  const shown = prev?.phase === "guess" && g.phase === "reveal";
  if (onTv) {
    if (fresh && g.readAloud) return [{ kind: "say", text: g.play === "find" ? findLine(g.name!) : WHOSE_LINE }];
    if (shown) return sure<Cue>([{ kind: "beep", freq: 440, dur: 0.1, wave: "triangle", vol: 0.25 }, { kind: "beep", freq: 660, dur: 0.18, wave: "triangle", vol: 0.25 }, g.readAloud && g.play !== "find" ? { kind: "say", text: itsLine(g.name!) } : null]);
    return [];
  }
  if (!me || !prev) return [];
  if (fresh) return [{ kind: "phone", cue: "nudge" }];
  if (g.me.got && !prev.me.got) return [{ kind: "phone", cue: "yay" }];
  if (g.phase === "guess" && g.me.tries.at(-1) && g.me.tries.at(-1)?.text !== prev.me.tries.at(-1)?.text) return [{ kind: "buzz", pattern: g.me.tries.at(-1)!.close ? [60, 40, 60] : [30] }];
  if (shown && !prev.me.got && me.id in g.result!.rows) return [{ kind: "phone", cue: g.result!.rows[me.id].right ? "yay" : "oops" }];
  return [];
};

export const NameFlagUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🚩"]),
  lobbyOpts,
  lobbyNote,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
