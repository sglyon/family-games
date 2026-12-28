// Buzzer Trivia screens: the TV (question cards per level, buzz-in board, podium) and the
// phone (level picker, question writer, answer pad).
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import type { TriviaAct, TriviaView } from "../../../../src/games/trivia/schema";
import { Message, confirm, roomAct, type Model } from "../../main";
import type { Cue, GameUi } from "../types";
import { btn, icon, ordinal, playerOf, seg, teamOf, yesNo } from "../../ui";

type H = HtmlBuilder<Message>;
type Tier = TriviaView["levels"][number]["id"];
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const actOf = (x: DistOmit<TriviaAct, "t" | "scope">) => ({ t: "act", scope: "game", ...x }) as TriviaAct;
export const T = (x: DistOmit<TriviaAct, "t" | "scope">) => Message.ClickedGameAct({ act: actOf(x) });

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Answer pips: color plus shape, so a pre-reader can say "the orange circle".
const PIPS = [
  { cls: "p0", name: "circle", d: "M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z" },
  { cls: "p1", name: "triangle", d: "M12 3.8l8.6 15.4H3.4z" },
  { cls: "p2", name: "square", d: "M5 5h14v14H5z" },
  { cls: "p3", name: "diamond", d: "M12 2.8l9.2 9.2-9.2 9.2-9.2-9.2z" },
] as const;
const pip = (h: H, i: number): Html =>
  h.span([h.Class(`pip ${PIPS[i % 4].cls}`), h.AriaHidden(true)], [h.svg([h.ViewBox("0 0 24 24")], [h.path([h.D(PIPS[i % 4].d)])])]);

const levelOf = (g: TriviaView, t: Tier) => g.levels.find((l) => l.id === t)!;

/** The clock for a level: the board-game spinner, wedge shrinking toward the deadline. */
const clock = (h: H, g: TriviaView, now: number, tier: Tier | "all", cls = ""): Html => {
  const end = tier === "all" ? Math.max(...g.levels.filter((l) => Object.values(g.playerLevels).includes(l.id)).map((l) => g.deadlines[l.id]), g.deadlines.grown) : g.deadlines[tier];
  const total = Math.max(1, end - g.openedAt);
  const left = g.phase === "question" ? Math.max(0, end - now) : 0;
  const secs = Math.ceil(left / 1000);
  const low = g.phase === "question" && secs <= 5;
  return h.div(
    [h.Class(`spinner ${cls} ${low ? "low" : ""}`), h.Style({ "--frac": (left / total).toFixed(4) }), h.Role("timer"), h.AriaLabel(`${secs} seconds left`)],
    [h.span([h.Class("wedge")], []), h.span([h.Class("ticks")], []), h.span([h.Class("arrow")], []), h.span([h.Class("hub")], [g.phase === "question" ? String(secs) : icon(h, "check")])],
  );
};

const av = (h: H, room: P.RoomView, pid: string, cls = ""): Html => {
  const p = playerOf(room, pid);
  return h.span([h.Class(`tav ${cls}`), h.Style({ "--team": teamOf(room, p?.team ?? null).color }), h.Title(p?.name ?? "")], [p?.avatar ?? "❔"]);
};

const catChip = (h: H, g: TriviaView, room: P.RoomView): Html => {
  const s = g.slot;
  if (!s) return null;
  const author = s.author ? playerOf(room, s.author) : null;
  return h.div(
    [h.Class(`cat-chip ${s.kind}`)],
    s.kind === "family"
      ? [h.span([h.Class("em")], ["🏠"]), "Family question", author ? h.small([], [`from ${author.avatar} ${author.name}`]) : null]
      : [h.span([h.Class("em")], [s.cat?.emoji ?? "❓"]), s.cat?.name ?? "Trivia"],
  );
};

const qnum = (h: H, g: TriviaView): Html =>
  h.div([h.Class("qnum"), h.AriaLabel(`Question ${g.idx + 1} of ${g.total}`)], [h.b([], [String(g.idx + 1)]), h.small([], [`of ${g.total}`])]);

