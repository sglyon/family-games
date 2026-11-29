// Charades on the TV and phones.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import { G, confirm, gameAct, roomAct, type Model } from "../main";
import { btn, confetti, giverTag, icon, phoneOver, pie, playerOf, plural, say, seg, slips, stage, teamOf, teamPill, winnerCard, yesNo, type IconName, turnCues } from "../ui";
import type { GameUi, H } from "./types";

type V = P.CharadesView;

const CATS: Record<P.CharadesCat, { label: string; icon: IconName }> = {
  animal: { label: "Animal", icon: "paw" },
  action: { label: "Doing something", icon: "act" },
  person: { label: "Person", icon: "person" },
  thing: { label: "Thing", icon: "box" },
  sport: { label: "Sport or game", icon: "ball" },
};

/** The charades deck, drawn as a board-game piece: three fanned cards, the top one striped. */
export const deckPiece = (h: H, size: string, cls = ""): Html =>
  h.div(
    [h.Class(`deck ${cls}`), h.Style({ "--deck": size }), h.AriaHidden(true)],
    [
      h.svg(
        [h.ViewBox("0 0 220 200")],
        [
          h.rect([h.X("52"), h.Y("30"), h.Width("112"), h.Height("150"), h.Rx("16"), h.Fill("#e2572b"), h.Stroke("#3b2314"), h.StrokeWidth("8"), h.Transform("rotate(-14 108 105)")]),
          h.rect([h.X("56"), h.Y("26"), h.Width("112"), h.Height("150"), h.Rx("16"), h.Fill("#2f8f83"), h.Stroke("#3b2314"), h.StrokeWidth("8"), h.Transform("rotate(9 112 101)")]),
          h.rect([h.X("54"), h.Y("22"), h.Width("112"), h.Height("150"), h.Rx("16"), h.Fill("#fff6df"), h.Stroke("#3b2314"), h.StrokeWidth("8")]),
          h.rect([h.X("58"), h.Y("26"), h.Width("104"), h.Height("9"), h.Fill("#e2572b")]),
          h.rect([h.X("58"), h.Y("35"), h.Width("104"), h.Height("9"), h.Fill("#f29a24")]),
          h.rect([h.X("58"), h.Y("44"), h.Width("104"), h.Height("9"), h.Fill("#f6c63c")]),
          h.rect([h.X("58"), h.Y("53"), h.Width("104"), h.Height("9"), h.Fill("#2f8f83")]),
          h.path([h.D("M54 62h112"), h.Stroke("#3b2314"), h.StrokeWidth("6")]),
          h.g(
            [h.Transform("translate(74 74) scale(3)"), h.Fill("none"), h.Stroke("#3b2314"), h.StrokeWidth("2.6"), h.StrokeLinecap("round"), h.StrokeLinejoin("round")],
            [
              h.path([h.D("M12 2.8a2 2 0 1 1 0 4 2 2 0 0 1 0-4z")]),
              h.path([h.D("M12 9v6")]),
              h.path([h.D("M12 15l-3.5 5.5")]),
              h.path([h.D("M12 15l3.5 5.5")]),
              h.path([h.D("M5 6l7 4.5L19 6")]),
            ],
          ),
        ],
      ),
    ],
  );

/** The one rule of charades, on the same card as a Name Game round rule. */
const actRule = (h: H, cls = ""): Html =>
  h.div(
    [h.Class(`rule ${cls}`)],
    [h.span([h.Class("glyph")], [icon(h, "act")]), h.div([], [h.b([], ["Act it out"]), h.small([], ["No talking, no sounds!"])])],
  );

/** "It's an animal" hint, when the category is shown. */
const catChip = (h: H, cat: P.CharadesCat | null, cls = ""): Html =>
  cat
    ? h.div(
        [h.Key(`cat-${cat}`), h.Class(`cat in ${cls}`)],
        [h.span([h.Class("glyph")], [icon(h, CATS[cat].icon)]), h.span([h.Class("lbl")], [CATS[cat].label])],
      )
    : null;

