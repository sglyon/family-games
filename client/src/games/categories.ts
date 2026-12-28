// Categories screens. TV: the letter rolls, the list and clock while everyone writes, then every
// answer to one category at a time (tap one to strike or keep it). Phone: your sheet while
// writing, thumbs-down on answers you don't buy during review.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { AnswerGroup, CategoriesView } from "../../../src/games/categories/protocol";
import { G as C, Message, confirm, gameAct, roomAct, type Model } from "../main";
import { andList, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = CategoriesView;

const ROLL_FACES = "ABCDEFGHIJKLMNOPRSTW";
const field = (g: V, i: number) => `cat${g.round}-${i}`;
const draft = (m: Model, g: V, i: number) => m.inputs[field(g, i)] ?? g.me.sheet[i] ?? "";
const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });
const timed = (g: V) => g.turnMs > 0;
const ranked = (s: P.State, g: V) =>
  Object.entries(g.scores).filter(([id]) => playerOf(s.room, id)).sort((a, b) => b[1] - a[1]);

/** The letter die. While it rolls it flicks through faces, then lands on the real letter. */
const die = (h: H, letter: string, cls = ""): Html => h.div([h.Class(`ctg-die ${cls}`), h.AriaLabel(`The letter ${letter}`)], [h.span([], [letter])]);

const rollingFace = (m: Model, g: V): string =>
  g.rollUntil !== null && m.now < g.rollUntil - 900 ? ROLL_FACES[Math.floor(m.now / 90) % ROLL_FACES.length] : g.letter;

const catLabel = (h: H, c: { emoji: string; text: string }, n?: number): Html =>
  h.span([h.Class("ctg-name")], [n === undefined ? null : h.b([h.Class("n")], [String(n)]), h.span([h.Class("e")], [c.emoji]), h.span([], [c.text])]);

const av = (h: H, s: P.State, id: string): Html => {
  const p = playerOf(s.room, id);
  return h.span([h.Class(`ctg-av ${p && !p.connected ? "asleep" : ""}`), h.Title(p?.name ?? "")], [p?.avatar ?? "?"]);
};

/** Why an answer does or doesn't count, in a few words. */
const verdict = (g: V, a: AnswerGroup): string => {
  if (!a.valid) return a.ruling === false ? "Struck" : !a.letterOk ? `Not ${g.letter}` : "Voted out";
  if (a.points === 0) return "Same answer";
  return a.authors.length > 1 ? `Same · +${a.points} each` : `+${a.points}`;
};

const chip = (h: H, s: P.State, g: V, a: AnswerGroup, onTv: boolean): Html => {
  const cls = `ctg-chip ${a.valid ? (a.points ? "ok" : "same") : "out"} ${a.ruling !== null ? "ruled" : ""}`;
  const body = [
    h.span([h.Class("txt")], [a.text]),
    h.span([h.Class("who")], a.authors.slice(0, 8).map((id) => av(h, s, id)).concat(a.authors.length > 8 ? [h.small([], [`+${a.authors.length - 8}`])] : [])),
    h.span([h.Class("why")], [verdict(g, a), a.vetoes ? h.small([h.Class("vetoes")], [` · 👎 ${a.vetoes}/${a.needed}`]) : null]),
  ];
  return onTv
    ? h.button([h.Type("button"), h.Class(cls), h.OnClick(C({ a: "rule", key: a.key })), h.AriaLabel(`${a.text}: ${verdict(g, a)}. Tap to ${a.valid ? "strike" : "keep"}`)], body)
    : h.div([h.Class(cls)], body);
};

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html =>
  h.div(
    [h.Class(`panel ctg-scores ${ranked(s, g).length > 8 ? "two" : ""}`)],
    ranked(s, g).slice(0, limit).map(([id, n], i, rows) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(rows.findIndex((r) => r[1] === n) + 1)]),
        av(h, s, id),
        h.span([h.Class("nm")], [nameOf(s.room, id)]),
        h.span([h.Class("plus")], [g.deltas[id] ? `+${g.deltas[id]}` : ""]),
        h.span([h.Class("pts")], [String(n)]),
      ]),
    ),
  );

const winnersOf = (s: P.State, g: V): string[] => {
  const rows = ranked(s, g);
  return rows.filter(([, n]) => n === rows[0]?.[1]).map(([id]) => id);
};

