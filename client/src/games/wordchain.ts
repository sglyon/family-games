// Word Chain screens. TV: the chain of word tiles running into the spinner, which holds the
// letter the next word needs, with whoever is up beside it and everyone's hearts along the
// bottom. Phone: on your turn, the letter, a box to type in and (with picture help) four picture
// cards; otherwise the last word with a "doesn't count" button.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { WordChainLink, WordChainView } from "../../../src/games/wordchain/protocol";
import { G, Message, confirm, roomAct, type Model } from "../main";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = WordChainView;

const KEY = "wc";
const MAX = 24;
const up = (l: string) => l.toUpperCase();
const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const last = (g: V): WordChainLink | undefined => g.links.at(-1);
const lead = (g: V) => `${g.category.prompt} that starts with ${up(g.letter)}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A word with the letter it hands on picked out. */
export const handOff = (word: string, next: string): [string, string, string] => {
  const i = word.toLowerCase().lastIndexOf(next);
  return i < 0 ? [word, "", ""] : [word.slice(0, i), word.slice(i, i + 1), word.slice(i + 1)];
};

const tile = (h: H, s: P.State, l: WordChainLink, i: number, fresh: boolean): Html => {
  const [a, b, c] = handOff(l.word, l.next);
  return h.div([h.Class(`wc-tile ${fresh ? "fresh" : ""}`), h.Style({ "--i": String(i) })], [
    h.span([h.Class("who")], [avatarOf(s.room, l.pid)]),
    l.emoji ? h.span([h.Class("pic")], [l.emoji]) : null,
    h.span([h.Class("word")], [a, h.b([], [b]), c]),
  ]);
};

const hearts = (h: H, lives: number, max: number, cls = ""): Html =>
  h.span([h.Class(`wc-hearts ${cls}`), h.AriaLabel(plural(lives, "heart"))], [
    ...Array.from({ length: max }, (_, i) => h.span([h.Class(i < lives ? "on" : "off")], [i < lives ? "❤️" : "🤍"])),
  ]);

const catBadge = (h: H, g: V, cls = ""): Html =>
  h.span([h.Class(`wc-cat ${cls}`)], [h.span([h.Class("pic")], [g.category.emoji]), g.category.label]);

const letterHub = (h: H, g: V): Html => h.span([h.Class("wc-letter")], [up(g.letter)]);

const booLine = (h: H, s: P.State, g: V): Html | null => {
  const l = last(g);
  if (!g.canBoo || !l || g.boos === 0) return null;
  return h.p([h.Class("wc-boos in")], [
    `👎 ${g.boos}${g.boosNeeded ? ` of ${g.boosNeeded}` : ""} say “${l.word}” doesn't count`,
  ]);
};

const oopsText = (s: P.State, g: V): [string, string, string] => {
  const o = g.oops!;
  const who = nameOf(s.room, o.pid);
  const heartLeft = g.seats.find((x) => x.pid === o.pid)?.lives ?? 0;
  const after = o.out ? `${who} is out!` : `${who} has ${plural(heartLeft, "heart")} left.`;
  return o.kind === "time" ? ["⏰", `Time's up for ${who}!`, after] : ["👎", `“${o.word}” doesn't count!`, after];
};

// ---------- TV ----------

const seatsRow = (h: H, s: P.State, g: V): Html =>
  h.div(
    [h.Class(`wc-seats ${g.seats.length > 14 ? "many" : ""}`)],
    g.seats.map((x) => {
      const p = playerOf(s.room, x.pid);
      return h.div([h.Class(`seat ${x.lives === 0 ? "out" : ""} ${x.pid === g.turn && g.phase === "turn" ? "up" : ""} ${p?.connected ? "" : "asleep"}`)], [
        h.span([h.Class("av")], [p?.avatar ?? "?"]),
        h.span([h.Class("nm")], [p?.name ?? "?"]),
        x.lives > 0 ? hearts(h, x.lives, g.rules.lives) : h.span([h.Class("wc-hearts")], ["out"]),
      ]);
    }),
  );

