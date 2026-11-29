// The Name Game on the TV and phones.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import { G, Message, confirm, gameAct, roomAct, type Model } from "../main";
import { btn, confetti, giverTag, hat, icon, phoneOver, pie, playerOf, plural, rule, say, seg, slips, stage, teamOf, teamPill, winnerCard, yesNo, turnCues } from "../ui";
import type { GameUi, H } from "./types";

type V = P.NameGameView;

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const r = s.room;
  const giver = playerOf(r, g.giver);
  const leftover = g.turnMs < g.opts.turnSeconds * 1000;
  switch (g.phase) {
    case "submit": {
      const done = r.players.filter((p) => (g.submittedBy[p.id] ?? 0) >= g.opts.namesPerPlayer).length;
      return [
        h.div(
          [h.Class("fill")],
          [
            h.h1([h.Class("headline")], ["Fill the hat!"]),
            h.p([h.Class("subline")], [`Everyone: put ${plural(g.opts.namesPerPlayer, "name")} in the hat on your phone.`]),
            hat(h, g.totalCards, "min(30vh, 300px)", "big"),
            h.div(
              [h.Class("progress")],
              r.players.map((p) => {
                const n = g.submittedBy[p.id] ?? 0;
                const full = n >= g.opts.namesPerPlayer;
                return h.div(
                  [h.Class(`p ${p.connected ? "" : "asleep"}`), h.Style({ "--team": teamOf(r, p.team).color })],
                  [
                    h.span([h.Class("av")], [p.avatar, n ? h.span([h.Class(`done ${full ? "" : "part"}`)], [full ? icon(h, "check") : String(n)]) : null]),
                    p.name,
                  ],
                );
              }),
            ),
            h.p([h.Class("subline")], [`${done} of ${r.players.length} done`]),
          ],
        ),
        [btn(h, "plain", G({ a: "fillRandom" }), "Fill the rest with pictures", "dice"), btn(h, "go", G({ a: "beginPlay" }), "Start playing", "play")],
        "Little ones can tap Surprise me for a picture card.",
      ];
    }
    case "ready":
      return [
        stage(h, r, g, [
          giverTag(h, r, g, "big in"),
          h.div([h.Class("ready-row")], [hat(h, g.hatCount, "min(22vh, 210px)"), rule(h, g, g.round, "big")]),
          h.p([h.Class("subline")], [
            giver && !giver.connected ? "Their phone is asleep. Wake it up, or skip them." : "Press START on your phone when you're ready!",
            leftover ? ` ${Math.ceil(g.turnMs / 1000)} seconds left over.` : "",
          ]),
        ], true),
        [btn(h, "plain", G({ a: "skipGiver" }), "Skip player", "skip"), btn(h, "go", G({ a: "startTurn" }), "Start turn", "play")],
        "",
      ];
    case "turn":
      return [
        stage(h, r, g, [
          giverTag(h, r, g),
          h.div([h.Class("turn-row")], [pie(h, g, m.now, "big"), h.div([h.Class("turn-side")], [hat(h, g.hatCount, "min(20vh, 190px)"), rule(h, g, g.round, "big")])]),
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
          hat(h, g.hatCount, "min(18vh, 170px)"),
        ], false),
        [btn(h, "go", G({ a: "nextTurn" }), "Next player", "play")],
        "",
      ];
    case "roundEnd":
      return [
        stage(h, r, g, [
          h.h1([h.Class("headline")], [`Round ${g.round + 1} done!`]),
          slips(h, g.turnGot),
          h.p([h.Class("subline")], ["Same names, new rule:"]),
          rule(h, g, g.round + 1, "big in"),
        ], false),
        [btn(h, "go", G({ a: "nextRound" }), `Start round ${g.round + 2}`, "play")],
        "All the names go back in the hat.",
      ];
    case "gameOver":
      return [
        h.div([h.Class("over")], [
          confetti(h, r),
          stage(h, r, g, [
            winnerCard(h, r, g.totals),
            h.p([h.Class("subline")], [g.scores.map((sc, i) => `Round ${i + 1}: ${sc.join("–")}`).join("  ·  ")]),
          ], false),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again, same hat", "undo")],
        "",
      ];
  }
};

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const r = s.room;
  const giver = playerOf(r, g.giver);
  const turnTeam = teamOf(r, g.teamTurn);
  const guessing = me.team === g.teamTurn;
  const pill = teamPill(h, r, g.teamTurn);
  switch (g.phase) {
    case "submit": {
      const need = g.opts.namesPerPlayer - g.myCards.length;
      const mine = g.myCards.length
        ? h.div(
            [h.Class("myslips")],
            g.myCards.map((c) =>
              h.button([h.Class("slip"), h.Type("button"), h.OnClick(G({ a: "unsubmit", id: c.id })), h.AriaLabel(`Take back ${c.text}`)], [c.emoji ?? "", c.text, h.span([h.Class("x")], [icon(h, "x")])]),
            ),
          )
        : null;
      if (need <= 0) return [[hat(h, g.totalCards, "min(52vw, 230px)", "in"), say(h, "All done!", "Waiting for everyone else…"), mine], []];
      return [
        [hat(h, null, "min(34vw, 150px)"), say(h, `Put ${plural(need, "name")} in the hat`, "A person, an animal, a character… anything!")],
        [
          h.form(
            [h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: "slip", act: gameAct({ a: "submit", text: (m.inputs.slip ?? "").trim() }) }))],
            [
              h.input([
                h.Id("slip"), h.Class("field"), h.Value(m.inputs.slip ?? ""), h.OnInput((value) => Message.ChangedText({ key: "slip", value, max: 40 })),
                h.Placeholder("Type a name"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("A name for the hat"),
              ]),
              h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!(m.inputs.slip ?? "").trim())], [icon(h, "plus"), "Into the hat"]),
            ],
          ),
          btn(h, "plain block", G({ a: "submit", random: true }), "Surprise me", "dice"),
          mine,
        ],
      ];
    }
    case "ready":
      if (g.isGiver)
        return [
          [say(h, "Your turn!", `Your team guesses. You get ${Math.ceil(g.turnMs / 1000)} seconds.`, "h1"), rule(h, g)],
          [btn(h, "go xxl block", G({ a: "startTurn" }), "Start", "play")],
        ];
      return [[h.div([h.Class("big-pic"), h.Style({ "--team": turnTeam.color })], [giver?.avatar ?? "?"]), say(h, `${giver?.name ?? "Someone"} is up next`, guessing ? "Get ready to guess!" : "Get ready to watch."), h.div([h.Class("center-row")], [pill]), rule(h, g)], []];
    case "turn":
      if (g.isGiver) {
        const c = g.card;
        return [
          [
            h.div([h.Class("turn-bar")], [pie(h, g, m.now), rule(h, g)]),
            h.div(
              [h.Class("hat-lip")],
              [
                c
                  ? h.div([h.Key(c.id), h.Class("secret pulled")], [c.emoji ? h.div([h.Class("pic")], [c.emoji]) : null, h.div([h.Class("word")], [c.text])])
                  : h.div([h.Class("secret")], [h.div([h.Class("word")], ["…"])]),
              ],
            ),
            g.pausedLeft !== null ? h.p([h.Class("count-note")], ["Paused"]) : null,
          ],
          [
            btn(h, "go xxl block", G({ a: "got", card: c?.id ?? "" }), "Got it!", "check", !c || g.pausedLeft !== null),
            h.div([h.Class("row2")], [
              g.opts.skips ? btn(h, "plain", G({ a: "skip", card: c?.id ?? "" }), "Skip", "skip", !g.canSkip) : null,
              btn(h, "plain", G({ a: "undo" }), "Oops", "undo", g.turnGotCount === 0),
            ]),
          ],
        ];
      }
      if (guessing)
        return [[say(h, "Guess!", `Shout out what ${giver?.name ?? "they"} ${g.round === 2 ? "acts out" : "says"}!`, "h1"), pie(h, g, m.now, "watch-pie"), rule(h, g)], []];
      return [[say(h, "Shh… just watch", undefined, "h1"), h.div([h.Class("center-row")], [pill]), pie(h, g, m.now, "watch-pie")], []];
    case "turnEnd":
      return [
        [say(h, "Time's up!", `${giver?.name ?? "They"} got ${g.turnGot.length}`, "h1"), g.isGiver ? slips(h, g.turnGot) : h.p([h.Class("count-note")], ["Look at the big screen"])],
        g.isGiver ? [btn(h, "go xl block", G({ a: "nextTurn" }), "Done", "check")] : [],
      ];
    case "roundEnd":
      return [[say(h, `Round ${g.round + 1} done!`, "Same names, new rule:", "h1"), rule(h, g, g.round + 1)], []];
    case "gameOver":
      return [phoneOver(h, r, me, g.totals), []];
  }
};

