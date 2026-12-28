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

/** One read-through of the whole list, plus the pause before the next one. */
const passMs = (g: G) => g.answers.length * g.readStepMs + g.passGapMs;

/** Where the TV is in the reading: which read-through, and how many answers of it are out. */
export const readPos = (g: G, now: number): { pass: number; shown: number } => {
  if (g.phase !== "read" || g.readAt === null) return { pass: g.readPasses - 1, shown: g.answers.length };
  const t = Math.max(0, now - g.readAt);
  const pass = Math.min(g.readPasses - 1, Math.floor(t / passMs(g)));
  const into = t - pass * passMs(g);
  return { pass, shown: Math.min(g.answers.length, Math.floor(into / g.readStepMs) + 1) };
};

/** What the TV says before each read-through after the first. */
export const PASS_LINES = ["", "Once more!", "One last time! Then the list disappears."] as const;

// ---------- pieces ----------

const questionCard = (h: H, g: G, cls = ""): Html =>
  h.div([h.Class(`fg-question panel ${cls}`)], [h.span([h.Class("fg-qmark"), h.AriaHidden(true)], ["?"]), h.p([], [g.question])]);

const answerCard = (h: H, room: P.RoomView, a: G["answers"][number], opts: { picked?: boolean; reading?: boolean; delay?: number; big?: boolean; key?: string } = {}): Html => {
  const by = a.by ? playerOf(room, a.by) : undefined;
  return h.div(
    [
      h.Key(opts.key ?? a.id),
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

/** One family: the head's big token, with everyone they've caught listed by face and name. */
const familyToken = (h: H, room: P.RoomView, g: G, f: G["families"][number], size: "lg" | "md" = "md"): Html => {
  const head = playerOf(room, f.head);
  const live = g.phase === "guess" || g.phase === "reveal";
  const turn = g.guesser === f.head && live;
  const asked = g.asking === f.head && g.phase === "guess";
  return h.div(
    [
      h.Key(f.head),
      h.Class(`fg-family ${size} ${turn ? "turn" : ""} ${asked ? "asked" : ""} ${f.members.length ? "has-members" : ""} ${head?.connected === false ? "asleep" : ""}`),
      h.Style({ "--fam": familyColor(room, f.head) }),
      h.AriaLabel(`${head?.name ?? "?"}'s family${f.members.length ? `: ${f.members.map((pid) => nameOf(room, pid)).join(", ")}` : ""}`),
    ],
    [
      h.span([h.Class("head")], [h.span([h.Class("av")], [head?.avatar ?? "❔"]), h.b([], [head?.name ?? "?"]), f.members.length ? h.span([h.Class("count")], [`+${f.members.length}`]) : null]),
      f.members.length
        ? h.span(
            [h.Class("members")],
            f.members.map((pid) => h.span([h.Key(pid), h.Class("mem dropped")], [h.span([h.Class("mini")], [avOf(room, pid)]), h.span([h.Class("nm")], [nameOf(room, pid)])])),
          )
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
      const { pass, shown } = readPos(g, now);
      const lastPass = pass === g.readPasses - 1;
      const done = shown >= g.answers.length;
      return [
        h.div(
          [h.Class("fg-read")],
          [
            questionCard(h, g, "small"),
            h.div(
              [h.Class("fg-passes"), h.AriaLabel(`Read-through ${pass + 1} of ${g.readPasses}`)],
              [
                ...Array.from({ length: g.readPasses }, (_, k) => h.span([h.Key(`p${k}`), h.Class(`dot ${k < pass ? "done" : k === pass ? "now" : ""}`)], [String(k + 1)])),
                h.b([], [pass === 0 ? "First time through" : lastPass ? "Last time!" : "Once more!"]),
              ],
            ),
            h.div(
              [h.Class("fg-answers")],
              g.answers.slice(0, shown).map((a, k) => answerCard(h, r, a, { reading: k === shown - 1 && !done, big: true, key: `${pass}-${a.id}` })),
            ),
            h.p([h.Class("subline")], [
              !done ? "Listen closely…" : lastPass ? "That's it! The list is gone. Who said what?" : "Remember them! Here it comes again…",
            ]),
          ],
        ),
        [btn(h, "go", F({ a: "startGuessing" }), "Start guessing", "play")],
        "",
      ];
    }
    case "guess":
    case "reveal": {
      const guesser = playerOf(r, g.guesser);
      const asked = g.phase === "guess" ? playerOf(r, g.asking) : undefined;
      const center =
        g.phase === "reveal" && g.last
          ? revealCard(h, r, g)
          : h.div(
              [h.Class("fg-asking")],
              [
                h.div([h.Class("fg-who"), h.Style({ "--fam": familyColor(r, g.guesser ?? "") })], [
                  h.span([h.Class("av")], [guesser?.avatar ?? "❔"]),
                  h.div([], [h.b([], [guesser?.name ?? "Someone"]), h.small([], [asked ? "is asking…" : "is guessing"])]),
                ]),
                asked
                  ? h.div([h.Key(`ask-${asked.id}`), h.Class("fg-reveal asking")], [
                      h.div([h.Class("ask")], [
                        h.span([h.Class("av")], [asked.avatar]),
                        h.div([h.Class("bubble")], [`${asked.name}, did you say…`, h.b([], ["“ ? ”"])]),
                      ]),
                      h.p([h.Class("subline")], [`${asked.name}: is that yours? Answer on your phone.`]),
                    ])
                  : h.p([h.Class("subline")], [guesser && !guesser.connected ? "Their phone is asleep. Wake it up, or pass the turn." : "Pick someone and ask out loud: did you say…?"]),
              ],
            );
      const caught = g.answers.filter((a) => a.by);
      return [
        h.div(
          [h.Class("fg-play")],
          [
            h.div([h.Class("fg-left")], [
              questionCard(h, g, "small"),
              h.div([h.Class("fg-memory panel")], [
                h.span([h.Class("brain"), h.AriaHidden(true)], ["🧠"]),
                h.div([], [h.b([], ["From memory!"]), h.small([], [`${plural(g.families.length, "answer")} still out there. Who said what?`])]),
              ]),
              caught.length
                ? h.div([h.Class("fg-caught")], [h.small([], ["Found so far"]), h.div([h.Class("fg-answers grid small")], caught.map((a) => answerCard(h, r, a, { picked: a.id === g.last?.answer && g.phase === "reveal" })))])
                : null,
            ]),
            h.div([h.Class("fg-right")], [center, familiesBoard(h, r, g)]),
          ],
        ),
        g.phase === "reveal"
          ? [btn(h, "go", F({ a: "continueReveal" }), "Next", "play")]
          : [
              ...(asked
                ? [btn(h, "plain", F({ a: "fgSaid", said: true, turn: g.turn }), `${asked.name} said yes`, "check"), btn(h, "plain", F({ a: "fgSaid", said: false, turn: g.turn }), `${asked.name} said no`, "x")]
                : []),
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
  const a = l.answer ? g.answers.find((x) => x.id === l.answer) : undefined;
  const others = l.caught.filter((p) => p !== l.target);
  return h.div(
    [h.Key(`reveal-${g.turn}`), h.Class(`fg-reveal ${l.correct ? "yes" : "no"}`)],
    [
      h.div([h.Class("ask")], [
        h.span([h.Class("av")], [avOf(r, l.guesser)]),
        l.correct
          ? h.div([h.Class("bubble")], [`${nameOf(r, l.target)} said`, h.b([], [`${a?.emoji ? `${a.emoji} ` : ""}“${a?.text ?? "…"}”`])])
          : h.div([h.Class("bubble")], [`${nameOf(r, l.target)}, was it you?`, h.b([], ["Not this time!"])]),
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
      return [[h.div([h.Class("big-pic in")], ["👂"]), say(h, "Listen!", `The big screen reads every answer ${g.readPasses} times. Then they're gone, so remember who might have said what!`), questionCard(h, g, "on-phone")], []];
    case "guess": {
      const asked = playerOf(r, g.asking);
      // this phone holds the player being asked: show them their own answer and let them say
      if (g.askedAnswer && asked) {
        const self = asked.id === me.id;
        return [
          [
            say(h, `${nameOf(r, g.guesser)} is asking ${self ? "you" : asked.name}!`, "Did they say your answer?"),
            h.div([h.Class("fg-mine")], [
              h.small([], [self ? "Your answer was" : `${asked.name}'s answer was`]),
              h.div([h.Class("fg-answer big")], [g.askedAnswer.emoji ? h.span([h.Class("pic")], [g.askedAnswer.emoji]) : null, h.span([h.Class("txt")], [g.askedAnswer.text])]),
            ]),
            h.div([h.Class("fg-said")], [
              btn(h, "go block", F({ a: "fgSaid", said: true, turn: g.turn }), "Yes, that's mine!", "check"),
              btn(h, "plain block", F({ a: "fgSaid", said: false, turn: g.turn }), "Nope", "x"),
            ]),
          ],
          [],
        ];
      }
      if (g.isGuesser) {
        if (!asked) {
          const targets = g.families.filter((f) => f.head !== me.id);
          return [
            [
              say(h, "Your turn!", "Who do you want to ask?"),
              h.div(
                [h.Class("fg-people")],
                targets.map((f) => {
                  const p = playerOf(r, f.head);
                  return h.button(
                    [h.Key(f.head), h.Type("button"), h.Style({ "--fam": familyColor(r, f.head) }), h.OnClick(F({ a: "fgAsk", target: f.head })), h.AriaLabel(`Ask ${p?.name ?? "them"}`)],
                    [h.span([h.Class("av")], [p?.avatar ?? "❔"]), h.b([], [p?.name ?? "?"])],
                  );
                }),
              ),
            ],
            [],
          ];
        }
        return [
          [
            h.div([h.Class("big-pic in")], [asked.avatar]),
            say(h, `Ask ${asked.name} out loud:`, `"${asked.name}, did you say …?" Then ${asked.name} answers on their phone.`),
          ],
          [btn(h, "plain block", F({ a: "fgAsk", target: null }), "Ask someone else", "undo")],
        ];
      }
      const guesser = nameOf(r, g.guesser);
      if (!seated) return [[h.div([h.Class("big-pic")], [avOf(r, g.guesser)]), say(h, `${guesser} is guessing`, "You'll get to answer next question. Watch the big screen!")], []];
      if (isHead)
        return [
          [
            h.div([h.Class("big-pic")], [avOf(r, g.guesser)]),
            say(h, asked ? `${guesser} is asking ${asked.name}` : `${guesser} is guessing`, "Keep a straight face!"),
            g.myAnswer ? h.p([h.Class("count-note")], [`Your secret answer: ${g.myAnswer.emoji ? `${g.myAnswer.emoji} ` : ""}${g.myAnswer.text}`]) : null,
          ],
          [],
        ];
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
        ...(g.asking ? [btn(h, "plain sm", F({ a: "fgSaid", said: true, turn: g.turn }), "They said yes", "check"), btn(h, "plain sm", F({ a: "fgSaid", said: false, turn: g.turn }), "They said no", "x")] : []),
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
  // the reading started: the TV reads the whole list aloud, readPasses times, in step with the cards
  if (onTv && next.opts.readAloud && next.phase === "read" && next.readAt !== null && next.readAt !== prev?.readAt) {
    const at = next.readAt, pass = passMs(next);
    out.push({
      kind: "speak",
      lines: [
        { text: next.question, at: at - 1800 },
        ...Array.from({ length: next.readPasses }, (_, p) => [
          ...(p > 0 ? [{ text: PASS_LINES[Math.min(p, PASS_LINES.length - 1)], at: at + p * pass - next.passGapMs + 300 }] : []),
          ...next.answers.map((a, k) => ({ text: a.text, at: at + p * pass + k * next.readStepMs })),
        ]).flat(),
      ],
    });
  }
  if (next.phase === "reveal" && next.last && (prev?.phase !== "reveal" || prev.turn !== next.turn)) {
    const l = next.last;
    if (onTv) {
      const said = next.answers.find((a) => a.id === l.answer)?.text ?? "";
      const who = s.room.players.find((p) => p.id === l.target)?.name ?? "";
      if (next.opts.readAloud) out.push({ kind: "speak", lines: [{ text: l.correct ? `Yes! ${who} said ${said}.` : "Nope!", at: s.now }] });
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
  // someone on this phone is being asked
  if (!onTv && next.phase === "guess" && next.askedAnswer && !prev?.askedAnswer) out.push({ kind: "phone", cue: "nudge" });
  if (onTv && next.phase === "roundOver" && prev?.phase !== "roundOver")
    out.push({ kind: "beep", freq: 523, dur: 0.15, wave: "sine", vol: 0.25 }, { kind: "beep", freq: 784, dur: 0.3, wave: "sine", vol: 0.25 });
  return out;
};
