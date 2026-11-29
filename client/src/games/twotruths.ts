// Two Truths and a Lie screens. TV: who's written, then each player's three statements as big
// cards while phones vote, then the stamp on the lie and who fell for what. Phone: write your
// three (with starter ideas for little ones), keep a straight face, vote, see how you did.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { TwoTruthsView } from "../../../src/games/twotruths/protocol";
import { G, Message, confirm, roomAct, type Model } from "../main";
import { andList, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = TwoTruthsView;

const MAX = 90;
const COLORS = ["var(--orange)", "var(--amber)", "var(--teal)"];
const STARTERS = ["I have been to ", "My favorite food is ", "I once ", "I can ", "I have never ", "When I was little, ", "I'm scared of ", "I have a pet "];

const byId = (s: P.State, id: string | null | undefined) => playerOf(s.room, id);
const names = (s: P.State, ids: readonly string[]) => andList(ids.map((id) => nameOf(s.room, id)));
const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });
const timed = (g: V) => g.deadline !== null;
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

const av = (h: H, p: P.PlayerView | undefined, cls = ""): Html =>
  h.span([h.Class(`tt-av ${cls} ${p && !p.connected ? "asleep" : ""}`)], [p?.avatar ?? "?"]);

/** A statement card: number badge, the words, and after the reveal a TRUE or LIE stamp. */
const card = (h: H, k: number, text: string, opts: { stamp?: "lie" | "true" | null; mine?: boolean; cls?: string; tail?: Html } = {}): Html =>
  h.div(
    [h.Class(`tt-card ${opts.stamp ?? ""} ${opts.cls ?? ""}`), h.Style({ "--c": COLORS[k], "animation-delay": `${k * 90}ms` })],
    [
      h.span([h.Class("tt-num")], [String(k + 1)]),
      h.p([h.Class("tt-text")], [text]),
      opts.mine ? h.span([h.Class("tt-mark")], ["🤥 your lie"]) : null,
      opts.stamp ? h.span([h.Class("tt-stamp"), h.AriaLabel(opts.stamp === "lie" ? "the lie" : "true")], [opts.stamp === "lie" ? "LIE" : "TRUE"]) : null,
      opts.tail ?? null,
    ],
  );

const readOut = (s: P.State, g: V): string =>
  `${nameOf(s.room, g.teller)} says. ${(g.statements ?? []).map((t, k) => `${k + 1}. ${t}.`).join(" ")} Which one is the lie?`;