// ---------- TV ----------

type Card = NonNullable<TriviaView["slot"]>["cards"][number];

/** Seconds left for one level, as a small badge on its card's tab. */
const secsBadge = (h: H, g: TriviaView, now: number, tier: Tier): Html => {
  const secs = Math.ceil(Math.max(0, g.deadlines[tier] - now) / 1000);
  return h.span([h.Class(`secs ${secs <= 5 ? "low" : ""}`), h.AriaLabel(`${secs} seconds left`)], [String(secs)]);
};

const tvCard = (h: H, g: TriviaView, room: P.RoomView, c: Card, now: number, single: boolean): Html => {
  const lv = c.tiers.length === 1 ? levelOf(g, c.tiers[0]) : null;
  const revealed = c.correct !== null;
  const pickers = (i: number) =>
    revealed
      ? Object.entries(g.outcomes)
          .filter(([pid, o]) => o.choice === i && (lv === null || g.playerLevels[pid] === lv.id))
          .map(([pid]) => av(h, room, pid, "sm"))
      : [];
  return h.div(
    [h.Class(`panel qcard ${single ? "single" : ""} ${revealed ? "revealed" : ""} in`), h.Key(`${g.idx}-${c.tiers.join("")}`)],
    [
      lv
        ? h.div([h.Class(`qtab lv-${lv.id}`)], [h.span([], [lv.emoji]), lv.name, g.phase === "question" && !single ? secsBadge(h, g, now, lv.id) : null])
        : h.div([h.Class("qtab lv-all")], [h.span([], ["👪"]), "Everyone"]),
      h.div([h.Class("qbody")], [h.span([h.Class("qpic")], [c.pic]), h.p([h.Class("qtext")], [c.text])]),
      h.ol(
        [h.Class("qchoices")],
        c.choices.map((ch, i) =>
          h.li(
            [h.Class(`${revealed ? (i === c.correct ? "right" : "wrong") : ""}`)],
            [pip(h, i), ch.pic ? h.span([h.Class("cpic")], [ch.pic]) : null, h.span([h.Class("ctext")], [ch.text]), revealed && i === c.correct ? icon(h, "check") : null, h.span([h.Class("pickers")], pickers(i))],
          ),
        ),
      ),
    ],
  );
};

const buzzBoard = (h: H, g: TriviaView, room: P.RoomView): Html => {
  const answering = room.players.filter((p) => g.playerLevels[p.id] && p.id !== g.slot?.author);
  const inSet = new Set(g.answered);
  return h.div(
    [h.Class("buzzboard"), h.AriaLabel(`${g.answered.length} of ${answering.length} locked in`)],
    [
      h.span([h.Class("lbl")], [icon(h, "check"), `${g.answered.length} of ${answering.length} locked in`]),
      h.div(
        [h.Class("buzzers")],
        answering.map((p) => h.span([h.Key(p.id), h.Class(`bz ${inSet.has(p.id) ? "on" : ""} ${p.connected ? "" : "asleep"}`)], [av(h, room, p.id), h.small([], [p.name])])),
      ),
    ],
  );
};

const track = (h: H, g: TriviaView, room: P.RoomView, limit: number): Html => {
  const top = g.standings.slice(0, limit);
  const max = Math.max(1, ...g.standings.map((s) => s.score));
  return h.div(
    [h.Class("panel ladder")],
    top.map((s) => {
      const p = playerOf(room, s.pid);
      const o = g.outcomes[s.pid];
      return h.div(
        [h.Key(s.pid), h.Class("rung"), h.Style({ "--team": teamOf(room, p?.team ?? null).color, "--w": (s.score / max).toFixed(3) })],
        [
          h.span([h.Class("place")], [String(s.place)]),
          av(h, room, s.pid),
          h.span([h.Class("nm")], [p?.name ?? "?", g.playerLevels[s.pid] ? h.small([], [levelOf(g, g.playerLevels[s.pid]).emoji]) : null]),
          h.span([h.Class("bar")], [h.i([], [])]),
          o && o.points > 0 && g.phase === "reveal" ? h.span([h.Class("gain")], [`+${o.points}`, o.first ? " ⚡" : ""]) : h.span([h.Class("gain")], []),
          h.b([h.Class("pts")], [s.score.toLocaleString()]),
        ],
      );
    }),
  );
};

