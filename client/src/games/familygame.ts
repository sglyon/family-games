// Who Said It? screens: the TV (the question card, answers dealt like cards, the families
// as pawn groups on the board) and the phone (answer, then guess: pick an answer, pick a person).
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { FamilyGameAct, FamilyGameView } from "../../../src/games/familygame/schema";
import { Message, R, confirm, roomAct } from "../main";
import { avatarOf, btn, icon, nameOf, playerOf, plural } from "../ui";
import { addGuestThen } from "../guests";

type H = HtmlBuilder<Message>;
type G = FamilyGameView;
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const act = (x: DistOmit<FamilyGameAct, "t" | "scope">) => ({ t: "act", scope: "game", ...x }) as FamilyGameAct;
export const F = (x: DistOmit<FamilyGameAct, "t" | "scope">) => Message.ClickedGameAct({ act: act(x) });

// Families get the board's colors in turn, so the TV can tell them apart from the couch.
const FAMILY_COLORS = ["#e2572b", "#2f8f83", "#f29a24", "#a14a8c", "#7a9a2a", "#3d6fb6", "#c8372d", "#f6c63c", "#6b4a33", "#1f6b61"];

const avOf = avatarOf;

/** A stable color per family, keyed on the head's join order. */
const familyColor = (room: P.RoomView, head: string) => {
  const i = room.players.findIndex((p) => p.id === head);
  return FAMILY_COLORS[(i < 0 ? 0 : i) % FAMILY_COLORS.length];
};
const familyOf = (g: G, pid: string) => g.families.find((f) => f.head === pid || f.members.includes(pid)) ?? null;

/** How many answers the TV has read out so far (reading reveals one every readStepMs). */
export const readIndex = (g: G, now: number) =>
  g.phase !== "read" || g.readAt === null ? g.answers.length : Math.min(g.answers.length, Math.floor((now - g.readAt) / g.readStepMs) + 1);

// ---------- pieces ----------

const questionCard = (h: H, g: G, cls = ""): Html =>
  h.div([h.Class(`fg-question panel ${cls}`)], [h.span([h.Class("fg-qmark"), h.AriaHidden(true)], ["?"]), h.p([], [g.question])]);

const answerCard = (h: H, room: P.RoomView, a: G["answers"][number], opts: { picked?: boolean; reading?: boolean; delay?: number; big?: boolean } = {}): Html => {
  const by = a.by ? playerOf(room, a.by) : undefined;
  return h.div(
    [
      h.Key(a.id),
      h.Class(`fg-answer dropped ${a.by ? "crossed" : ""} ${opts.picked ? "picked" : ""} ${opts.reading ? "reading" : ""} ${opts.big ? "big" : ""}`),
      h.Style({ "animation-delay": `${opts.delay ?? 0}ms` }),
    ],
    [
      a.emoji ? h.span([h.Class("pic")], [a.emoji]) : null,
      h.span([h.Class("txt")], [a.text]),
      by ? h.span([h.Class("stamp"), h.AriaLabel(`${by.name} said it`)], [h.span([h.Class("av")], [by.avatar]), by.name]) : null,
    ],
  );
};

/** One family: the head's big token with the caught members tucked in behind. */
const familyToken = (h: H, room: P.RoomView, g: G, f: G["families"][number], size: "lg" | "md" = "md"): Html => {
  const head = playerOf(room, f.head);
  const turn = g.guesser === f.head && (g.phase === "guess" || g.phase === "reveal");
  return h.div(
    [h.Key(f.head), h.Class(`fg-family ${size} ${turn ? "turn" : ""} ${head?.connected === false ? "asleep" : ""}`), h.Style({ "--fam": familyColor(room, f.head) })],
    [
      h.span([h.Class("head")], [h.span([h.Class("av")], [head?.avatar ?? "❔"]), h.b([], [head?.name ?? "?"])]),
      f.members.length
        ? h.span([h.Class("members")], f.members.map((pid) => h.span([h.Key(pid), h.Class("mini dropped"), h.AriaLabel(nameOf(room, pid))], [avOf(room, pid)])))
        : null,
    ],
  );
};

