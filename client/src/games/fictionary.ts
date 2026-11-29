// Fictionary screens. The TV shows the word, the ballot and the big reveal; the phone is where you
// write a fake (or tap one from the box) and vote. Every view here is already filtered by the
// server for this screen, so nothing secret can be shown by mistake.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { FictionaryView } from "../../../src/games/fictionary/protocol";
import { G as F, Message, confirm, roomAct, type Model } from "../main";
import { andList, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = FictionaryView;
const KEY = "fic";
const MAX = 90;

const names = (s: P.State, ids: readonly string[]) => andList(ids.map((id) => nameOf(s.room, id)));
const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const timed = (g: V) => g.deadline !== null || g.pausedLeft !== null;
const article = (k: string) => (k === "adjective" || k === "adverb" ? "an" : "a");
const kindLine = (k: string) => (k === "shout" ? "something you shout" : `${article(k)} ${k}`);
const av = (h: H, s: P.State, id: string, cls = ""): Html => {
  const p = playerOf(s.room, id);
  return h.span([h.Class(`fic-av ${cls} ${p && !p.connected ? "asleep" : ""}`), h.Title(p?.name ?? "")], [p?.avatar ?? "?"]);
};

/** The dictionary card: the word, what kind of word it is, and (after the reveal) what it means. */
const wordCard = (h: H, g: V, cls = ""): Html =>
  h.div([h.Class(`panel fic-word ${cls}`)], [
    h.div([h.Class("fic-headword")], [g.word.word]),
    h.div([h.Class("fic-kind")], [kindLine(g.word.kind)]),
    g.reveal ? h.div([h.Class("fic-meaning in")], [h.span([h.Class("pic")], [g.reveal.pic]), h.span([], [g.reveal.meaning])]) : null,
  ]);

const letter = (h: H, id: string, i: number): Html => h.span([h.Class(`fic-letter c${i % 4}`)], [id]);

// ---------- TV ----------

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html => {
  const d = g.phase === "reveal" ? (g.reveal?.deltas ?? {}) : {};
  return h.div(
    [h.Class("panel fic-scores")],
    g.standings.filter((r) => playerOf(s.room, r.pid)).slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        av(h, s, r.pid),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class(d[r.pid] ? "plus" : "")], [d[r.pid] ? `+${d[r.pid]}` : ""]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );
};

const ballotGrid = (h: H, g: V): Html =>
  h.div(
    [h.Class(`fic-ballot ${g.ballot.length > 6 ? "many" : ""}`)],
    g.ballot.map((e, i) => h.div([h.Class("fic-line"), h.Style({ "--i": String(i) })], [letter(h, e.id, i), h.span([h.Class("txt")], [e.text])])),
  );