const teamRow = (h: H, g: TriviaView, room: P.RoomView): Html =>
  g.opts.teams
    ? h.div(
        [h.Class("team-totals")],
        room.teams.map((t, i) => h.span([h.Class("pill"), h.Style({ "--team": t.color })], [h.span([], [t.emoji]), `${t.name} ${(g.teamTotals[i] ?? 0).toLocaleString()}`])),
      )
    : null;

const podium = (h: H, g: TriviaView, room: P.RoomView): Html => {
  const top = g.standings.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return h.div(
    [h.Class("podium")],
    order.map((s) => {
      const p = playerOf(room, s.pid);
      return h.div(
        [h.Class(`step place-${s.place}`), h.Style({ "--team": teamOf(room, p?.team ?? null).color })],
        [
          h.span([h.Class("who")], [h.span([h.Class("big-av")], [p?.avatar ?? "❔"]), h.b([], [p?.name ?? "?"]), h.small([], [`${s.score.toLocaleString()} pts`])]),
          h.span([h.Class("block")], [s.place === 1 ? "🏆" : String(s.place)]),
        ],
      );
    }),
  );
};

export const tvTrivia = (m: Model, h: H, s: P.State, g: TriviaView): [Html, Html[], string] => {
  const r = s.room;
  switch (g.phase) {
    case "setup": {
      const waiting = r.players.filter((p) => !g.playerLevels[p.id]);
      return [
        h.div(
          [h.Class("trivia-setup")],
          [
            h.div([h.Class("tr-head")], [h.span([h.Class("bell")], ["🛎️"]), h.h1([h.Class("headline")], ["Buzzer Trivia"])]),
            h.p([h.Class("subline")], ["On your phone: pick your level. Everyone gets their own questions, so anyone can win."]),
            h.div(
              [h.Class("levels")],
              g.levels.map((l) => {
                const ps = r.players.filter((p) => g.playerLevels[p.id] === l.id);
                return h.div(
                  [h.Class(`panel level-sheet lv-${l.id}`)],
                  [
                    h.h3([], [h.span([h.Class("badge")], [l.emoji]), l.name, h.small([], [l.ages])]),
                    ps.length ? h.div([h.Class("avs")], ps.map((p) => h.span([h.Class("who in")], [av(h, r, p.id), p.name, g.customBy[p.id] ? h.span([h.Class("wrote"), h.AriaLabel(`wrote ${g.customBy[p.id]}`)], ["✍️"]) : null]))) : h.p([h.Class("empty")], ["Nobody yet"]),
                  ],
                );
              }),
            ),
            h.div(
              [h.Class("setup-foot")],
              [
                waiting.length ? h.span([h.Class("still")], ["Still picking: ", ...waiting.map((p) => av(h, r, p.id, "sm"))]) : h.span([h.Class("still")], ["Everyone's ready!"]),
                h.span([h.Class("panel mailbox")], ["📮 ", h.b([], [String(g.customCount)]), ` family ${g.customCount === 1 ? "question" : "questions"}`]),
              ],
            ),
          ],
        ),
        [btn(h, "go", T({ a: "beginQuiz" }), `Start · ${plural(g.opts.questions + g.customCount, "question")}`, "play", Object.keys(g.playerLevels).length === 0)],
        "Phones can add their own family questions now.",
      ];
    }
    case "question":
    case "reveal": {
      const cards = g.slot?.cards ?? [];
      const single = cards.length === 1;
      const last = g.idx + 1 >= g.total;
      return [
        h.div(
          [h.Class(`trivia-q ${g.phase}`)],
          [
            h.div([h.Class("q-top")], [qnum(h, g), catChip(h, g, r), g.phase === "question" && single ? clock(h, g, m.now, "all", "q-clock") : null]),
            h.div([h.Class(`qcards n${cards.length}`)], cards.map((c) => tvCard(h, g, r, c, m.now, single))),
            g.phase === "question" ? buzzBoard(h, g, r) : h.div([h.Class("reveal-row")], [track(h, g, r, 6), teamRow(h, g, r)]),
          ],
        ),
        g.phase === "question"
          ? [btn(h, "plain", T({ a: "closeQuestion" }), "Stop the clock", "stop")]
          : [btn(h, "go", T({ a: "nextQuestion" }), last ? "Final scores" : "Next question", "play")],
        "",
      ];
    }
    case "final":
      return [
        h.div(
          [h.Class("trivia-final")],
          [
            confettiBits(h, r),
            h.h1([h.Class("headline")], ["Final scores!"]),
            podium(h, g, r),
            teamRow(h, g, r),
            g.standings.length > 3 ? track(h, { ...g, standings: g.standings.slice(3) }, r, 12) : null,
          ],
        ),
        [btn(h, "plain", T({ a: "quizSetup" }), "Add questions", "plus"), btn(h, "go", T({ a: "quizAgain" }), "Play again", "undo")],
        "Play again deals new questions.",
      ];
  }
};