// ---------- TV ----------

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "roll":
      return [
        h.div([h.Class("fill ctg-roll")], [
          h.p([h.Class("subline")], [`Round ${g.round} of ${g.rounds}`]),
          die(h, rollingFace(m, g), g.rollUntil !== null && m.now < g.rollUntil - 900 ? "rolling" : "landed"),
          h.h1([h.Class("headline")], ["Get your pencils ready!"]),
        ]),
        [],
        "",
      ];
    case "write":
      return [
        h.div([h.Class("ctg-write")], [
          h.div([h.Class("ctg-side")], [
            die(h, g.letter, "landed"),
            timed(g) ? pie(h, clock(g), m.now, "big") : null,
          ]),
          h.div([h.Class("ctg-main")], [
            h.h1([h.Class("headline")], [`Everything starts with ${g.letter}!`]),
            h.ol([h.Class("panel ctg-list")], g.cats.map((c, i) => h.li([], [catLabel(h, c, i + 1)]))),
            whosIn(h, s.room, g.seated, g.done),
          ]),
        ]),
        [btn(h, "stop", C({ a: "timesUp" }), "Pencils down", "stop")],
        timed(g) ? `${g.done.length} of ${g.seated.length} done` : `${g.done.length} of ${g.seated.length} done · no clock this game`,
      ];
    case "review": {
      const c = g.cats[g.review];
      const last = g.review >= g.cats.length - 1;
      return [
        h.div([h.Class("ctg-review")], [
          h.div([h.Class("ctg-head in")], [
            die(h, g.letter, "small"),
            h.div([], [h.small([], [`Category ${g.review + 1} of ${g.cats.length}`]), h.h1([], [`${c.emoji} ${c.text}`])]),
          ]),
          g.groups.length
            ? h.div([h.Class(`ctg-chips ${g.groups.length > 12 ? "many" : ""}`)], g.groups.map((a) => chip(h, s, g, a, true)))
            : h.p([h.Class("subline")], ["Nobody thought of one!"]),
          g.blanks.length ? h.p([h.Class("ctg-blanks")], [`No answer: ${andList(g.blanks.map((id) => nameOf(s.room, id)))}`]) : null,
        ]),
        [
          g.review > 0 ? btn(h, "plain", C({ a: "prevCat" }), "Back", "undo") : null,
          btn(h, "go", C({ a: "nextCat" }), last ? "Add up the points" : "Next category", "play"),
        ],
        "Tap an answer to strike it or keep it. Phones can vote one out.",
      ];
    }
    case "result":
      return [
        h.div([h.Class("ctg-result")], [
          h.h1([h.Class("headline in")], [g.round >= g.rounds ? "Final round done!" : `After round ${g.round}`]),
          scoreboard(h, s, g, 12),
        ]),
        [btn(h, "go", C({ a: "nextRound" }), g.round >= g.rounds ? "See who won" : "Next round", "play")],
        `Round ${g.round} of ${g.rounds}`,
      ];
    case "gameOver": {
      const ws = winnersOf(s, g);
      return [
        h.div([h.Class("ctg-result")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
            h.div([h.Class("big")], ws.slice(0, 4).map((id) => playerOf(s.room, id)?.avatar ?? "?")),
            h.h1([], [ws.length > 1 ? `${andList(ws.map((id) => nameOf(s.room, id)))} tie!` : `${nameOf(s.room, ws[0])} wins!`]),
          ]),
          scoreboard(h, s, g, 10),
        ]),
        [btn(h, "go", C({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const sheet = (m: Model, h: H, g: V): Html =>
  h.div(
    [h.Class("ctg-sheet")],
    g.cats.map((c, i) => {
      const key = field(g, i);
      const value = draft(m, g, i);
      return h.form(
        [h.Class(`ctg-line ${value.trim() ? "filled" : ""}`), h.OnSubmit(C({ a: "fill", cat: i, text: value }))],
        [
          h.label([h.For(key)], [catLabel(h, c)]),
          h.input([
            h.Id(key), h.Class("field"), h.Value(value), h.Placeholder(`${g.letter}…`), h.Maxlength(30), h.Autocomplete("off"),
            h.Autocapitalize("words"), h.Spellcheck(false), h.EnterKeyHint("next"),
            h.OnInput((v) => Message.ChangedText({ key, value: v, max: 30 })),
            h.OnChange((v) => C({ a: "fill", cat: i, text: v })),
          ]),
        ],
      );
    }),
  );

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated && g.phase !== "result" && g.phase !== "gameOver")
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen and think of answers too.", "h1")], []];
  switch (g.phase) {
    case "roll":
      return [[die(h, rollingFace(m, g), "rolling-phone"), say(h, "Get ready!", "Watch for the letter.", "h1")], []];
    case "write": {
      const done = g.done.includes(me.id);
      const answers = g.cats.map((_, i) => draft(m, g, i));
      return [
        [
          h.div([h.Class("turn-bar ctg-bar")], [
            die(h, g.letter, "tiny"),
            say(h, done ? "Sent! You can still fix things." : `Start with ${g.letter}`, `${answers.filter((a) => a.trim()).length} of ${g.cats.length} filled`),
            timed(g) ? pie(h, clock(g), m.now) : null,
          ]),
          sheet(m, h, g),
        ],
        [btn(h, done ? "plain block" : "go block", Message.ClickedGameAct({ act: gameAct({ a: "finish", answers }) }), done ? "Send again" : "I'm done", "check")],
      ];
    }
    case "review": {
      const c = g.cats[g.review];
      const mine = g.groups.find((a) => a.authors.includes(me.id));
      return [
        [
          h.div([h.Class("ctg-head phone")], [die(h, g.letter, "tiny"), h.div([], [h.small([], [`${g.review + 1} of ${g.cats.length}`]), h.h2([], [`${c.emoji} ${c.text}`])])]),
          mine ? h.div([h.Class("ctg-mine")], [h.small([], ["Yours"]), chip(h, s, g, mine, false)]) : h.p([h.Class("count-note")], ["You didn't write one for this."]),
          h.p([h.Class("count-note")], [s.controller ? "Thumbs down if it doesn't count. You can also strike or keep any answer." : "Thumbs down if you think it doesn't count."]),
          h.div(
            [h.Class("ctg-votes")],
            g.groups.filter((a) => a !== mine || s.controller).map((a) => {
              const own = a === mine;
              const down = g.me.vetoed.includes(a.key);
              return h.div([h.Class(`ctg-vrow ${a.valid ? "" : "out"}`)], [
                h.span([h.Class("txt")], [a.text, h.small([], [verdict(g, a)])]),
                own ? null : h.button([h.Type("button"), h.Class(`ctg-thumb ${down ? "on" : ""}`), h.AriaPressed(down ? "true" : "false"), h.AriaLabel(`Doesn't count: ${a.text}`), h.OnClick(C({ a: "veto", key: a.key }))], ["👎"]),
                s.controller ? h.button([h.Type("button"), h.Class("ctg-rule"), h.OnClick(C({ a: "rule", key: a.key }))], [a.valid ? "Strike" : "Keep"]) : null,
              ]);
            }),
          ),
        ],
        [],
      ];
    }
    case "result": {
      const d = g.deltas[me.id] ?? 0;
      return [[say(h, d > 0 ? `+${d}!` : "No points this time", `You have ${plural(g.scores[me.id] ?? 0, "point")}`, "h1")], []];
    }
    case "gameOver": {
      const rows = ranked(s, g);
      const mine = g.scores[me.id] ?? 0;
      const place = rows.findIndex(([, n]) => n === mine) + 1;
      return [[h.div([h.Class("big-pic in")], [place === 1 ? "🏆" : "👏"]), say(h, place === 1 ? "You won!" : `You came ${ordinal(place)}!`, plural(mine, "point"), "h1")], []];
    }
  }
};

const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "roll": return [];
    case "write": return [btn(h, "stop sm", C({ a: "timesUp" }), "Pencils down", "stop")];
    case "review":
      return [
        g.review > 0 ? btn(h, "plain sm", C({ a: "prevCat" }), "Back", "undo") : null,
        btn(h, "go sm", C({ a: "nextCat" }), g.review >= g.cats.length - 1 ? "Add up" : "Next", "play"),
      ];
    case "result": return [btn(h, "go sm", C({ a: "nextRound" }), "Next round", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", C({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Categories", ["easy", "mixed", "tricky"], o.deck, set("deck"), (v) => (v === "easy" ? "Easy" : v === "mixed" ? "Mixed" : "Tricky")),
  seg(h, "How many", [4, 6, 8, 10], o.count, set("count")),
  seg(h, "Clock", [60, 90, 120, 180, 0], o.seconds, set("seconds"), (v) => (v === 0 ? "None" : `${Number(v) / 60 >= 1 && Number(v) % 60 === 0 ? `${Number(v) / 60} min` : `${v}s`}`)),
  seg(h, "Rounds", [1, 2, 3, 5], o.rounds, set("rounds")),
  seg(h, "Same answers score", [false, true], o.matches, set("matches"), yesNo),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** Read out when a round starts. */
export const letterLine = (l: string) => `The letter is ${l}!`;

const cues = (prev: V | null, g: V, { onTv }: { onTv: boolean }): Cue[] => {
  const out: Cue[] = [];
  if (!prev) return out;
  const entered = (ph: V["phase"]) => g.phase === ph && (prev.phase !== ph || prev.round !== g.round);
  if (onTv && g.readAloud && entered("write")) out.push({ kind: "say", text: letterLine(g.letter) });
  if (onTv && g.readAloud && g.phase === "review" && (prev.phase !== "review" || prev.review !== g.review)) {
    const c = g.cats[g.review];
    if (c) out.push({ kind: "say", text: c.text });
  }
  if (entered("write")) out.push(onTv ? { kind: "beep", freq: 660, dur: 0.25, wave: "triangle", vol: 0.25 } : { kind: "phone", cue: "nudge" });
  if (prev.phase === "write" && g.phase === "review") {
    if (onTv) out.push({ kind: "beep", freq: 180, dur: 0.6, wave: "sawtooth", vol: 0.3 });
    else out.push({ kind: "buzz", pattern: [200, 100, 200] });
  }
  return out;
};

export const CategoriesUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🔤"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