/** Fakes first, the real one last, each dropping in on its own beat. */
const revealGrid = (h: H, s: P.State, g: V): Html => {
  const r = g.reveal!;
  const order = [...r.lines.filter((l) => l.source !== "real"), ...r.lines.filter((l) => l.source === "real")];
  return h.div(
    [h.Class(`fic-ballot reveal ${order.length > 6 ? "many" : ""}`)],
    order.map((l, k) => {
      const i = g.ballot.findIndex((e) => e.id === l.id);
      const real = l.source === "real";
      const by = real ? "The real one!" : l.authors.length ? `${names(s, l.authors)}'s fake` : "From the box";
      return h.div([h.Class(`fic-line ${real ? "real" : ""}`), h.Style({ "--i": String(k) })], [
        letter(h, l.id, i),
        h.span([h.Class("txt")], [l.text]),
        h.span([h.Class("by")], [real ? icon(h, "check") : null, by]),
        h.span([h.Class("fic-voters")], l.voters.map((v) => av(h, s, v, "sm"))),
      ]);
    }),
  );
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "write": {
      const guessers = s.room.players.map((p) => p.id).filter((id) => !g.writers.includes(id));
      return [
        h.div([h.Class("fic-stage")], [
          h.p([h.Class("fic-round")], [`Word ${g.round} of ${g.rounds}`]),
          h.div([h.Class("fic-row")], [wordCard(h, g, "dropped"), timed(g) ? pie(h, clock(g), m.now, "big") : null]),
          h.h1([h.Class("headline")], ["What does it mean?"]),
          h.p([h.Class("subline")], ["Make up a meaning on your phone. Fool everyone!"]),
          whosIn(h, s.room, g.writers, g.wrote),
          guessers.length ? h.p([h.Class("subline fic-guessers")], [`Guessing only this word: ${guessers.length > 6 ? plural(guessers.length, "player") : names(s, guessers)}`]) : null,
        ]),
        [btn(h, "go", F({ a: "closeWrite" }), "Time's up", "check")],
        `${g.wrote.length} of ${g.writers.length} written`,
      ];
    }
    case "vote":
      return [
        h.div([h.Class("fic-stage")], [
          h.div([h.Class("fic-row")], [wordCard(h, g, "small"), timed(g) ? pie(h, clock(g), m.now) : null]),
          h.p([h.Class("subline")], ["Which one is real? Vote on your phone."]),
          ballotGrid(h, g),
          whosIn(h, s.room, g.voters, g.voted),
        ]),
        [btn(h, "go", F({ a: "closeVote" }), "Count the votes", "check")],
        `${g.voted.length} of ${g.voters.length} voted`,
      ];
    case "reveal": {
      const r = g.reveal!;
      return [
        h.div([h.Class("fic-result"), h.Style({ "--n": String(r.lines.length) })], [
          h.div([h.Class("fic-left")], [
            wordCard(h, g, "small"),
            revealGrid(h, s, g),
            r.knew.length ? h.p([h.Class("subline")], [`${names(s, r.knew)} knew it! +3`]) : null,
          ]),
          scoreboard(h, s, g, 10),
        ]),
        [btn(h, "go", F({ a: "next" }), g.round >= g.rounds ? "See who won" : "Next word", "play")],
        `Word ${g.round} of ${g.rounds}`,
      ];
    }
    case "gameOver": {
      const ws = g.winners.filter((id) => playerOf(s.room, id));
      return [
        h.div([h.Class("fic-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
            h.div([h.Class("big")], ws.length ? ws.slice(0, 4).map((id) => playerOf(s.room, id)?.avatar ?? "?") : ["📖"]),
            h.h1([], [ws.length > 1 ? `${names(s, ws)} tie!` : ws.length ? `${names(s, ws)} wins!` : "Good game!"]),
          ]),
          scoreboard(h, s, g, 10),
        ]),
        [btn(h, "go", F({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const writePhone = (m: Model, h: H, g: V): [Html[], Html[]] => {
  if (!g.me.writer)
    return [[wordCard(h, g, "on-phone"), say(h, "You're guessing this word", "Others are making up meanings. Get ready to spot the real one!")], []];
  if (g.me.fake !== null)
    return [
      [say(h, "Sent!", "Shh, don't tell anyone which one is yours."), h.div([h.Class("panel fic-mine")], [g.me.fake])],
      [btn(h, "plain block", F({ a: "takeBack" }), "Change it", "undo")],
    ];
  const text = m.inputs[KEY] ?? "";
  return [
    [
      wordCard(h, g, "on-phone"),
      timed(g) ? h.div([h.Class("turn-bar")], [pie(h, clock(g), m.now), say(h, "Make up what it means!")]) : say(h, "Make up what it means!"),
      g.me.boxFakes.length
        ? h.div([h.Class("fic-box")], [
            h.p([h.Class("count-note")], ["Or tap a silly one:"]),
            ...g.me.boxFakes.map((f) => h.button([h.Type("button"), h.Class("fic-pick"), h.OnClick(F({ a: "writeFake", text: f }))], [f])),
          ])
        : null,
    ],
    [
      h.form([h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: KEY, act: { t: "act", scope: "game", a: "writeFake", text: text.trim() } }))], [
        h.input([
          h.Id("fic-fake"), h.Class("field"), h.Value(text), h.OnInput((value) => Message.ChangedText({ key: KEY, value, max: MAX })),
          h.Placeholder(`It means…`), h.Maxlength(MAX), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Your made-up meaning"),
        ]),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!text.trim())], [icon(h, "check"), "That's my fake"]),
      ]),
    ],
  ];
};