const familiesBoard = (h: H, room: P.RoomView, g: G): Html =>
  h.div(
    [h.Class("fg-families"), h.AriaLabel(`${plural(g.families.length, "family")} left`)],
    [...g.families].sort((a, b) => b.members.length - a.members.length).map((f) => familyToken(h, room, g, f)),
  );

// ---------- TV ----------

export const tv = (h: H, s: P.State, g: G, now: number, armed: string | null): [Html, Html[], string] => {
  const r = s.room;
  switch (g.phase) {
    case "write": {
      const waiting = r.players.filter((p) => !g.answered.includes(p.id));
      return [
        h.div(
          [h.Class("fg-write")],
          [
            questionCard(h, g, "in"),
            h.p([h.Class("subline")], ["Answer on your phone. Keep it secret!"]),
            h.div(
              [h.Class("progress")],
              r.players.map((p) =>
                h.div(
                  [h.Key(p.id), h.Class(`p ${p.connected ? "" : "asleep"}`), h.Style({ "--team": "var(--mustard)" })],
                  [h.span([h.Class("av")], [p.avatar, g.answered.includes(p.id) ? h.span([h.Class("done")], [icon(h, "check")]) : null]), p.name],
                ),
              ),
            ),
            h.p([h.Class("subline")], [waiting.length ? `${g.answerCount} of ${r.players.length} answered` : "Everyone's in!"]),
          ],
        ),
        [btn(h, "plain", F({ a: "newQuestion" }), "New question", "dice"), btn(h, "go", F({ a: "startReading" }), "Read the answers", "play", g.answerCount < 3)],
        g.answerCount < 3 ? "Need at least 3 answers." : "",
      ];
    }
    case "read": {
      const n = readIndex(g, now);
      return [
        h.div(
          [h.Class("fg-read")],
          [
            questionCard(h, g, "small"),
            h.div(
              [h.Class("fg-answers")],
              g.answers.slice(0, n).map((a, k) => answerCard(h, r, a, { reading: k === n - 1, big: true })),
            ),
            h.p([h.Class("subline")], [n < g.answers.length ? "Listen closely…" : "Remember who might have said what!"]),
          ],
        ),
        [btn(h, "go", F({ a: "startGuessing" }), "Start guessing", "play")],
        "",
      ];
    }
    case "guess":
    case "reveal": {
      const picked = g.answers.find((a) => a.id === (g.phase === "reveal" ? g.last?.answer : g.pick));
      const guesser = playerOf(r, g.guesser);
      const center =
        g.phase === "reveal" && g.last
          ? revealCard(h, r, g)
          : h.div(
              [h.Class("fg-asking")],
              [
                h.div([h.Class("fg-who"), h.Style({ "--fam": familyColor(r, g.guesser ?? "") })], [
                  h.span([h.Class("av")], [guesser?.avatar ?? "❔"]),
                  h.div([], [h.b([], [guesser?.name ?? "Someone"]), h.small([], [picked ? "is asking about…" : "is guessing"])]),
                ]),
                picked
                  ? answerCard(h, r, picked, { picked: true, big: true })
                  : h.p([h.Class("subline")], [guesser && !guesser.connected ? "Their phone is asleep. Wake it up, or pass the turn." : "Pick an answer and ask someone: did you say it?"]),
              ],
            );
      return [
        h.div(
          [h.Class("fg-play")],
          [
            h.div([h.Class("fg-left")], [
              questionCard(h, g, "small"),
              h.div([h.Class("fg-answers grid")], g.answers.map((a) => answerCard(h, r, a, { picked: a.id === picked?.id }))),
            ]),
            h.div([h.Class("fg-right")], [center, familiesBoard(h, r, g)]),
          ],
        ),
        g.phase === "reveal"
          ? [btn(h, "go", F({ a: "continueReveal" }), "Next", "play")]
          : [
              btn(h, "plain", F({ a: "readAgain" }), "Read again", "talk"),
              h.button(
                [h.Class("btn plain"), h.Type("button"), h.OnClick(confirm("passTurn", act({ a: "passTurn" })))],
                [icon(h, "skip"), armed === "passTurn" ? "Tap again to pass" : "Pass turn"],
              ),
            ],
        "",
      ];
    }
    case "roundOver": {
      const fam = g.families[0];
      const winner = playerOf(r, g.winner);
      const tally = r.players
        .filter((p) => (g.wins[p.id] ?? 0) > 0)
        .sort((a, b) => (g.wins[b.id] ?? 0) - (g.wins[a.id] ?? 0))
        .slice(0, 8);
      return [
        h.div([h.Class("fg-over")], [
          h.div(
            [h.Class("panel winner in"), h.Style({ "--team": familyColor(r, g.winner ?? "") })],
            [h.div([h.Class("big")], [winner?.avatar ?? "🏆"]), h.h1([], [`${winner?.name ?? "Somebody"}'s family wins!`])],
          ),
          fam ? familyToken(h, r, g, fam, "lg") : null,
          h.div([h.Class("fg-answers grid small")], g.answers.map((a) => answerCard(h, r, a))),
          tally.length
            ? h.p([h.Class("subline")], [tally.map((p) => `${p.avatar} ${p.name} ${"★".repeat(Math.min(5, g.wins[p.id] ?? 0))}`).join("   ")])
            : null,
        ]),
        [btn(h, "go", F({ a: "nextQuestion" }), "Next question", "play")],
        "",
      ];
    }
  }
};

