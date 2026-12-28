// Agent Grid on the TV and phones. The TV is the table: the grid of cards, the clue, each team's
// cards left, and anyone can tap a card on it (tap to point, tap again to open). Clue givers'
// phones show the secret key; the guessing team's phones show the grid to tap.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { AgentGridView } from "../../../src/games/agentgrid/protocol";
import { clueProblem } from "../../../src/games/agentgrid/domain";
import { G, Message, gameAct, roomAct, confirm, type Model } from "../main";
import { btn, confetti, icon, nameOf, avatarOf, phoneOver, pie, playerOf, say, seg, teamOf, winnerCard, yesNo } from "../ui";
import type { Cue, GameUi, H } from "./types";

type V = AgentGridView;
type Card = V["cards"][number];
type Hit = NonNullable<V["last"]>["hit"];

const WORD_KEY = "ag:clue";
const COUNT_KEY = "ag:n";
const COUNTS = [1, 2, 3, 4, 5, 6];

// ---------- lines the TV says (fixed ones are pre-spoken: voice-lines.ts) ----------

export const HIT_LINES: Record<Exclude<Hit, "theirs">, string> = {
  mine: "Yes! That's yours!",
  none: "Nobody's card. Turn over!",
  alarm: "Oh no! The Alarm!",
};
export const theirsLine = (team: string) => `Oops! That's a ${team} card!`;
export const foundLine = (team: string) => `${team} found them all!`;
export const wonLine = (team: string) => `${team} win the round!`;
export const AG_LINES = { together: "You found them all!", alarmEnd: "The Alarm went off! Round over." };
/** What the TV says when a clue is given. */
export const clueLine = (word: string, count: number) => `${word}, ${count}!`;

const hasClock = (g: V) => g.turnMs > 0;
const giverFor = (g: V, team: number | null) => g.givers.find((x) => x.team === team)?.pid ?? null;
const myTeamsTurn = (g: V, me: P.PlayerView) => g.turn !== null && me.team === g.turn;

/** The lobby piece: a magnifying glass over a tiny grid. */
const piece = (h: H, size: string): Html =>
  h.div(
    [h.Class("ag-piece"), h.Style({ "--ag": size }), h.AriaHidden(true)],
    [
      h.svg(
        [h.ViewBox("0 0 200 200")],
        [
          h.rect([h.X("18"), h.Y("18"), h.Width("150"), h.Height("150"), h.Rx("18"), h.Fill("#fff6df"), h.Stroke("#3b2314"), h.StrokeWidth("9")]),
          ...[0, 1, 2].flatMap((r) =>
            [0, 1, 2].map((c) =>
              h.rect([
                h.X(String(32 + c * 42)), h.Y(String(32 + r * 42)), h.Width("34"), h.Height("34"), h.Rx("7"),
                h.Fill(["#a14a8c", "#f4e7c8", "#2f8f83", "#f4e7c8", "#c8372d", "#e2572b", "#2f8f83", "#f4e7c8", "#a14a8c"][r * 3 + c]),
                h.Stroke("#3b2314"), h.StrokeWidth("4"),
              ]),
            ),
          ),
          h.circle([h.Cx("128"), h.Cy("124"), h.R("40"), h.Fill("rgba(246,198,60,.35)"), h.Stroke("#3b2314"), h.StrokeWidth("11")]),
          h.path([h.D("M157 153l28 28"), h.Stroke("#3b2314"), h.StrokeWidth("17"), h.StrokeLinecap("round")]),
        ],
      ),
    ],
  );

// ---------- the grid ----------

const ownerClass = (c: Card): string =>
  c.owner === null ? "" : c.owner === "none" ? "o-none" : c.owner === "alarm" ? "o-alarm" : "o-team";

const ownerColor = (r: P.RoomView, c: Card): Record<string, string> =>
  typeof c.owner === "number" ? { "--own": teamOf(r, c.owner).color } : {};

const face = (h: H, r: P.RoomView, c: Card, key: boolean): Html[] => [
  c.emoji ? h.span([h.Class("pic")], [c.emoji]) : null,
  h.span([h.Class("w")], [c.word]),
  // the owner's badge: on an open card, or on a clue giver's key
  c.owner === "alarm" && (c.openedBy !== null || key) ? h.span([h.Class("badge")], ["🚨"])
  : typeof c.owner === "number" && (c.openedBy !== null || key) ? h.span([h.Class("badge")], [teamOf(r, c.owner).emoji])
  : null,
];