const chainRow = (h: H, s: P.State, g: V, shown: number): Html => {
  const links = g.links.slice(-shown);
  const hidden = g.chainLength - links.length;
  return h.div([h.Class("wc-chain")], [
    hidden > 0 ? h.span([h.Class("wc-more")], [`+${hidden}`]) : null,
    ...links.map((l, i) => tile(h, s, l, i, i === links.length - 1)),
    links.length === 0 ? h.span([h.Class("wc-start")], ["New chain!"]) : null,
  ]);
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const counter = g.chainLength ? `${plural(g.chainLength, "word")} in the chain` : "";
  switch (g.phase) {
    case "turn": {
      const p = playerOf(s.room, g.turn);
      return [
        h.div([h.Class("wc-tv")], [
          h.div([h.Class("wc-head")], [catBadge(h, g, "in"), g.longest > 1 ? h.span([h.Class("wc-best")], [`Longest: ${g.longest}`]) : null]),
          chainRow(h, s, g, 6),
          h.div([h.Class("wc-up")], [
            pie(h, clock(g), m.now, "big", g.pausedLeft !== null ? undefined : letterHub(h, g)),
            h.div([h.Class("panel wc-who in")], [
              h.span([h.Class("av")], [p?.avatar ?? "?"]),
              h.div([], [h.h2([], [`${p?.name ?? "Someone"}'s turn`]), h.p([], [capital(lead(g))])]),
            ]),
          ]),
          booLine(h, s, g),
          seatsRow(h, s, g),
        ]),
        [
          g.canBoo ? h.button([h.Class("btn plain"), h.Type("button"), h.OnClick(confirm("wcStrike", { t: "act", scope: "game", a: "wcStrike" }))], [`👎 ${m.armed === "wcStrike" ? "Tap again" : `“${last(g)!.word}” doesn't count`}`]) : null,
          btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
        ].filter((x): x is Html => x !== null),
        counter,
      ];
    }
    case "oops": {
      const [pic, big, small] = oopsText(s, g);
      return [
        h.div([h.Class("wc-tv")], [
          h.div([h.Class("wc-head")], [catBadge(h, g)]),
          chainRow(h, s, g, 6),
          h.div([h.Class("panel wc-oops in")], [h.span([h.Class("pic")], [pic, h.span([h.Class("av")], [avatarOf(s.room, g.oops!.pid)])]), h.div([], [h.h1([], [big]), h.p([], [small])])]),
          seatsRow(h, s, g),
        ]),
        [btn(h, "go", G({ a: "wcGo" }), "Next chain", "play")],
        "A new chain starts in a moment",
      ];
    }
    case "gameOver": {
      const w = g.winner;
      const most = Object.entries(g.wordsBy).sort((a, b) => b[1] - a[1]);
      const top = most.length ? most.filter(([, n]) => n === most[0][1]).map(([id]) => nameOf(s.room, id)) : [];
      return [
        h.div([h.Class("wc-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
            h.div([h.Class("big")], [w ? avatarOf(s.room, w) : "🔗"]),
            h.h1([], [w ? `${nameOf(s.room, w)} wins!` : "Game over!"]),
          ]),
          h.div([h.Class("wc-stats")], [
            h.div([h.Class("panel stat")], [h.b([], [String(g.longest)]), h.small([], ["longest chain"])]),
            top.length ? h.div([h.Class("panel stat")], [h.b([], [String(most[0][1])]), h.small([], [`most words: ${andList(top)}`])]) : null,
          ]),
          h.ol(
            [h.Class("panel wc-places")],
            g.places.slice(0, 12).map((id, i) => h.li([], [h.span([h.Class("rk")], [String(i + 1)]), h.span([h.Class("av")], [avatarOf(s.room, id)]), h.span([h.Class("nm")], [nameOf(s.room, id)])])),
          ),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const helpToggle = (h: H, g: V): Html | null =>
  g.rules.pictures && g.me.seated && g.me.lives > 0
    ? h.button([h.Class(`btn plain sm block wc-help ${g.me.help ? "on" : ""}`), h.Type("button"), h.AriaPressed(String(g.me.help)), h.OnClick(G({ a: "wcHelp", on: !g.me.help }))], [
        g.me.help ? "🧸 Picture help is on" : "🧸 Turn on picture help",
      ])
    : null;

const booButton = (h: H, me: P.PlayerView, g: V): Html | null => {
  const l = last(g);
  if (!g.canBoo || !l || l.pid === me.id) return null;
  return h.button([h.Class(`btn plain block wc-boo ${g.me.booed ? "on" : ""}`), h.Type("button"), h.AriaPressed(String(g.me.booed)), h.OnClick(G({ a: "wcBoo" }))], [
    g.me.booed ? "👎 Voted! Tap to take it back" : `👎 “${l.word}” doesn't count`,
  ]);
};

const lastWord = (h: H, s: P.State, g: V): Html | null => {
  const l = last(g);
  return l ? h.div([h.Class("wc-last")], [h.small([], ["After"]), tile(h, s, l, 0, false)]) : h.p([h.Class("count-note")], ["New chain!"]);
};

const myTurn = (m: Model, h: H, s: P.State, g: V): [Html[], Html[]] => {
  const text = m.inputs[KEY] ?? "";
  return [
    [
      h.div([h.Class("turn-bar")], [pie(h, clock(g), m.now, "", g.pausedLeft !== null ? undefined : letterHub(h, g)), say(h, "Your turn!", capital(lead(g)))]),
      lastWord(h, s, g),
      g.me.cards.length
        ? h.div(
            [h.Class("wc-cards")],
            g.me.cards.map((c) =>
              h.button([h.Type("button"), h.Class("wc-card"), h.OnClick(G({ a: "wcPlay", text: c.text }))], [h.span([h.Class("pic")], [c.emoji ?? "❔"]), h.span([], [c.text])]),
            ),
          )
        : null,
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: KEY, act: { t: "act", scope: "game", a: "wcPlay", text: text.trim() } }))], [
        h.input([
          h.Id("wc-word"), h.Class("field"), h.Value(text), h.OnInput((value) => Message.ChangedText({ key: KEY, value, max: MAX })),
          h.Placeholder(`${up(g.letter)}…`), h.Maxlength(MAX), h.Autocomplete("off"), h.EnterKeyHint("go"), h.AriaLabel(`A word that starts with ${up(g.letter)}`),
        ]),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!text.trim())], [icon(h, "check"), "Say it!"]),
      ]),
      helpToggle(h, g),
    ],
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "turn": {
      if (g.turn === me.id) return myTurn(m, h, s, g);
      const out = g.me.seated && g.me.lives === 0;
      return [
        [
          h.div([h.Class("wc-phone-head")], [catBadge(h, g), g.me.seated && !out ? hearts(h, g.me.lives, g.rules.lives, "big") : null]),
          out
            ? say(h, "You're out!", `${nameOf(s.room, g.turn)} needs ${lead(g)}.`)
            : g.me.seated
              ? say(h, `${nameOf(s.room, g.turn)}'s turn`, `Get ready! ${capital(lead(g))}.`)
              : say(h, "You're in next game!", `${nameOf(s.room, g.turn)} needs ${lead(g)}.`),
          h.div([h.Class("wc-big-letter in")], [up(g.letter)]),
          lastWord(h, s, g),
        ],
        [booButton(h, me, g), helpToggle(h, g)].filter((x): x is Html => x !== null),
      ];
    }
    case "oops": {
      const [pic, big, small] = oopsText(s, g);
      const mine = g.oops!.pid === me.id;
      return [[h.div([h.Class("big-pic in")], [pic]), say(h, mine ? (g.oops!.out ? "You're out!" : "Oops, a heart!") : big, mine ? (g.oops!.out ? "Cheer the others on!" : `${plural(g.me.lives, "heart")} left.`) : small, "h1")], []];
    }
    case "gameOver": {
      const won = g.winner === me.id;
      const place = g.places.indexOf(me.id) + 1;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : place > 0 ? `You came ${ordinal(place)}!` : "Good game!", plural(g.wordsBy[me.id] ?? 0, "word"), "h1")], []];
    }
  }
};