const revealCard = (h: H, r: P.RoomView, g: G): Html => {
  const l = g.last!;
  const a = g.answers.find((x) => x.id === l.answer);
  const others = l.caught.filter((p) => p !== l.target);
  return h.div(
    [h.Key(`reveal-${g.turn}`), h.Class(`fg-reveal ${l.correct ? "yes" : "no"}`)],
    [
      h.div([h.Class("ask")], [
        h.span([h.Class("av")], [avOf(r, l.guesser)]),
        h.div([h.Class("bubble")], [`${nameOf(r, l.target)}, did you say`, h.b([], [`“${a?.text ?? "…"}”?`])]),
        h.span([h.Class("av")], [avOf(r, l.target)]),
      ]),
      h.div([h.Class("verdict")], [l.correct ? "Yes!" : "Nope!"]),
      h.p([h.Class("subline")], [
        l.correct
          ? `${nameOf(r, l.target)}${others.length ? ` and ${plural(others.length, "family member")}` : ""} join${others.length ? "" : "s"} ${nameOf(r, l.guesser)}'s family. ${nameOf(r, l.guesser)} goes again!`
          : `Now it's ${nameOf(r, l.target)}'s turn to guess.`,
      ]),
    ],
  );
};

// ---------- PHONE ----------

const say = (h: H, big: string, small?: string): Html => h.div([h.Class("say")], [h.h1([], [big]), small ? h.p([], [small]) : null]);

/** Text fields for answering on behalf of someone without a phone. */
export interface GuestFields { readonly name: string; readonly answer: string; readonly nameKey: string; readonly answerKey: string }

/** While answering: this phone's other players and whether they've answered, plus a form that
 *  adds someone without a phone and hands in their answer in one go. */