interface GridOpts {
  readonly where: "tv" | "phone";
  /** Tapping sends agTap (the guessing team, or the TV). */
  readonly tappable: boolean;
  /** Show every card's owner (a clue giver's key, or the round's over). */
  readonly key: boolean;
}

const grid = (h: H, r: P.RoomView, g: V, o: GridOpts): Html => {
  const guessing = g.phase === "guess" && g.turn !== null ? teamOf(r, g.turn) : null;
  return h.div(
    [
      h.Class(`ag-grid ag-on-${o.where} ${o.key ? "ag-key" : ""} ${g.opts.deck === "words" ? "ag-words" : "ag-pics"}`),
      h.Style({ "--cols": String(g.cols), "--rows": String(Math.ceil(g.cards.length / g.cols)), ...(guessing ? { "--team": guessing.color } : {}) }),
      h.Role("group"), h.AriaLabel("Cards"),
    ],
    g.cards.map((c) => {
      const open = c.openedBy !== null;
      const pointed = g.pointed === c.id && !open;
      const fresh = g.last?.card === c.id;
      const label = `${c.word}${open ? ", open" : ""}${pointed ? ", pointed at. Tap again to open" : ""}`;
      const attrs = [
        h.Key(`c${c.id}`),
        h.Class(`ag-card ${open ? "open" : "shut"} ${o.key || open ? ownerClass(c) : ""} ${pointed ? "pointed" : ""} ${fresh && open ? "fresh" : ""}`),
        h.Style(ownerColor(r, c)),
        h.AriaLabel(label),
      ];
      return o.tappable && !open
        ? h.button([...attrs, h.Type("button"), h.OnClick(G({ a: "agTap", card: c.id }))], face(h, r, c, o.key))
        : h.div(attrs, face(h, r, c, o.key));
    }),
  );
};

// ---------- the teams strip ----------

const teamRow = (h: H, r: P.RoomView, g: V, t: number, final: boolean): Html => {
  const team = teamOf(r, t);
  const giver = playerOf(r, giverFor(g, t));
  const left = g.left[t] ?? 0;
  const status = final ? null : g.out.includes(t) ? "Out!" : g.skipping.includes(t) ? "Skips a turn" : null;
  return h.div(
    [h.Class(`ag-team ${g.turn === t ? "turn" : ""} ${g.out.includes(t) ? "out" : ""}`), h.Style({ "--team": team.color })],
    [
      h.span([h.Class("em")], [team.emoji]),
      h.div([h.Class("nm")], [
        h.b([], [team.name]),
        h.small([], [giver ? `${giver.avatar} ${giver.name} gives clues` : "No clue giver", giver && !giver.connected ? " · asleep" : ""]),
      ]),
      status ? h.span([h.Class("flag")], [status]) : null,
      final
        ? h.span([h.Class("left"), h.AriaLabel(`${g.wins[t] ?? 0} rounds won`)], [h.b([], [String(g.wins[t] ?? 0)]), h.small([], [(g.wins[t] ?? 0) === 1 ? "round" : "rounds"])])
        : h.span([h.Class("left"), h.AriaLabel(`${left} cards left`)], [h.b([], [String(left)]), h.small([], ["left"])]),
      g.opts.rounds > 1 && !final ? h.span([h.Class("wins"), h.AriaLabel(`${g.wins[t] ?? 0} rounds won`)], ["⭐".repeat(g.wins[t] ?? 0) || "·"]) : null,
    ],
  );
};

const teamsStrip = (h: H, r: P.RoomView, g: V, cls = ""): Html =>
  h.div([h.Class(`ag-teams ${cls}`)], g.teams.map((t) => teamRow(h, r, g, t, cls === "final")));

// ---------- the clue banner ----------

const pips = (h: H, n: number): Html =>
  h.span([h.Class("ag-pips"), h.AriaLabel(`${n} ${n === 1 ? "guess" : "guesses"} left`)], Array.from({ length: n }, (_, k) => h.i([h.Key(`p${k}`)], [])));

const clueBanner = (h: H, r: P.RoomView, g: V, cls = ""): Html => {
  const t = teamOf(r, g.turn);
  if (g.phase === "clue") {
    const giver = playerOf(r, giverFor(g, g.turn));
    return h.div([h.Class(`ag-clue thinking ${cls}`), h.Style({ "--team": t.color })], [
      h.span([h.Class("em")], [t.emoji]),
      h.span([h.Class("txt")], [h.b([], [t.name]), `${giver?.name ?? "Their clue giver"} is thinking of a clue…`]),
    ]);
  }
  const c = g.clue;
  if (!c) return null;
  return h.div([h.Key(`clue${c.at}`), h.Class(`ag-clue given ${cls}`), h.Style({ "--team": t.color })], [
    h.span([h.Class("em")], [t.emoji]),
    h.span([h.Class("word")], [c.word || "🗣️ Listen!"]),
    h.span([h.Class("count")], [String(c.count)]),
    pips(h, g.guessesLeft),
  ]);
};