const votePhone = (h: H, s: P.State, g: V): [Html[], Html[]] => {
  if (!g.me.canVote) return [[h.div([h.Class("big-pic in")], ["👀"]), say(h, "You can vote next word", "Watch the big screen!")], []];
  return [
    [
      say(h, "Which one is real?", g.me.vote ? `You picked ${g.me.vote}. Tap another to change.` : `${g.word.word}, ${kindLine(g.word.kind)}`),
      h.div(
        [h.Class("fic-votes")],
        g.ballot.map((e, i) => {
          const yours = g.me.mine.includes(e.id);
          return h.button(
            [h.Type("button"), h.Class(`${g.me.vote === e.id ? "on" : ""} ${yours ? "yours" : ""}`), h.Disabled(yours), h.OnClick(F({ a: "pickMeaning", id: e.id }))],
            [letter(h, e.id, i), h.span([h.Class("txt")], [e.text]), yours ? h.small([], ["yours"]) : null],
          );
        }),
      ),
    ],
    [],
  ];
};

const revealPhone = (h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const r = g.reveal!;
  const d = r.deltas[me.id] ?? 0;
  const myVote = r.lines.find((l) => l.voters.includes(me.id));
  const fooled = r.lines.filter((l) => l.authors.includes(me.id)).flatMap((l) => l.voters.filter((v) => v !== me.id));
  const head = r.knew.includes(me.id) ? "You knew it!" : myVote?.source === "real" ? "You found it!" : myVote ? "Fooled!" : d > 0 ? "Nice fake!" : "The real one:";
  const by = myVote && myVote.source !== "real" ? (myVote.authors.length ? `${names(s, myVote.authors)} got you.` : "The box got you.") : "";
  const brag = fooled.length ? `You fooled ${fooled.length > 3 ? plural(fooled.length, "player") : names(s, fooled)}.` : "";
  return [
    [
      say(h, d > 0 ? `${head} +${d}` : head, [by, brag].filter(Boolean).join(" ") || undefined, "h1"),
      wordCard(h, g, "on-phone"),
      h.p([h.Class("count-note")], [`You have ${plural(g.standings.find((x) => x.pid === me.id)?.score ?? 0, "point")}`]),
    ],
    [],
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "write": return writePhone(m, h, g);
    case "vote": return votePhone(h, s, g);
    case "reveal": return revealPhone(h, s, me, g);
    case "gameOver": {
      const row = g.standings.find((x) => x.pid === me.id);
      const won = g.winners.includes(me.id);
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "📖"]), say(h, won ? "You won!" : row ? `You came ${ordinal(row.place)}!` : "Good game!", plural(row?.score ?? 0, "point"), "h1")], []];
    }
  }
};

export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "write": return [btn(h, "go sm", F({ a: "closeWrite" }), "Time's up", "check")];
    case "vote": return [btn(h, "go sm", F({ a: "closeVote" }), "Count votes", "check")];
    case "reveal": return [btn(h, "go sm", F({ a: "next" }), g.round >= g.rounds ? "See who won" : "Next word", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", F({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Words", ["kids", "mix", "grown"], o.pack, set("pack"), (v) => (v === "kids" ? "Kids" : v === "grown" ? "Grown-ups" : "Mix")),
  seg(h, "Words to play", [3, 5, 8], o.rounds, set("rounds")),
  seg(h, "Seconds to write", [60, 90, 120, 0], o.writeSeconds, set("writeSeconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Most fakes", [6, 8, 10], o.maxFakes, set("maxFakes")),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** The TV reads the word, the ballot and the answer; phones buzz when there's something to do. */
export const wordLine = (word: string, kind: string) => `The word is: ${word}. It's ${kindLine(kind)}. Make up what it means!`;
export const meansLine = (word: string, meaning: string) => `${word} really means: ${meaning}.`;

const cues = (prev: V | null, g: V, { onTv }: { onTv: boolean }): Cue[] => {
  const changed = !prev || prev.phase !== g.phase || prev.round !== g.round;
  if (!changed) return [];
  if (!onTv) return g.phase === "write" || g.phase === "vote" ? [{ kind: "buzz", pattern: [120, 80, 120] }] : [];
  if (!g.readAloud) return [];
  switch (g.phase) {
    case "write": return [{ kind: "say", text: wordLine(g.word.word, g.word.kind) }];
    case "vote": return [{ kind: "say", text: `${g.word.word}. Is it: ${g.ballot.map((e) => `${e.id}. ${e.text}.`).join(" ")} Which one is real?` }];
    case "reveal": return g.reveal ? [{ kind: "say", text: meansLine(g.word.word, g.reveal.meaning) }] : [];
    default: return [];
  }
};

export const FictionaryUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["📖"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