const othersHere = (h: H, s: P.State, g: G, f: GuestFields): Html => {
  const d = s.device;
  if (!d) return null;
  const others = d.seats.filter((id) => id !== d.seat).flatMap((id) => playerOf(s.room, id) ?? []);
  const act = { t: "act", scope: "game", a: "answer", text: f.answer.trim() } as const;
  const ready = f.name.trim() !== "" && f.answer.trim() !== "";
  return h.div(
    [h.Class("fg-guests panel")],
    [
      h.h3([], ["Answering for someone without a phone?"]),
      others.length
        ? h.div(
            [h.Class("fg-guest-list")],
            others.map((p) => {
              const done = g.answered.includes(p.id);
              return h.button(
                [h.Key(p.id), h.Type("button"), h.Class(`fg-guest ${done ? "done" : ""}`), h.OnClick(R({ a: "seat", pid: p.id })), h.AriaLabel(done ? `${p.name} has answered` : `Answer as ${p.name}`)],
                [h.span([h.Class("av")], [p.avatar]), h.span([h.Class("nm")], [p.name]), done ? icon(h, "check") : h.small([], ["answer"])],
              );
            }),
          )
        : null,
      h.form(
        [h.Class("fg-guest-form"), h.OnSubmit(Message.SubmittedText({ key: f.answerKey, act: addGuestThen(f.name, act), clear: [f.nameKey] }))],
        [
          h.input([
            h.Class("field"), h.Value(f.name), h.OnInput((value) => Message.ChangedText({ key: f.nameKey, value, max: 16 })),
            h.Placeholder("Their name"), h.Maxlength(16), h.Autocomplete("off"), h.EnterKeyHint("next"), h.AriaLabel("Their name"),
          ]),
          h.input([
            h.Class("field"), h.Value(f.answer), h.OnInput((value) => Message.ChangedText({ key: f.answerKey, value, max: 40 })),
            h.Placeholder("Their answer"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Their answer"),
          ]),
          h.button([h.Class("btn plain block"), h.Type("submit"), h.Disabled(!ready)], [icon(h, "plus"), "Add their answer"]),
        ],
      ),
    ],
  );
};

export const phone = (h: H, s: P.State, me: P.PlayerView, g: G, slipInput: string, onInput: (v: string) => Message, onSubmit: Message, guest: GuestFields): [Html[], Html[]] => {
  const r = s.room;
  const fam = familyOf(g, me.id);
  const seated = fam !== null;
  const isHead = fam?.head === me.id;
  switch (g.phase) {
    case "write": {
      if (g.myAnswer)
        return [
          [
            questionCard(h, g, "on-phone"),
            h.div([h.Class("fg-mine")], [h.small([], ["Your secret answer"]), h.div([h.Class("fg-answer big")], [g.myAnswer.emoji ? h.span([h.Class("pic")], [g.myAnswer.emoji]) : null, h.span([h.Class("txt")], [g.myAnswer.text])])]),
            h.p([h.Class("count-note")], ["Shh! Don't tell anyone."]),
            othersHere(h, s, g, guest),
          ],
          [btn(h, "plain block", F({ a: "unanswer" }), "Change my answer", "undo")],
        ];
      return [
        [
          questionCard(h, g, "on-phone"),
          g.pics.length
            ? h.div(
                [h.Class("fg-pics"), h.Role("group"), h.AriaLabel("Pick a picture answer")],
                g.pics.map((p) => h.button([h.Type("button"), h.OnClick(F({ a: "answer", text: p.word, emoji: p.emoji })), h.AriaLabel(p.word)], [h.span([h.Class("pic")], [p.emoji]), h.small([], [p.word])])),
              )
            : null,
          // the answer box sits in the page, not the sticky footer, so the form for players
          // without a phone can follow it without covering the question
          h.form(
            [h.Class("slip-form"), h.OnSubmit(onSubmit)],
            [
              h.input([
                h.Id("fg-answer"), h.Class("field"), h.Value(slipInput), h.OnInput(onInput),
                h.Placeholder(g.pics.length ? "Or type your answer" : "Type your answer"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Your answer"),
              ]),
              h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!slipInput.trim())], [icon(h, "check"), s.device && s.device.seat !== s.device.owner ? `That's ${me.name}'s answer` : "That's my answer"]),
            ],
          ),
          othersHere(h, s, g, guest),
        ],
        [],
      ];
    }
    case "read":
      return [[h.div([h.Class("big-pic in")], ["👂"]), say(h, "Listen!", "The answers are on the big screen. Try to remember who said what."), questionCard(h, g, "on-phone")], []];
    case "guess": {
      if (g.isGuesser) {
        const picked = g.answers.find((a) => a.id === g.pick);
        if (!picked)
          return [
            [
              say(h, "Your turn!", "Tap an answer you think you know."),
              h.div(
                [h.Class("fg-choices")],
                g.answers
                  .filter((a) => !a.by && a.text !== g.myAnswer?.text)
                  .map((a) => h.button([h.Key(a.id), h.Type("button"), h.Class("fg-answer"), h.OnClick(F({ a: "pickAnswer", answer: a.id }))], [a.emoji ? h.span([h.Class("pic")], [a.emoji]) : null, h.span([h.Class("txt")], [a.text])])),
              ),
            ],
            [],
          ];
        const targets = g.families.filter((f) => f.head !== me.id);
        return [
          [
            h.div([h.Class("fg-mine")], [h.small([], ["Who said"]), h.div([h.Class("fg-answer big picked")], [picked.emoji ? h.span([h.Class("pic")], [picked.emoji]) : null, h.span([h.Class("txt")], [picked.text])])]),
            h.div(
              [h.Class("fg-people")],
              targets.map((f) => {
                const p = playerOf(r, f.head);
                return h.button(
                  [h.Key(f.head), h.Type("button"), h.Style({ "--fam": familyColor(r, f.head) }), h.OnClick(F({ a: "askPlayer", target: f.head, answer: picked.id, turn: g.turn })), h.AriaLabel(`Ask ${p?.name ?? "them"}`)],
                  [h.span([h.Class("av")], [p?.avatar ?? "❔"]), h.b([], [p?.name ?? "?"])],
                );
              }),
            ),
          ],
          [btn(h, "plain block", F({ a: "pickAnswer", answer: null }), "Pick a different answer", "undo")],
        ];
      }
      const guesser = nameOf(r, g.guesser);
      if (!seated) return [[h.div([h.Class("big-pic")], [avOf(r, g.guesser)]), say(h, `${guesser} is guessing`, "You'll get to answer next question. Watch the big screen!")], []];
      if (isHead) return [[h.div([h.Class("big-pic")], [avOf(r, g.guesser)]), say(h, `${guesser} is guessing`, "Keep a straight face!")], []];
      return [[familyBadge(h, r, fam!), say(h, `You're in ${nameOf(r, fam!.head)}'s family`, fam!.head === g.guesser ? "It's your family's turn! Whisper your ideas." : "Help your family remember who said what.")], []];
    }
    case "reveal": {
      const l = g.last!;
      if (l.target === me.id && l.correct) return [[familyBadge(h, r, fam!), say(h, "You got caught!", `You're in ${nameOf(r, l.guesser)}'s family now. Help them win!`)], []];
      if (l.target === me.id) return [[h.div([h.Class("big-pic in")], ["😎"]), say(h, "Not you!", "Now it's your turn to guess.")], []];
      if (l.guesser === me.id) return [[h.div([h.Class("big-pic in")], [l.correct ? "🎉" : "🙈"]), say(h, l.correct ? "Got them!" : "Nope!", l.correct ? "You go again." : `${nameOf(r, l.target)} guesses next.`)], []];
      return [[h.div([h.Class("big-pic in")], [l.correct ? "🎉" : "🙈"]), say(h, l.correct ? "Caught!" : "Nope!", "Look at the big screen")], []];
    }
    case "roundOver": {
      const won = g.winner === me.id;
      const mine = fam?.head === g.winner;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : mine ? "🎉" : "👏"]), say(h, won ? "You won!" : mine ? "Your family won!" : "Good game!", `${nameOf(r, g.winner)}'s family wins this one.`)], []];
    }
  }
};

