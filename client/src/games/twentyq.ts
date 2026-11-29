// Twenty Questions on the TV and phones. The TV runs the board: who's answering, which team asks
// next, and a 20-square track that fills in Yes / No / Sort of as questions are answered. The
// answerer's phone holds the secret and the answer buttons; everyone else just talks.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { TwentyQView } from "../../../src/games/twentyq/protocol";
import { G, Message, confirm, gameAct, roomAct, type Model } from "../main";
import { btn, confetti, giverTag, icon, phoneOver, pie, playerOf, say, seg, stage, teamOf, winnerCard, yesNo } from "../ui";
import type { Cue, GameUi, H } from "./types";

type V = TwentyQView;
type Answer = V["asked"][number]["answer"];


const CAT: Record<string, { emoji: string; hint: string; short: string }> = {
  animal: { emoji: "🐾", hint: "It's an animal", short: "Animal" },
  food: { emoji: "🍎", hint: "It's something to eat", short: "Food" },
  person: { emoji: "🧑", hint: "It's a person", short: "Person" },
  thing: { emoji: "📦", hint: "It's a thing", short: "Thing" },
  place: { emoji: "🗺️", hint: "It's a place", short: "Place" },
};

export const ANSWER: Record<Answer, { label: string; mark: string; say: string }> = {
  yes: { label: "Yes", mark: "✓", say: "Yes!" },
  no: { label: "No", mark: "✗", say: "No." },
  sortof: { label: "Sort of", mark: "~", say: "Sort of." },
  right: { label: "Got it!", mark: "★", say: "You got it!" },
};

const nextN = (g: V) => Math.min(g.opts.questions, g.asked.length + 1);
const last = (g: V) => g.asked[g.asked.length - 1];
/** The answerer said "that's not a yes/no question" and nobody has asked again yet. */
const nudging = (g: V) => g.nudgeAt !== null;
const hasClock = (g: V) => g.turnMs > 0;

/** The lobby piece: a question-mark token on a striped base. */
const piece = (h: H, size: string): Html =>
  h.div(
    [h.Class("tq-piece"), h.Style({ "--tq": size }), h.AriaHidden(true)],
    [
      h.svg(
        [h.ViewBox("0 0 200 200")],
        [
          h.circle([h.Cx("100"), h.Cy("100"), h.R("86"), h.Fill("#f6c63c"), h.Stroke("#3b2314"), h.StrokeWidth("9")]),
          h.circle([h.Cx("100"), h.Cy("100"), h.R("62"), h.Fill("#fff6df"), h.Stroke("#3b2314"), h.StrokeWidth("6")]),
          h.path([h.D("M76 80c0-16 11-26 25-26s25 9 25 23c0 18-24 19-24 38v4"), h.Fill("none"), h.Stroke("#e2572b"), h.StrokeWidth("15"), h.StrokeLinecap("round")]),
          h.circle([h.Cx("102"), h.Cy("143"), h.R("9"), h.Fill("#e2572b")]),
        ],
      ),
      h.span([h.Class("tq-20")], ["20"]),
    ],
  );

const catChip = (h: H, cat: string | null, cls = ""): Html => {
  const c = cat ? CAT[cat] : undefined;
  return c ? h.div([h.Class(`cat ${cls}`)], [h.span([h.Class("glyph")], [c.emoji]), c.hint]) : null;
};

/** The 20-square track: one square per question, marked with its answer; the pawn waits on the next one. */
const track = (h: H, room: P.RoomView, g: V, cls = ""): Html =>
  h.div(
    [h.Class(`tq-track ${cls}`), h.Style({ "--cols": String(Math.min(10, g.opts.questions)) }), h.Role("img"), h.AriaLabel(`${g.asked.length} of ${g.opts.questions} questions asked`)],
    Array.from({ length: g.opts.questions }, (_, k) => {
      const a = g.asked[k];
      const here = !a && k === g.asked.length && g.phase === "ask";
      return h.span(
        [h.Class(`sq ${a ? `on ${a.answer}` : ""} ${here ? "here" : ""}`), h.Style(a ? { "--team": teamOf(room, a.team).color } : {})],
        a ? [h.b([], [ANSWER[a.answer].mark])] : here ? [h.i([h.Class("pawn")], [])] : [h.small([], [String(k + 1)])],
      );
    }),
  );