const helper = (m: Model, h: H, s: P.State, g: V): Html[] => {
  const b: Html[] = [];
  switch (g.phase) {
    case "submit": b.push(btn(h, "plain sm", G({ a: "fillRandom" }), "Fill rest", "dice"), btn(h, "go sm", G({ a: "beginPlay" }), "Start playing", "play")); break;
    case "ready": b.push(btn(h, "plain sm", G({ a: "skipGiver" }), "Skip player", "skip"), g.isGiver ? null : btn(h, "go sm", G({ a: "startTurn" }), "Start turn", "play")); break;
    case "turn":
      b.push(
        btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
        h.button([h.Class("btn stop sm"), h.Type("button"), h.OnClick(confirm("endTurn", gameAct({ a: "endTurn" })))], [icon(h, "stop"), m.armed === "endTurn" ? "Tap again" : "End turn"]),
      );
      break;
    case "turnEnd": if (!g.isGiver) b.push(btn(h, "go sm", G({ a: "nextTurn" }), "Next player", "play")); break;
    case "roundEnd": b.push(btn(h, "go sm", G({ a: "nextRound" }), "Next round", "play")); break;
    case "gameOver":
      b.push(
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      );
      break;
  }
  return b;
};

const lobbyOpts = (h: H, o: P.Opts, opt: (key: string) => (v: P.Opts[string]) => Message): Html[] => [
  seg(h, "Names each", [1, 2, 3, 4, 5], o.namesPerPlayer, opt("namesPerPlayer")),
  seg(h, "Seconds", [30, 45, 60, 90], o.turnSeconds, opt("turnSeconds")),
  seg(h, "Skips", [true, false], o.skips, opt("skips"), yesNo),
  seg(h, "Picture cards only", [false, true], o.pictureOnly, opt("pictureOnly"), yesNo),
];

export const NameGameUi: GameUi<V> = {
  cues: turnCues,
  tracks: { think: "wagon" }, // describing and acting turns get the funk
  piece: (h, size) => hat(h, null, size, "gi"),
  lobbyOpts,
  tv,
  phone,
  helper,
};