export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "turn":
      return [
        g.canBoo ? h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("wcStrike", { t: "act", scope: "game", a: "wcStrike" }))], [m.armed === "wcStrike" ? "Tap again" : "👎 Strike it"]) : null,
        btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
      ].filter((x): x is Html => x !== null);
    case "oops":
      return [btn(h, "go sm", G({ a: "wcGo" }), "Next chain", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const CATEGORY_LABEL: Record<string, string> = { mix: "Mix", animals: "🐾 Animals", food: "🍎 Food", things: "🧸 Things", anything: "✨ Any word" };

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Category", ["mix", "animals", "food", "things", "anything"], o.category, set("category"), (v) => CATEGORY_LABEL[String(v)] ?? String(v)),
  seg(h, "Seconds", [10, 15, 20, 30, 45], o.seconds, set("seconds")),
  seg(h, "Hearts", [1, 2, 3], o.lives, set("lives")),
  seg(h, "Speed up", [true, false], o.speedUp, set("speedUp"), yesNo),
  seg(h, "Picture help", [true, false], o.pictures, set("pictures"), yesNo),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

export const chainLine = (label: string, letter: string) => `${label}, starting with ${up(letter)}.`;

export const cues = (prev: V | null, g: V, { onTv, me, state }: { onTv: boolean; me: P.PlayerView | null; state: P.State }): Cue[] => {
  const newChain = g.phase === "turn" && g.chainLength === 0 && (!prev || prev.phase !== "turn");
  const added = g.phase === "turn" && prev?.phase === "turn" && g.chainLength === prev.chainLength + 1;
  if (onTv) {
    const out: Cue[] = [];
    if (added) out.push({ kind: "beep", freq: 660, dur: 0.12, wave: "triangle", vol: 0.15 });
    if (prev?.phase === "turn" && g.phase === "oops") out.push({ kind: "beep", freq: 180, dur: 0.4, wave: "sawtooth", vol: 0.12 });
    if (!g.rules.readAloud) return out;
    if (newChain) out.push({ kind: "say", text: chainLine(g.category.label, g.letter) });
    else if (added) out.push({ kind: "say", text: `${last(g)!.word}! ${up(g.letter)}.` });
    else if (prev?.phase === "turn" && g.phase === "oops") out.push({ kind: "say", text: oopsText(state, g).slice(1).join(" ") });
    else if (prev?.phase !== "gameOver" && g.phase === "gameOver" && g.winner) out.push({ kind: "say", text: `${nameOf(state.room, g.winner)} wins!` });
    return out;
  }
  if (!me || !prev) return [];
  if (g.phase === "turn" && g.turn === me.id && (prev.turn !== me.id || prev.phase !== "turn")) return [{ kind: "buzz", pattern: [100, 60, 100, 60, 300] }];
  if (g.phase === "oops" && prev.phase === "turn" && g.oops?.pid === me.id) return [{ kind: "buzz", pattern: [400] }];
  return [];
};

export const WordChainUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🔗"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