const askBanner = (h: H, room: P.RoomView, g: V, n = nextN(g)): Html => {
  const t = teamOf(room, g.askingTeam);
  return h.div([h.Class("tq-ask"), h.Style({ "--team": t.color })], [h.span([h.Class("em")], [t.emoji]), h.b([], [t.name]), `ask question ${n}!`]);
};

/** The last answer, big. Keyed by question number so it pops in again on every new answer. */
const bigAnswer = (h: H, a: V["asked"][number], small = false): Html =>
  h.div([h.Key(`a${a.n}`), h.Class(`tq-said ${a.answer} ${small ? "sm" : ""}`)], [h.small([], [`Q${a.n}`]), ANSWER[a.answer].label]);

const secretCard = (h: H, t: NonNullable<V["secret"]>, cls = ""): Html =>
  h.div([h.Class(`secret tq-secret ${cls}`)], [h.div([h.Class("pic")], [t.emoji]), h.div([h.Class("word")], [t.word]), CAT[t.cat] ? h.small([], [CAT[t.cat].short]) : null]);

const outcomeLine = (room: P.RoomView, g: V): [string, string] => {
  const o = g.outcome;
  const ans = teamOf(room, g.answerTeam);
  if (!o) return ["", ""];
  switch (o.kind) {
    case "guessed": {
      const t = teamOf(room, o.team);
      return [`${t.name} got it!`, `On question ${o.n}. +${o.points} ${o.points === 1 ? "point" : "points"}${o.points > 1 ? " for a quick guess" : ""}.`];
    }
    case "stumped": {
      const why = o.why === "time" ? "Time's up!" : o.why === "gaveUp" ? "They gave up!" : "Out of questions!";
      return [why, o.points ? `Nobody got it. +1 for ${ans.name}.` : "Nobody got it."];
    }
    case "left":
      return ["Round over", "The answerer left."];
  }
};

// ---------- TV ----------

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const r = s.room;
  const answerer = playerOf(r, g.answerer);
  const giver = { totals: g.totals, teamTurn: g.answerTeam, giver: g.answerer };
  switch (g.phase) {
    case "pick":
      return [
        stage(h, r, { totals: g.totals, teamTurn: g.answerTeam }, [
          giverTag(h, r, giver, "big in"),
          h.h1([h.Class("headline")], [answerer && !answerer.connected ? "Their phone is asleep" : "is picking something secret"]),
          h.p([h.Class("subline")], ["Get ready to ask yes or no questions. Is it big? Does it fly? Can you eat it?"]),
        ], true),
        [btn(h, "plain", G({ a: "skipAnswerer" }), "Skip player", "skip")],
        "",
      ];
    case "ask": {
      const a = last(g);
      return [
        stage(h, r, g, [
          h.div([h.Class("tq-top")], [giverTag(h, r, giver), catChip(h, g.cat, "big"), hasClock(g) ? pie(h, g, m.now, "tq-pie") : null]),
          h.div([h.Class("tq-now")], [
            a ? bigAnswer(h, a) : null,
            nudging(g) ? h.div([h.Key(`n${g.nudgeAt}`), h.Class("tq-nudge")], ["Yes or no questions only!"]) : askBanner(h, r, g),
          ]),
          track(h, r, g, "tv"),
        ], true),
        [
          hasClock(g) ? btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause") : null,
          h.button([h.Class("btn stop"), h.Type("button"), h.OnClick(confirm("giveUp", gameAct({ a: "giveUp" })))], [icon(h, "stop"), m.armed === "giveUp" ? "Tap again" : "We give up"]),
        ],
        `Only ${answerer?.name ?? "the answerer"} knows the secret.`,
      ];
    }
    case "reveal": {
      const [big, small] = outcomeLine(r, g);
      return [
        stage(h, r, { totals: g.totals, teamTurn: g.answerTeam }, [
          h.p([h.Class("subline")], [`${answerer?.name ?? "They"} was thinking of…`]),
          g.secret ? secretCard(h, g.secret, "tv in") : null,
          h.h1([h.Class("headline")], [big]),
          h.p([h.Class("subline")], [small]),
        ], false),
        [btn(h, "go", G({ a: "next" }), g.finalRound ? "See who won" : "Next round", "play")],
        "",
      ];
    }
    case "gameOver":
      return [
        h.div([h.Class("over")], [confetti(h, r), stage(h, r, g, [winnerCard(h, r, g.totals)], false)]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
  }
};

const DECK_LABEL: Record<string, string> = { mix: "🎲 Mix", animal: "🐾 Animals", food: "🍎 Food", person: "🧑 People", thing: "📦 Things", place: "🗺️ Places" };

const lobbyOpts = (h: H, o: P.Opts, opt: (key: string) => (v: P.Opts[string]) => Message): Html[] => [
  seg(h, "Questions", [10, 15, 20], o.questions, opt("questions")),
  seg(h, "Clock", [0, 3, 5, 8], o.minutes, opt("minutes"), (v) => (v ? `${v} min` : "Off")),
  seg(h, "Rounds each team", [1, 2, 3], o.rounds, opt("rounds")),
  seg(h, "Things", ["mix", "animal", "food", "person", "thing", "place"], o.deck, opt("deck"), (v) => DECK_LABEL[String(v)] ?? String(v)),
  seg(h, "Say the category", [true, false], o.hint, opt("hint"), yesNo),
  seg(h, "Write your own", [true, false], o.ownThings, opt("ownThings"), yesNo),
  seg(h, "Read answers aloud", [true, false], o.readAloud, opt("readAloud"), yesNo),
];

// ---------- PHONE ----------

const writeOwn = (m: Model, h: H): Html => {
  const word = m.inputs.tqword ?? "";
  const cat = m.inputs.tqcat ?? "";
  const ok = word.trim() !== "" && cat !== "";
  return h.details([h.Class("tq-own")], [
    h.summary([], ["✏️ Or write your own"]),
    h.form(
      [h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: "tqword", act: gameAct({ a: "tqWrite", word: word.trim(), cat }) }))],
      [
        h.input([
          h.Id("tq-word"), h.Class("field"), h.Value(word), h.OnInput((value) => Message.ChangedText({ key: "tqword", value, max: 30 })),
          h.Placeholder("Grandma's car"), h.Maxlength(30), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Your secret thing"),
        ]),
        h.div(
          [h.Class("tq-cats"), h.Role("radiogroup"), h.AriaLabel("What is it?")],
          Object.entries(CAT).map(([id, c]) =>
            h.button([h.Type("button"), h.Class(cat === id ? "on" : ""), h.Role("radio"), h.AriaChecked(cat === id), h.OnClick(Message.ChangedText({ key: "tqcat", value: id, max: 10 }))], [h.span([], [c.emoji]), c.short]),
          ),
        ),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!ok)], [icon(h, "check"), "That's my secret"]),
      ],
    ),
  ]);
};