/** The moment a card flips: what it was, big. Keyed so it pops in each time. */
const hitBanner = (h: H, r: P.RoomView, g: V): Html => {
  const l = g.last;
  if (!l || g.phase !== "clue") return null;
  const owner = g.cards.find((c) => c.id === l.card)?.owner;
  const text =
    l.hit === "mine" ? "That's yours!" : l.hit === "none" ? "Nobody's card!" : l.hit === "alarm" ? "🚨 The Alarm!" : `${teamOf(r, typeof owner === "number" ? owner : null).name}' card!`;
  return h.div([h.Key(`hit${l.at}`), h.Class(`ag-hit ${l.hit}`)], [text]);
};

// ---------- the end of a round ----------

const endLine = (r: P.RoomView, g: V): [string, string] => {
  const e = g.end;
  const together = g.teams.length === 1;
  if (!e) return ["", ""];
  switch (e.kind) {
    case "found": {
      const t = teamOf(r, e.team);
      if (together) return [AG_LINES.together, `In ${g.clues} ${g.clues === 1 ? "clue" : "clues"}.`];
      return [foundLine(t.name), e.by === e.team ? "Great clues!" : `${teamOf(r, e.by).name} opened their last one!`];
    }
    case "alarm":
      if (e.winner === null) return ["🚨 The Alarm!", "Round over. Try again!"];
      return [wonLine(teamOf(r, e.winner).name), `${teamOf(r, e.team).name} set off the Alarm.`];
    case "empty":
      return ["Round over", "Everyone left."];
  }
};

// ---------- TV ----------