const confettiBits = (h: H, room: P.RoomView): Html =>
  h.div(
    [h.Class("confetti"), h.AriaHidden(true)],
    Array.from({ length: 30 }, (_, k) =>
      h.i([h.Style({ left: `${(k * 37) % 100}%`, background: ["#e2572b", "#f29a24", "#f6c63c", "#2f8f83", "#a14a8c"][k % 5], "animation-duration": `${4 + ((k * 13) % 5)}s`, "animation-delay": `${-((k * 7) % 6)}s` })], []),
    ),
  );

// ---------- PHONE ----------

const levelPicker = (h: H, g: TriviaView, current: Tier | null): Html[] => [
  h.div([h.Class("say")], [h.h1([], ["Who's playing?"]), h.p([], ["Pick your level"])]),
  h.div(
    [h.Class("level-pick"), h.Role("radiogroup"), h.AriaLabel("Your level")],
    g.levels.map((l) =>
      h.button(
        [h.Type("button"), h.Class(`lvbtn lv-${l.id} ${current === l.id ? "on" : ""}`), h.Role("radio"), h.AriaChecked(current === l.id), h.OnClick(T({ a: "pickLevel", tier: l.id }))],
        [h.span([h.Class("em")], [l.emoji]), h.span([], [h.b([], [l.name]), h.small([], [l.ages])])],
      ),
    ),
  ),
];

// The question being written lives in the shared text inputs, under a key that changes
// whenever this player's list of questions changes: once a question is accepted, the next
// draft starts empty (and closed) without any game-specific client state.
const draftKey = (g: TriviaView) => `tq.${g.myCustom.map((c) => c.id).join(".")}`;
interface Draft { open: boolean; kind: "who" | "quiz"; text: string; answer: string; wrong: string[] }
const draftOf = (m: Model, g: TriviaView): Draft => {
  const k = draftKey(g);
  const v = (f: string) => m.inputs[`${k}.${f}`] ?? "";
  return { open: v("open") === "1", kind: v("kind") === "quiz" ? "quiz" : "who", text: v("text"), answer: v("answer"), wrong: [v("w0"), v("w1"), v("w2")] };
};
const setDraft = (g: TriviaView, field: string, value: string, max = 120) => Message.ChangedText({ key: `${draftKey(g)}.${field}`, value, max });
const levelKey = (g: TriviaView) => `tq.level.${g.myLevel ?? ""}`;