const roundNote = (g: V) => `Round ${g.round + 1} of ${g.opts.rounds}`;
const nextLabel = (g: V) => (g.isLastTurn ? "See who won" : "Next team");

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const r = s.room;
  const giver = playerOf(r, g.giver);
  switch (g.phase) {
    case "ready":
      return [
        stage(h, r, g, [
          giverTag(h, r, g, "big in"),
          h.div([h.Class("ready-row")], [deckPiece(h, "min(22vh, 210px)", "bob"), actRule(h, "big")]),
          h.p([h.Class("subline")], [
            giver && !giver.connected ? "Their phone is asleep. Wake it up, or skip them." : "Press START on your phone when you're ready!",
            ` ${roundNote(g)}.`,
          ]),
        ], true),
        [btn(h, "plain", G({ a: "skipGiver" }), "Skip player", "skip"), btn(h, "go", G({ a: "startTurn" }), "Start turn", "play")],
        "",
      ];
    case "turn":
      return [
        stage(h, r, g, [
          giverTag(h, r, g),
          h.div([h.Class("turn-row")], [
            pie(h, g, m.now, "big"),
            h.div([h.Class("turn-side")], [
              catChip(h, g.category, "big"),
              g.turnGot.length ? slips(h, g.turnGot, "live") : h.p([h.Class("subline")], ["Shout your guesses!"]),
            ]),
          ]),
        ], true),
        [
          btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
          btn(h, "stop", G({ a: "endTurn" }), "End turn", "stop"),
        ],
        "",
      ];
    case "turnEnd":
      return [
        stage(h, r, g, [
          h.h1([h.Class("headline")], [g.lastEnd === "host" ? "Turn over" : "Time's up!"]),
          h.p([h.Class("subline")], [`${giver?.name ?? "They"} got ${g.turnGot.length}`]),
          slips(h, g.turnGot),
          g.turnPassed.length ? h.div([h.Class("passed")], [h.span([h.Class("lbl")], ["Passed"]), slips(h, g.turnPassed, "faded")]) : null,
        ], false),
        [btn(h, "go", G({ a: "nextTurn" }), nextLabel(g), "play")],
        g.isLastTurn ? "That was the last turn." : roundNote(g),
      ];
    case "gameOver":
      return [
        h.div([h.Class("over")], [
          confetti(h, r),
          stage(h, r, g, [
            winnerCard(h, r, g.totals),
            h.p([h.Class("subline")], [`${plural(g.opts.rounds, "round")} · ${plural(g.totals.reduce((a, b) => a + b, 0), "card")} acted`]),
          ], false),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
  }
};

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const r = s.room;
  const giver = playerOf(r, g.giver);
  const turnTeam = teamOf(r, g.teamTurn);
  const guessing = me.team === g.teamTurn;
  switch (g.phase) {
    case "ready":
      if (g.isGiver)
        return [
          [say(h, "Your turn to act!", `Your team guesses. You get ${Math.ceil(g.turnMs / 1000)} seconds.`, "h1"), actRule(h)],
          [btn(h, "go xxl block", G({ a: "startTurn" }), "Start", "play")],
        ];
      return [
        [
          h.div([h.Class("big-pic"), h.Style({ "--team": turnTeam.color })], [giver?.avatar ?? "?"]),
          say(h, `${giver?.name ?? "Someone"} is up next`, guessing ? "Get ready to guess!" : "Get ready to watch."),
          h.div([h.Class("center-row")], [teamPill(h, r, g.teamTurn)]),
        ],
        [],
      ];
    case "turn":
      if (g.isGiver) {
        const c = g.card;
        return [
          [
            h.div([h.Class("turn-bar")], [pie(h, g, m.now), catChip(h, c?.cat ?? null), actRule(h)]),
            h.div(
              [h.Class("hat-lip")],
              [
                c
                  ? h.div([h.Key(c.id), h.Class("secret pulled")], [h.div([h.Class("pic")], [c.emoji]), h.div([h.Class("word")], [c.text])])
                  : h.div([h.Class("secret")], [h.div([h.Class("word")], ["…"])]),
              ],
            ),
            g.pausedLeft !== null ? h.p([h.Class("count-note")], ["Paused"]) : h.p([h.Class("count-note")], [g.turnGotCount ? `${g.turnGotCount} so far` : "Act it out!"]),
          ],
          [
            btn(h, "go xxl block", G({ a: "got", card: c?.id ?? "" }), "Got it!", "check", !c || g.pausedLeft !== null),
            h.div([h.Class("row2")], [
              g.opts.skips ? btn(h, "plain", G({ a: "skip", card: c?.id ?? "" }), "Pass", "skip", !g.canSkip) : null,
              btn(h, "plain", G({ a: "undo" }), "Oops", "undo", g.turnGotCount === 0),
            ]),
          ],
        ];
      }
      if (guessing)
        return [[say(h, "Guess!", `Shout out what ${giver?.name ?? "they"} is acting!`, "h1"), pie(h, g, m.now, "watch-pie"), catChip(h, g.category, "center")], []];
      return [[say(h, "Shh… just watch", undefined, "h1"), h.div([h.Class("center-row")], [teamPill(h, r, g.teamTurn)]), pie(h, g, m.now, "watch-pie"), catChip(h, g.category, "center")], []];
    case "turnEnd":
      return [
        [say(h, "Time's up!", `${giver?.name ?? "They"} got ${g.turnGot.length}`, "h1"), g.isGiver ? slips(h, g.turnGot) : h.p([h.Class("count-note")], ["Look at the big screen"])],
        g.isGiver ? [btn(h, "go xl block", G({ a: "nextTurn" }), g.isLastTurn ? "See who won" : "Done", "check")] : [],
      ];
    case "gameOver":
      return [phoneOver(h, r, me, g.totals), []];
  }
};

const helper = (m: Model, h: H, s: P.State, g: V): Html[] => {
  switch (g.phase) {
    case "ready":
      return [btn(h, "plain sm", G({ a: "skipGiver" }), "Skip player", "skip"), g.isGiver ? null : btn(h, "go sm", G({ a: "startTurn" }), "Start turn", "play")];
    case "turn":
      return [
        btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
        h.button([h.Class("btn stop sm"), h.Type("button"), h.OnClick(confirm("endTurn", gameAct({ a: "endTurn" })))], [icon(h, "stop"), m.armed === "endTurn" ? "Tap again" : "End turn"]),
      ];
    case "turnEnd":
      return g.isGiver ? [] : [btn(h, "go sm", G({ a: "nextTurn" }), nextLabel(g), "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

export const CharadesUi: GameUi<V> = {
  cues: turnCues,
  tracks: { think: "wagon" }, // acting turns get the funk
  piece: (h, size) => deckPiece(h, size, "gi"),
  lobbyOpts: (h, o, opt) => [
    seg(h, "Cards", ["easy", "mix", "hard"], o.deck, opt("deck"), (v) => ({ easy: "Easy", mix: "Mixed", hard: "Tricky" })[String(v)] ?? String(v)),
    seg(h, "Seconds", [30, 45, 60, 90], o.turnSeconds, opt("turnSeconds")),
    seg(h, "Rounds", [1, 2, 3, 4, 5], o.rounds, opt("rounds")),
    seg(h, "Passing", [true, false], o.skips, opt("skips"), yesNo),
    seg(h, "Show category", [true, false], o.showCategory, opt("showCategory"), yesNo),
  ],
  tv,
  phone,
  helper,
};