const answerPad = (m: Model, h: H, g: V): Html[] => [
  h.div([h.Class("tq-pad")], [
    h.button([h.Class("btn tq-yes"), h.Type("button"), h.OnClick(G({ a: "tqAnswer", answer: "yes" })), h.Disabled(g.pausedLeft !== null)], [icon(h, "check"), "Yes"]),
    h.button([h.Class("btn tq-no"), h.Type("button"), h.OnClick(G({ a: "tqAnswer", answer: "no" })), h.Disabled(g.pausedLeft !== null)], [icon(h, "x"), "No"]),
    h.button([h.Class("btn tq-sortof"), h.Type("button"), h.OnClick(G({ a: "tqAnswer", answer: "sortof" })), h.Disabled(g.pausedLeft !== null)], ["〰️ Sort of"]),
    h.button([h.Class("btn tq-right"), h.Type("button"), h.OnClick(G({ a: "tqAnswer", answer: "right" })), h.Disabled(g.pausedLeft !== null)], [icon(h, "star"), "They got it!"]),
  ]),
  h.div([h.Class("row2")], [
    btn(h, "ghost-ink sm", G({ a: "nudge" }), "Not yes/no", "talk"),
    btn(h, "ghost-ink sm", G({ a: "undo" }), "Oops, undo", "undo", g.asked.length === 0),
  ]),
];

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const r = s.room;
  const answerer = playerOf(r, g.answerer);
  switch (g.phase) {
    case "pick":
      if (g.isAnswerer)
        return [
          [
            say(h, "You're the answerer!", "Pick something secret. Don't show anyone!", "h1"),
            h.div(
              [h.Class("tq-choices"), h.Role("group"), h.AriaLabel("Pick your secret")],
              g.choices.map((c) =>
                h.button([h.Key(c.id), h.Type("button"), h.Class("tq-choice pulled"), h.OnClick(G({ a: "tqChoose", thing: c.id })), h.AriaLabel(c.word)], [
                  h.span([h.Class("pic")], [c.emoji]), h.span([h.Class("w")], [c.word]),
                ]),
              ),
            ),
            btn(h, "plain sm block", G({ a: "swap" }), "Show me others", "shuffle"),
            g.opts.ownThings ? writeOwn(m, h) : null,
          ],
          [],
        ];
      return [
        [
          h.div([h.Class("big-pic"), h.Style({ "--team": teamOf(r, g.answerTeam).color })], [answerer?.avatar ?? "?"]),
          say(h, `${answerer?.name ?? "Someone"} is picking a secret`, me.team === g.answerTeam ? "You're on their team. Listen and cheer!" : "Think of a good first question!"),
        ],
        [],
      ];
    case "ask": {
      if (g.isAnswerer)
        return [
          [
            g.secret ? secretCard(h, g.secret, "mine") : null,
            h.div([h.Class("tq-who")], [hasClock(g) ? pie(h, g, m.now, "tq-pie sm") : null, askBanner(h, r, g)]),
            h.p([h.Class("count-note")], ["Listen to the question, then tap the answer."]),
          ],
          answerPad(m, h, g),
        ];
      const a = last(g);
      const mine = me.team === g.askingTeam;
      return [
        [
          catChip(h, g.cat, "center"),
          a ? h.div([h.Class("tq-now")], [bigAnswer(h, a, true)]) : null,
          nudging(g) ? h.div([h.Key(`n${g.nudgeAt}`), h.Class("tq-nudge sm")], ["Yes or no questions only!"]) : say(h, mine ? "Your team's turn!" : `${teamOf(r, g.askingTeam).name} are asking`, mine ? `Ask ${answerer?.name ?? "them"} a yes or no question out loud.` : "Listen to the answers."),
          track(h, r, g, "phone"),
        ],
        [],
      ];
    }
    case "reveal": {
      const [big, small] = outcomeLine(r, g);
      return [
        [g.secret ? secretCard(h, g.secret, "in") : null, say(h, big, small, "h1")],
        g.isAnswerer ? [btn(h, "go xl block", G({ a: "next" }), g.finalRound ? "See who won" : "Next round", "play")] : [],
      ];
    }
    case "gameOver":
      return [phoneOver(h, r, me, g.totals), []];
  }
};