const tvControls = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "clue":
      return [btn(h, "plain", G({ a: "agSkipGiver" }), "New clue giver", "skip")];
    case "guess":
      return [
        hasClock(g) ? btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause") : null,
        btn(h, "stop", G({ a: "agStop" }), "We're done", "stop"),
      ];
    case "roundOver":
      return [btn(h, "go", G({ a: "next" }), g.finalRound ? "See who won" : "Next round", "play")];
    case "gameOver":
      return [
        btn(h, "go", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const r = s.room;
  if (g.phase === "gameOver") {
    const together = g.teams.length === 1;
    const won = g.wins.reduce((a, b) => a + b, 0);
    return [
      h.div([h.Class("over")], [
        confetti(h, r),
        h.div([h.Class("ag-over")], [
          together
            ? h.div([h.Class("panel winner in")], [h.div([h.Class("big")], ["🕵️"]), h.h1([], [`You won ${won} of ${g.round} ${g.round === 1 ? "round" : "rounds"}!`])])
            : winnerCard(h, r, g.wins),
          teamsStrip(h, r, g, "final"),
        ]),
      ]),
      tvControls(m, h, g),
      "",
    ];
  }
  const over = g.phase === "roundOver";
  const [big, small] = endLine(r, g);
  const top = over
    ? h.div([h.Class("ag-end in")], [h.h1([h.Class("headline")], [big]), h.p([h.Class("subline")], [small])])
    : h.div([h.Class("ag-top")], [clueBanner(h, r, g, "ag-on-tv"), hitBanner(h, r, g), g.phase === "guess" && hasClock(g) ? pie(h, g, m.now, "ag-pie") : null]);
  return [
    h.div([h.Class(`ag-tv ${over ? "ag-over-round" : ""}`)], [
      h.div([h.Class("ag-main")], [top, grid(h, r, g, { where: "tv", tappable: g.phase === "guess", key: over })]),
      h.div([h.Class("ag-side")], [
        h.div([h.Class("ag-round")], [g.opts.rounds > 1 ? `Round ${g.round} of ${g.opts.rounds}` : "Agent Grid"]),
        teamsStrip(h, r, g),
        g.phase === "guess" ? h.p([h.Class("ag-howto")], ["Tap a card to point at it. Tap it again to open it."]) : null,
      ]),
    ]),
    tvControls(m, h, g),
    g.phase === "clue" ? "Only the clue givers' phones show the secret cards." : g.phase === "guess" ? "Your card: keep going. Anyone else's: turn over." : "",
  ];
};

const lobbyOpts = (h: H, o: P.Opts, opt: (key: string) => (v: P.Opts[string]) => Message): Html[] => [
  seg(h, "Cards", ["pictures", "words"], o.deck, opt("deck"), (v) => (v === "words" ? "🔤 Words" : "🖼️ Pictures")),
  seg(h, "Grid", [16, 20, 25], o.size, opt("size"), (v) => (v === 16 ? "4 × 4" : v === 20 ? "5 × 4" : "5 × 5")),
  seg(h, "Rounds", [1, 2, 3], o.rounds, opt("rounds")),
  seg(h, "Guess clock", [0, 60, 90, 120], o.seconds, opt("seconds"), (v) => (v ? `${v}s` : "Off")),
  seg(h, "The Alarm", ["skip", "out"], o.alarm, opt("alarm"), (v) => (v === "out" ? "Team is out" : "Miss a turn")),
  seg(h, "Type the clue", [true, false], o.typed, opt("typed"), yesNo),
];

// ---------- PHONE ----------

const cluePad = (m: Model, h: H, g: V): [Html[], Html[]] => {
  const word = m.inputs[WORD_KEY] ?? "";
  const n = Number(m.inputs[COUNT_KEY] ?? 0);
  const typed = g.opts.typed;
  // the same check the server makes, so the clue giver sees it before sending
  const problem = typed ? clueProblem(word, g.cards.map((c) => ({ ...c, owner: c.owner ?? "none" }))) : null;
  const ready = n > 0 && (!typed || word.trim() !== "") && !problem;
  const act = gameAct({ a: "agClue", word: typed ? word.trim() : "", count: n });
  return [
    [
      typed
        ? // "done" on the keyboard sends only a finished clue; before a count is picked it just keeps the word
        h.form([h.Class("ag-clueform"), h.OnSubmit(ready ? Message.SubmittedText({ key: WORD_KEY, act, clear: [COUNT_KEY] }) : Message.Completed())], [
            h.input([
              h.Id("ag-word"), h.Class("field"), h.Value(word), h.OnInput((value) => Message.ChangedText({ key: WORD_KEY, value, max: 24 })),
              h.Placeholder("One word"), h.Maxlength(24), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Your clue word"),
            ]),
          ])
        : h.p([h.Class("count-note")], ["Say your word out loud, then tap how many cards it's for."]),
      problem ? h.p([h.Class("ag-warn")], [problem]) : null,
      h.div(
        [h.Class("ag-counts"), h.Role("radiogroup"), h.AriaLabel("How many cards?")],
        COUNTS.map((k) =>
          h.button([h.Type("button"), h.Class(n === k ? "on" : ""), h.Role("radio"), h.AriaChecked(n === k), h.OnClick(Message.ChangedText({ key: COUNT_KEY, value: String(k), max: 2 }))], [String(k)]),
        ),
      ),
    ],
    [
      h.button(
        [h.Class("btn go xl block"), h.Type("button"), h.Disabled(!ready), h.OnClick(Message.SubmittedText({ key: typed ? WORD_KEY : COUNT_KEY, act, clear: [WORD_KEY, COUNT_KEY] }))],
        [icon(h, "talk"), "Give clue"],
      ),
    ],
  ];
};

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const r = s.room;
  const t = teamOf(r, g.turn);
  const mine = myTeamsTurn(g, me);
  switch (g.phase) {
    case "clue": {
      if (g.isGiver && giverFor(g, g.turn) === me.id)
        return ((): [Html[], Html[]] => {
          const [main, foot] = cluePad(m, h, g);
          return [[say(h, "Your turn to give a clue!", `Find the ${teamOf(r, me.team).emoji} cards. Not the 🚨!`), grid(h, r, g, { where: "phone", tappable: false, key: true }), ...main], foot];
        })();
      if (g.isGiver)
        return [[say(h, `${t.name} are thinking`, "Here's the secret key. Don't show anyone!"), grid(h, r, g, { where: "phone", tappable: false, key: true })], []];
      return [
        [
          say(h, mine ? "Get ready!" : `${t.name}' turn`, mine ? `${nameOf(r, giverFor(g, g.turn), "Your clue giver")} is thinking of a clue.` : "Listen for their clue."),
          hitBanner(h, r, g),
          grid(h, r, g, { where: "phone", tappable: false, key: false }),
        ],
        [],
      ];
    }
    case "guess": {
      if (g.isGiver)
        return [
          [clueBanner(h, r, g, "ag-on-phone"), say(h, mine ? "Your team is guessing" : `${t.name} are guessing`, "No hints now! Just watch."), grid(h, r, g, { where: "phone", tappable: false, key: true })],
          [],
        ];
      if (mine)
        return [
          [
            clueBanner(h, r, g, "ag-on-phone"),
            hasClock(g) ? h.div([h.Class("ag-who")], [pie(h, g, m.now, "ag-pie sm")]) : null,
            h.p([h.Class("count-note")], [g.pointed === null ? "Tap a card to point. Tap again to open it." : "Tap it again to open it!"]),
            grid(h, r, g, { where: "phone", tappable: true, key: false }),
          ],
          [btn(h, "stop block", G({ a: "agStop" }), "We're done", "stop", g.pausedLeft !== null)],
        ];
      // the helper can tap for the guessing team, as the TV can (their phone fell asleep)
      return [[clueBanner(h, r, g, "ag-on-phone"), say(h, `${t.name} are guessing`, s.controller ? "Watch the big screen! You can tap for them." : "Watch the big screen!"), grid(h, r, g, { where: "phone", tappable: s.controller, key: false })], []];
    }
    case "roundOver": {
      const [big, small] = endLine(r, g);
      const amGiver = g.givers.some((x) => x.pid === me.id);
      return [
        [say(h, big, small, "h1"), grid(h, r, g, { where: "phone", tappable: false, key: true })],
        amGiver ? [btn(h, "go xl block", G({ a: "next" }), g.finalRound ? "See who won" : "Next round", "play")] : [],
      ];
    }
    case "gameOver":
      return [phoneOver(h, r, me, g.wins), []];
  }
};