const scoreboard = (h: H, s: P.State, g: V, limit = 10): Html =>
  h.div(
    [h.Class("panel tt-scores")],
    g.standings.slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        av(h, byId(s, r.pid)),
        h.span([h.Class("nm")], [byId(s, r.pid)?.name ?? "?"]),
        h.span([h.Class(g.deltas[r.pid] ? "plus" : "")], [g.deltas[r.pid] ? `+${g.deltas[r.pid]}` : ""]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );

const winnersOf = (g: V) => g.standings.filter((r) => r.place === 1 && r.score > 0).map((r) => r.pid);
const fooled = (g: V) => Object.entries(g.votes ?? {}).filter(([, c]) => c !== g.lie).map(([p]) => p);
const spotters = (g: V) => Object.entries(g.votes ?? {}).filter(([, c]) => c === g.lie).map(([p]) => p);

// ---------- TV ----------

const tellerHead = (h: H, s: P.State, g: V, small: string): Html => {
  const p = byId(s, g.teller);
  return h.div([h.Class("tt-teller in")], [av(h, p, "xl"), h.div([], [h.b([], [p?.name ?? "Someone"]), h.small([], [small])])]);
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "write":
      return [
        h.div([h.Class("fill")], [
          h.h1([h.Class("headline")], ["Two truths and a lie"]),
          h.p([h.Class("subline")], ["On your phone, write three things about you. Make one of them up."]),
          timed(g) ? pie(h, clock(g), m.now, "big") : null,
          whosIn(h, s.room, g.writers, g.written),
          h.p([h.Class("subline")], [`${g.written.length} of ${g.writers.length} done`]),
        ]),
        [btn(h, "go", G({ a: "startTelling" }), "Start", "play", g.written.length === 0)],
        g.written.length && g.written.length < g.writers.length ? "Start now to play without the rest" : "",
      ];
    case "vote":
      return [
        h.div([h.Class("tt-stage")], [
          h.div([h.Class("tt-top")], [tellerHead(h, s, g, "Two are true. One is a lie."), timed(g) ? pie(h, clock(g), m.now, "big") : null]),
          h.div([h.Class("tt-cards")], (g.statements ?? []).map((t, k) => card(h, k, t, { cls: "dealt" }))),
          whosIn(h, s.room, g.voters, g.voted),
        ]),
        [btn(h, "go", G({ a: "revealNow" }), "Show the lie", "eye")],
        `Set ${g.told} of ${g.total}. Vote on your phone!`,
      ];
    case "reveal": {
      const votes = g.votes ?? {};
      const f = fooled(g);
      const last = g.told >= g.total;
      return [
        h.div([h.Class("tt-result")], [
          h.div([h.Class("tt-stage")], [
            tellerHead(h, s, g, f.length ? `fooled ${people(f.length)}!` : "fooled nobody!"),
            h.div(
              [h.Class("tt-cards")],
              (g.statements ?? []).map((t, k) => {
                const who = Object.keys(votes).filter((p) => votes[p] === k);
                return card(h, k, t, {
                  stamp: k === g.lie ? "lie" : "true",
                  tail: h.div([h.Class("tt-voters")], who.map((p) => av(h, byId(s, p), "sm"))),
                });
              }),
            ),
          ]),
          scoreboard(h, s, g, 8),
        ]),
        [btn(h, "go", G({ a: "next" }), last ? "See who won" : "Next set", "play")],
        `Set ${g.told} of ${g.total}`,
      ];
    }
    case "gameOver": {
      const w = winnersOf(g);
      return [
        h.div([h.Class("tt-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
            h.div([h.Class("big")], w.length ? w.slice(0, 4).map((id) => byId(s, id)?.avatar ?? "?") : ["🤝"]),
            h.h1([], [w.length === 0 ? "Nobody scored!" : w.length > 1 ? `${names(s, w)} tie!` : `${names(s, w)} wins!`]),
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

const keys = (g: V) => ({ text: (k: number) => `tt${g.edition}-${k}`, lie: `tt${g.edition}-lie` });

const writeForm = (m: Model, h: H, g: V): [Html[], Html[]] => {
  const K = keys(g);
  const texts = [0, 1, 2].map((k) => m.inputs[K.text(k)] ?? "");
  const lieRaw = m.inputs[K.lie];
  const lie = lieRaw === "0" || lieRaw === "1" || lieRaw === "2" ? Number(lieRaw) : null;
  const empty = texts.findIndex((t) => !t.trim());
  const ready = empty === -1 && lie !== null;
  const send = G({ a: "submitSet", statements: texts.map((t) => t.trim()), lie: lie ?? -1 });
  return [
    [
      say(h, "Two truths and a lie", "Write three things about you. Make one up, then tap 🤥 on that one."),
      h.div(
        [h.Class("tt-form")],
        texts.map((t, k) =>
          h.div([h.Class(`tt-line ${lie === k ? "lie" : ""}`), h.Style({ "--c": COLORS[k] })], [
            h.span([h.Class("tt-num")], [String(k + 1)]),
            h.input([
              h.Class("field"), h.Value(t), h.Maxlength(MAX), h.Autocomplete("off"), h.EnterKeyHint("next"),
              h.Placeholder(k === 0 ? "I have a cat" : k === 1 ? "I can whistle" : "I met a dinosaur"),
              h.AriaLabel(`Thing ${k + 1}`),
              h.OnInput((value) => Message.ChangedText({ key: K.text(k), value, max: MAX })),
            ]),
            h.button(
              [h.Type("button"), h.Class("tt-liebtn"), h.AriaPressed(lie === k ? "true" : "false"), h.AriaLabel(`Thing ${k + 1} is the lie`), h.OnClick(Message.ChangedText({ key: K.lie, value: String(k), max: 1 }))],
              [h.span([h.Class("e")], [lie === k ? "🤥" : "✋"]), h.small([], [lie === k ? "Lie!" : "Lie?"])],
            ),
          ]),
        ),
      ),
      empty === -1
        ? null
        : h.div(
            [h.Class("tt-ideas"), h.Role("group"), h.AriaLabel("Ideas")],
            [h.small([], ["Need an idea? Tap one:"]), ...STARTERS.map((st) => h.button([h.Type("button"), h.OnClick(Message.ChangedText({ key: K.text(empty), value: st, max: MAX }))], [st.trim().replace(/,$/, ""), "…"]))],
          ),
    ],
    [btn(h, "go block", send, ready ? "Done!" : lie === null && empty === -1 ? "Tap 🤥 on the lie" : "Write all three", "check", !ready)],
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "write": {
      if (!g.writers.includes(me.id)) return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next game!", "Watch the big screen and vote.")], []];
      const e = g.me.entry;
      if (!e) return writeForm(m, h, g);
      return [
        [
          say(h, "Done! Shh…", `Waiting for ${plural(g.writers.length - g.written.length, "more player")}.`),
          h.div([h.Class("tt-cards phone")], e.statements.map((t, k) => card(h, k, t, { mine: k === e.lie, cls: "small" }))),
        ],
        [btn(h, "plain block", G({ a: "takeBackSet" }), "Change mine", "undo")],
      ];
    }
    case "vote": {
      const st = g.statements ?? [];
      if (g.teller === me.id)
        return [
          [
            h.div([h.Class("big-pic in"), h.Style({ "--team": "var(--mustard)" })], ["😐"]),
            say(h, "It's your set!", "Keep a straight face. Everyone's guessing your lie."),
            h.div([h.Class("tt-cards phone")], st.map((t, k) => card(h, k, t, { mine: k === g.me.myLie, cls: "small" }))),
          ],
          [],
        ];
      if (!g.voters.includes(me.id)) return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "Watch the big screen!", "You can vote on the next one.")], []];
      return [
        [
          h.div([h.Class("turn-bar")], [timed(g) ? pie(h, clock(g), m.now) : null, say(h, "Which one is the lie?", `${nameOf(s.room, g.teller)}'s set`)]),
          h.div(
            [h.Class("tt-vote"), h.Role("radiogroup"), h.AriaLabel("Which one is the lie?")],
            st.map((t, k) =>
              h.button(
                [h.Type("button"), h.Role("radio"), h.AriaChecked(g.me.vote === k), h.Class(g.me.vote === k ? "on" : ""), h.Style({ "--c": COLORS[k] }), h.OnClick(G({ a: "voteLie", choice: k }))],
                [h.span([h.Class("tt-num")], [String(k + 1)]), h.span([h.Class("tt-text")], [t]), g.me.vote === k ? h.span([h.Class("e")], ["🤥"]) : null],
              ),
            ),
          ),
          g.me.vote !== null ? h.p([h.Class("count-note")], ["Tap another to change your mind."]) : null,
        ],
        [h.button([h.Type("button"), h.Class("btn plain block"), h.OnClick(Message.ClickedSpeak({ text: readOut(s, g) })), h.AriaLabel("Read it to me")], ["🔊 Read it to me"])],
      ];
    }
    case "reveal": {
      const st = g.statements ?? [];
      const d = g.deltas[me.id] ?? 0;
      const lieText = g.lie !== null ? (st[g.lie] ?? "") : "";
      const lie = g.lie !== null ? h.div([h.Class("tt-cards phone")], [card(h, g.lie, lieText, { stamp: "lie", cls: "small" })]) : null;
      if (g.teller === me.id) {
        const f = fooled(g).length;
        return [[h.div([h.Class("big-pic in")], [f ? "😎" : "😅"]), say(h, f ? `You fooled ${people(f)}!` : "They all spotted it!", d ? `+${d}` : "No points this time", "h1"), lie], []];
      }
      if (g.me.vote === null) return [[say(h, "The lie was…"), lie, h.p([h.Class("count-note")], [`You have ${plural(g.scores[me.id] ?? 0, "point")}`])], []];
      const got = g.me.vote === g.lie;
      return [
        [
          h.div([h.Class("big-pic in")], [got ? "🕵️" : "🙈"]),
          say(h, got ? "You spotted it! +1" : "Fooled you!", got ? `With ${plural(spotters(g).length - 1, "other")}.` : "The lie was:", "h1"),
          got ? null : lie,
          h.p([h.Class("count-note")], [`You have ${plural(g.scores[me.id] ?? 0, "point")}`]),
        ],
        [],
      ];
    }
    case "gameOver": {
      const row = g.standings.find((r) => r.pid === me.id);
      const won = row?.place === 1 && row.score > 0;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : row ? `You came ${ordinal(row.place)}!` : "Good game!", plural(row?.score ?? 0, "point"), "h1")], []];
    }
  }
};

/** Buttons for the helper's phone (the player who runs the game when the TV is just a display). */
export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "write": return [btn(h, "go sm", G({ a: "startTelling" }), "Start", "play", g.written.length === 0)];
    case "vote": return [btn(h, "go sm", G({ a: "revealNow" }), "Show the lie", "eye")];
    case "reveal": return [btn(h, "go sm", G({ a: "next" }), g.told >= g.total ? "See who won" : "Next set", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Writing time", [0, 120, 180, 300], o.writeSeconds, set("writeSeconds"), (v) => (v === 0 ? "No clock" : `${Number(v) / 60} min`)),
  seg(h, "Voting time", [0, 20, 30, 45], o.voteSeconds, set("voteSeconds"), (v) => (v === 0 ? "No clock" : `${v}s`)),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), (v) => (v ? "Yes" : "No")),
];

const newSet = (prev: V | null, g: V) => g.phase === "vote" && (prev?.phase !== "vote" || prev.teller !== g.teller);

const cues = (prev: V | null, g: V, { onTv, me, state }: { onTv: boolean; me: P.PlayerView | null; state: P.State }): Cue[] => {
  const out: Cue[] = [];
  if (onTv) {
    if (newSet(prev, g) && g.rules.readAloud) out.push({ kind: "say", text: readOut(state, g) });
    if (g.phase === "reveal" && prev?.phase === "vote") out.push({ kind: "beep", freq: 220, dur: 0.3, wave: "square", vol: 0.2 }, { kind: "beep", freq: 660, dur: 0.15, wave: "sine", vol: 0.25 });
    return out;
  }
  if (!me || !prev) return out;
  if (newSet(prev, g)) out.push({ kind: "buzz", pattern: g.teller === me.id ? [100, 60, 100, 60, 300] : [120, 80, 120] });
  if (g.phase === "reveal" && prev.phase === "vote" && g.me.vote !== null && g.me.vote === g.lie) out.push({ kind: "buzz", pattern: [200, 100, 200] });
  return out;
};

export const TwoTruthsUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🤥"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