const helper = (m: Model, h: H, _s: P.State, g: V): Html[] => {
  switch (g.phase) {
    case "pick":
      return [btn(h, "plain sm", G({ a: "skipAnswerer" }), "Skip player", "skip")];
    case "ask":
      return [
        hasClock(g) ? btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause") : null,
        g.isAnswerer ? null : h.button([h.Class("btn stop sm"), h.Type("button"), h.OnClick(confirm("giveUp", gameAct({ a: "giveUp" })))], [icon(h, "stop"), m.armed === "giveUp" ? "Tap again" : "Give up"]),
      ];
    case "reveal":
      return g.isAnswerer ? [] : [btn(h, "go sm", G({ a: "next" }), g.finalRound ? "See who won" : "Next round", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

// ---------- sounds and buzzes ----------

const beep = (freq: number, dur: number, wave: OscillatorType = "sine", vol = 0.25): Cue => ({ kind: "beep", freq, dur, wave, vol });
const ANSWER_BEEPS: Record<Answer, Cue[]> = {
  yes: [beep(660, 0.1), beep(990, 0.14)],
  no: [beep(260, 0.25, "triangle")],
  sortof: [beep(520, 0.1, "triangle"), beep(440, 0.12, "triangle")],
  right: [beep(660, 0.1), beep(880, 0.1), beep(1320, 0.3)],
};

const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const out: Cue[] = [];
  if (!prev) return out;
  const a = last(g);
  if (onTv && a && g.asked.length > prev.asked.length) {
    out.push(...ANSWER_BEEPS[a.answer]);
    if (g.opts.readAloud) out.push({ kind: "say", text: ANSWER[a.answer].say });
  }
  if (onTv && g.phase === "reveal" && prev.phase === "ask" && g.outcome?.kind === "stumped") out.push(beep(180, 0.6, "sawtooth", 0.3));
  if (me && g.phase === "pick" && g.answerer === me.id && (prev.answerer !== me.id || prev.phase !== "pick")) out.push({ kind: "buzz", pattern: [100, 60, 100, 60, 300] });
  if (me && g.phase === "ask" && g.askingTeam === me.team && !g.isAnswerer && (prev.askingTeam !== me.team || prev.phase !== "ask")) out.push({ kind: "buzz", pattern: [50] });
  return out;
};

export const TwentyQUi: GameUi<V> = { piece, lobbyOpts, tv, phone, helper, cues };