const draftForm = (m: Model, h: H, s: P.State, g: TriviaView): Html[] => {
  const d = draftOf(m, g);
  const set = (field: string) => (value: string) => setDraft(g, field, value, field === "text" ? 120 : 40);
  const others = s.room.players;
  const ready = d.text.trim().length >= 3 && (d.kind === "who" ? d.answer !== "" : d.answer.trim() !== "" && d.wrong.some((w) => w.trim()));
  return [
    h.div([h.Class("say")], [h.h2([], ["Write a question"])]),
    h.div(
      [h.Class("seg kind-seg"), h.Role("radiogroup"), h.AriaLabel("Kind of question")],
      ([["who", "Who in the family?"], ["quiz", "Quiz question"]] as const).map(([k, label]) =>
        h.button([h.Type("button"), h.Class(d.kind === k ? "on" : ""), h.Role("radio"), h.AriaChecked(d.kind === k), h.OnClick(setDraft(g, "kind", k))], [label]),
      ),
    ),
    h.form(
      [
        h.Class("draft"),
        h.OnSubmit(
          Message.SubmittedText({
            key: `${draftKey(g)}.text`,
            act: actOf({ a: "addQuestion", kind: d.kind, text: d.text, answer: d.answer, wrong: d.kind === "quiz" ? d.wrong.filter((w) => w.trim()) : [] }),
          }),
        ),
      ],
      [
        h.input([h.Class("field"), h.Value(d.text), h.OnInput(set("text")), h.Maxlength(120), h.Placeholder(d.kind === "who" ? "Who snores the loudest?" : "What was Grandpa's first car?"), h.AriaLabel("Your question"), h.Autocomplete("off")]),
        d.kind === "who"
          ? h.div(
              [h.Class("who-pick"), h.Role("radiogroup"), h.AriaLabel("The answer")],
              [
                h.small([], ["Tap the answer:"]),
                ...others.map((p) =>
                  h.button([h.Type("button"), h.Class(d.answer === p.id ? "on" : ""), h.Role("radio"), h.AriaChecked(d.answer === p.id), h.OnClick(setDraft(g, "answer", p.id))], [h.span([], [p.avatar]), p.name]),
                ),
              ],
            )
          : h.div(
              [h.Class("quiz-fields")],
              [
                h.input([h.Class("field right"), h.Value(d.answer), h.OnInput(set("answer")), h.Maxlength(40), h.Placeholder("The right answer"), h.AriaLabel("The right answer"), h.Autocomplete("off")]),
                ...d.wrong.map((w, i) => h.input([h.Class("field wrongf"), h.Value(w), h.OnInput(set(`w${i}`)), h.Maxlength(40), h.Placeholder(i === 0 ? "A wrong answer" : "Another wrong one (optional)"), h.AriaLabel(`Wrong answer ${i + 1}`), h.Autocomplete("off")])),
              ],
            ),
        h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!ready)], [icon(h, "plus"), "Add it"]),
      ],
    ),
  ];
};

const answerPad = (h: H, g: TriviaView, card: Card, kid: boolean): Html =>
  h.div(
    [h.Class(`pad ${kid ? "kid" : ""} ${card.choices.some((c) => c.text.length > 18) ? "long" : ""}`)],
    card.choices.map((c, i) => {
      const mine = g.myAnswer === i;
      const state = card.correct !== null ? (i === card.correct ? "right" : mine ? "wrong" : "off") : g.myAnswer !== null ? (mine ? "mine" : "off") : "";
      return h.button(
        [h.Type("button"), h.Class(`ans a${i} ${state}`), h.Disabled(g.myAnswer !== null || g.phase !== "question"), h.OnClick(T({ a: "lockIn", choice: i })), h.AriaLabel(`${PIPS[i].name}: ${c.text}`)],
        [pip(h, i), c.pic ? h.span([h.Class("cpic")], [c.pic]) : null, h.span([h.Class("ctext")], [c.text])],
      );
    }),
  );