const familyBadge = (h: H, r: P.RoomView, f: G["families"][number]): Html =>
  h.div([h.Class("fg-badge in"), h.Style({ "--fam": familyColor(r, f.head) })], [
    h.span([h.Class("av")], [avOf(r, f.head)]),
    h.span([h.Class("members")], f.members.map((pid) => h.span([h.Key(pid), h.Class("mini")], [avOf(r, pid)]))),
  ]);

// ---------- helper phone ----------

export const helper = (h: H, g: G, armed: string | null): Html[] => {
  switch (g.phase) {
    case "write":
      return [btn(h, "plain sm", F({ a: "newQuestion" }), "New question", "dice"), btn(h, "go sm", F({ a: "startReading" }), "Read answers", "play", g.answerCount < 3)];
    case "read":
      return [btn(h, "go sm", F({ a: "startGuessing" }), "Start guessing", "play")];
    case "guess":
      return [
        btn(h, "plain sm", F({ a: "readAgain" }), "Read again", "talk"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("passTurn", act({ a: "passTurn" })))], [icon(h, "skip"), armed === "passTurn" ? "Tap again" : "Pass turn"]),
      ];
    case "reveal":
      return [btn(h, "go sm", F({ a: "continueReveal" }), "Next", "play")];
    case "roundOver":
      return [
        btn(h, "go sm", F({ a: "nextQuestion" }), "Next question", "play"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

// ---------- sounds and speech ----------

export type Cue =
  | { readonly kind: "beep"; readonly freq: number; readonly dur: number; readonly wave: string; readonly vol: number }
  | { readonly kind: "buzz"; readonly pattern: ReadonlyArray<number> }
  | { readonly kind: "phone"; readonly cue: "turn" | "nudge" | "oops" }
  | { readonly kind: "speak"; readonly lines: ReadonlyArray<{ readonly text: string; readonly at: number }> };

/** What to play when the state changes. `at` is a server-clock time; offset converts it. */
export const cues = (onTv: boolean, prev: G | null, next: G, s: P.State): Cue[] => {
  const out: Cue[] = [];
  const meId = s.me?.id ?? null;
  // a new reading started (first time or "read again"): the TV reads every answer aloud, in step with the cards
  if (onTv && next.opts.readAloud && next.phase === "read" && next.readAt !== null && next.readAt !== prev?.readAt)
    out.push({
      kind: "speak",
      lines: [
        { text: next.question, at: next.readAt - 1800 },
        ...next.answers.map((a, k) => ({ text: a.text, at: next.readAt! + k * next.readStepMs })),
      ],
    });
  if (next.phase === "reveal" && next.last && (prev?.phase !== "reveal" || prev.turn !== next.turn)) {
    const l = next.last;
    if (onTv) {
      const said = next.answers.find((a) => a.id === l.answer)?.text ?? "";
      if (next.opts.readAloud)
        out.push({ kind: "speak", lines: [{ text: `${s.room.players.find((p) => p.id === l.target)?.name ?? ""}, did you say ${said}?`, at: s.now }, { text: l.correct ? "Yes!" : "Nope!", at: s.now }] });
      out.push(
        l.correct
          ? { kind: "beep", freq: 660, dur: 0.12, wave: "sine", vol: 0.25 }
          : { kind: "beep", freq: 220, dur: 0.35, wave: "sawtooth", vol: 0.2 },
      );
    }
    if (meId && l.target === meId && l.correct) out.push({ kind: "phone", cue: "oops" }); // you were found out
  }
  if (meId && next.guesser === meId && next.phase === "guess" && (prev?.guesser !== meId || prev.phase === "read"))
    out.push({ kind: "phone", cue: "turn" });
  if (onTv && next.phase === "roundOver" && prev?.phase !== "roundOver")
    out.push({ kind: "beep", freq: 523, dur: 0.15, wave: "sine", vol: 0.25 }, { kind: "beep", freq: 784, dur: 0.3, wave: "sine", vol: 0.25 });
  return out;
};