const helper = (m: Model, h: H, _s: P.State, g: V): Html[] => {
  switch (g.phase) {
    case "clue":
      return [btn(h, "plain sm", G({ a: "agSkipGiver" }), "New clue giver", "skip")];
    case "guess":
      return [
        hasClock(g) ? btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause") : null,
        btn(h, "stop sm", G({ a: "agStop" }), "End turn", "stop"),
      ];
    case "roundOver":
      return [btn(h, "go sm", G({ a: "next" }), g.finalRound ? "See who won" : "Next round", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

// ---------- sounds and buzzes ----------

const beep = (freq: number, dur: number, wave: OscillatorType = "sine", vol = 0.22): Cue => ({ kind: "beep", freq, dur, wave, vol });
const HIT_BEEPS: Record<Hit, Cue[]> = {
  mine: [beep(660, 0.09), beep(990, 0.16)],
  none: [beep(330, 0.22, "triangle")],
  theirs: [beep(392, 0.12, "triangle"), beep(262, 0.24, "triangle")],
  alarm: [beep(880, 0.14, "square", 0.16), beep(620, 0.14, "square", 0.16), beep(880, 0.14, "square", 0.16), beep(620, 0.24, "square", 0.16)],
};

const cues = (prev: V | null, g: V, { onTv, me, state }: { onTv: boolean; me: P.PlayerView | null; state: P.State }): Cue[] => {
  const out: Cue[] = [];
  if (!prev) return out;
  const r = state.room;
  const flipped = g.last && g.last.at !== prev.last?.at ? g.last : null;
  if (onTv && flipped) {
    out.push(...HIT_BEEPS[flipped.hit]);
    const owner = g.cards.find((c) => c.id === flipped.card)?.owner;
    if (g.phase !== "roundOver")
      out.push({ kind: "say", text: flipped.hit === "theirs" ? theirsLine(teamOf(r, typeof owner === "number" ? owner : null).name) : HIT_LINES[flipped.hit] });
  }
  if (onTv && g.phase === "roundOver" && prev.phase !== "roundOver") out.push({ kind: "say", text: endLine(r, g)[0] });
  if (onTv && g.clue && g.clue.at !== prev.clue?.at && g.clue.word) out.push({ kind: "say", text: clueLine(g.clue.word, g.clue.count) });
  if (me) {
    const myGiverTurn = g.phase === "clue" && giverFor(g, g.turn) === me.id;
    const wasMine = prev.phase === "clue" && giverFor(prev, prev.turn) === me.id;
    const newRound = g.round !== prev.round || (prev.phase === "gameOver" && g.phase === "clue");
    if (myGiverTurn && !wasMine) out.push({ kind: "phone", cue: "turn" });
    else if (newRound && g.isGiver) out.push({ kind: "phone", cue: "secret" }); // the key just arrived
    if (g.phase === "guess" && prev.phase !== "guess" && g.turn === me.team && !g.isGiver) out.push({ kind: "phone", cue: "nudge" });
    if (flipped && flipped.team === me.team) out.push({ kind: "phone", cue: flipped.hit === "mine" ? "yay" : "oops" });
  }
  return out;
};

export const AgentGridUi: GameUi<V> = { piece, lobbyOpts, tv, phone, helper, cues };