export const phoneTrivia = (m: Model, h: H, s: P.State, me: P.PlayerView, g: TriviaView): [Html[], Html[]] => {
  const lv = g.myLevel ? levelOf(g, g.myLevel) : null;
  if (!lv) return [levelPicker(h, g, null), []];
  const mine = g.standings.find((x) => x.pid === me.id);
  switch (g.phase) {
    case "setup":
    case "final": {
      if (draftOf(m, g).open) return [draftForm(m, h, s, g), [btn(h, "ghost-ink block", setDraft(g, "open", ""), "Cancel", "x")]];
      if (m.inputs[levelKey(g)] === "1") return [levelPicker(h, g, lv.id), [btn(h, "plain block", Message.ChangedText({ key: levelKey(g), value: "", max: 1 }), "Done", "check")]];
      const canWrite = g.myCustom.length < g.maxCustomEach;
      const top: Html[] =
        g.phase === "final" && mine
          ? [h.div([h.Class("big-pic medal in")], [mine.place === 1 ? "🏆" : mine.place === 2 ? "🥈" : mine.place === 3 ? "🥉" : "👏"]), h.div([h.Class("say")], [h.h1([], [`${ordinal(mine.place)} place!`]), h.p([], [`${mine.score.toLocaleString()} points`])])]
          : [h.div([h.Class(`big-pic lv-pic lv-${lv.id} in`)], [lv.emoji]), h.div([h.Class("say")], [h.h1([], ["You're in!"]), h.p([], [`${lv.name} questions for you. Look at the big screen.`])])];
      return [
        [
          ...top,
          g.myCustom.length
            ? h.div(
                [h.Class("myqs")],
                g.myCustom.map((c) => h.div([h.Class("slip myq")], [h.span([], [c.kind === "who" ? "🏠" : "💬"]), h.span([h.Class("t")], [c.text, h.small([], [c.answer])]), h.button([h.Type("button"), h.Class("x"), h.OnClick(T({ a: "removeQuestion", id: c.id })), h.AriaLabel(`Remove ${c.text}`)], [icon(h, "x")])])),
              )
            : null,
        ],
        [
          canWrite ? btn(h, "plain block", setDraft(g, "open", "1"), g.myCustom.length ? "Write another question" : "Write a family question", "plus") : null,
          btn(h, "ghost-ink block", Message.ChangedText({ key: levelKey(g), value: "1", max: 1 }), `Level: ${lv.emoji} ${lv.name}`, "swap"),
        ],
      ];
    }
    case "question": {
      const card = g.slot?.cards[0];
      if (!g.canAnswer || !card)
        return [[h.div([h.Class("big-pic in")], ["🤫"]), h.div([h.Class("say")], [h.h1([], ["This one's yours!"]), h.p([], ["Watch everyone try to guess it."])])], []];
      const kid = lv.id === "little";
      return [
        [
          h.div([h.Class("q-bar")], [clock(h, g, m.now, lv.id), h.div([h.Class("q-meta")], [h.b([], [`Question ${g.idx + 1} of ${g.total}`]), h.small([], [g.slot?.kind === "family" ? "🏠 Family question" : `${g.slot?.cat?.emoji ?? ""} ${g.slot?.cat?.name ?? ""}`])])]),
          h.div(
            [h.Class(`panel phone-q ${kid ? "kid" : ""}`)],
            [
              h.span([h.Class("qpic")], [card.pic]),
              h.p([h.Class("qtext")], [card.text]),
              h.button([h.Type("button"), h.Class("speak"), h.OnClick(Message.ClickedSpeak({ text: `${card.text} ${card.choices.map((c) => c.text).join(", or ")}?` })), h.AriaLabel("Read it to me")], ["🔊"]),
            ],
          ),
          g.myAnswer !== null ? h.p([h.Class("locked in")], ["🔒 Locked in!"]) : null,
        ],
        [answerPad(h, g, card, kid)],
      ];
    }
    case "reveal": {
      const card = g.slot?.cards[0];
      const o = g.outcomes[me.id];
      if (!o || !card) return [[h.div([h.Class("big-pic in")], ["👀"]), h.div([h.Class("say")], [h.h1([], ["How did they do?"]), h.p([], ["Look at the big screen."])])], []];
      const right = card.choices[card.correct ?? 0];
      return [
        [
          h.div([h.Class(`big-pic verdict ${o.correct ? "yes" : "no"} in`)], [o.correct ? "✅" : o.choice === null ? "⏰" : "❌"]),
          h.div(
            [h.Class("say")],
            [
              h.h1([], [o.correct ? `+${o.points}` : o.choice === null ? "Too slow!" : "Not this time"]),
              o.first ? h.p([h.Class("first")], ["⚡ Fastest in your level!"]) : null,
              o.correct ? null : h.p([], ["It was ", h.b([], [`${right.pic ?? ""} ${right.text}`])]),
            ],
          ),
          mine && mine.score > 0 ? h.p([h.Class("count-note")], [`You're ${ordinal(mine.place)} with ${mine.score.toLocaleString()}`]) : null,
        ],
        [],
      ];
    }
  }
};

/** Buttons for the ⭐ helper's phone. */
export const triviaHelper = (m: Model, h: H, g: TriviaView): Html[] => {
  switch (g.phase) {
    case "setup":
      return [btn(h, "go sm", T({ a: "beginQuiz" }), "Start quiz", "play", Object.keys(g.playerLevels).length === 0)];
    case "question":
      return [btn(h, "plain sm", T({ a: "closeQuestion" }), "Stop the clock", "stop")];
    case "reveal":
      return [btn(h, "go sm", T({ a: "nextQuestion" }), g.idx + 1 >= g.total ? "Final scores" : "Next", "play")];
    case "final":
      return [
        btn(h, "go sm", T({ a: "quizAgain" }), "Play again", "undo"),
        btn(h, "plain sm", T({ a: "quizSetup" }), "Add questions", "plus"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

/** The lobby's settings panel when Buzzer Trivia is picked. */
export const triviaOptions = (h: H, o: P.Opts, opt: (key: string) => (v: P.Opts[string]) => Message): Html[] => [
      seg(h, "Questions", [5, 10, 15, 20], o.questions, opt("questions")),
      seg(h, "Seconds", [15, 20, 30], o.seconds, opt("seconds")),
      seg(h, "Teams", [false, true], o.teams, opt("teams"), yesNo),
];

/** Sounds on the TV, buzzes on phones: a ding per buzz-in, a fanfare on the reveal. */
const cues = (prev: TriviaView | null, g: TriviaView, ctx: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  if (!prev) return [];
  const out: Cue[] = [];
  const beep = (freq: number, dur: number, wave: OscillatorType, vol: number): Cue => ({ kind: "beep", freq, dur, wave, vol });
  if (ctx.onTv && g.phase === "question" && g.answered.length > prev.answered.length) out.push(beep(988, 0.12, "triangle", 0.25));
  if (g.phase === "question" && (prev.phase !== "question" || prev.idx !== g.idx)) {
    if (ctx.onTv) out.push(beep(660, 0.1, "square", 0.18), beep(880, 0.16, "square", 0.18));
    out.push({ kind: "buzz", pattern: [60] });
  }
  const me = ctx.me?.id;
  if (!ctx.onTv && me && g.phase === "question" && g.answered.includes(me) && !prev.answered.includes(me)) out.push({ kind: "phone", cue: "buzzIn" });
  if (g.phase === "reveal" && prev.phase === "question") {
    if (ctx.onTv) out.push(beep(523, 0.12, "sine", 0.25), beep(784, 0.22, "sine", 0.25));
    const o = ctx.me ? g.outcomes[ctx.me.id] : undefined;
    if (o) out.push({ kind: "phone", cue: o.correct ? "yay" : "oops" });
  }
  return out;
};

export const TriviaUi: GameUi<TriviaView> = {
  teamless: (o) => o.teams !== true, // solo scores by default; team totals are an option
  tracks: { think: "wheel" }, // quiz show
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🛎️"]),
  lobbyOpts: triviaOptions,
  tv: tvTrivia,
  phone: phoneTrivia,
  helper: (m, h, _s, g) => triviaHelper(m, h, g),
  cues,
};
