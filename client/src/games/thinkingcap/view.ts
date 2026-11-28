// Thinking Cap screens: the TV stage, the guesser's forehead card, and everyone else's phone.
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import { G, Message, confirm, gameAct, roomAct, type Model } from "../../main";
import { btn, icon, pie, teamOf } from "../../ui";
import { confetti, plural, say, seg, stage } from "../../view";
import { ASK_MOTION_ATTR } from "./tilt";

type H = HtmlBuilder<Message>;
type Cap = P.ThinkingCapView;

const FLASH_MS = 900;

/** The mark that just happened, while its flash is still showing. */
const flashing = (g: Cap, now: number): P.ThinkingCapView["marks"][number] | null => {
  const last = g.marks[g.marks.length - 1];
  return last && now - last.at < FLASH_MS ? last : null;
};

const countdown = (g: Cap, now: number): number | null =>
  g.phase === "turn" && g.startsAt !== null && now < g.startsAt ? Math.ceil((g.startsAt - now) / 1000) : null;

const guesserTag = (h: H, room: P.RoomView, g: Cap, cls = ""): Html => {
  const p = room.players.find((x) => x.id === g.guesser);
  const t = teamOf(room, g.teamTurn);
  return h.div(
    [h.Class(`giver-tag ${cls}`), h.Style({ "--team": t.color })],
    [
      h.span([h.Class("av")], [p?.avatar ?? "?"]),
      h.div([], [h.b([], [p?.name ?? "Someone"]), h.small([], [`${t.emoji} ${t.name}`, p && !p.connected ? " · phone asleep" : ""])]),
    ],
  );
};

/** The two moves, drawn as a phone tipping down and up. */
const howTo = (h: H, cls = ""): Html =>
  h.div(
    [h.Class(`cap-how ${cls}`)],
    [
      h.div([h.Class("move got")], [h.span([h.Class("tip down")], [icon(h, "phone")]), h.div([], [h.b([], ["Tip down"]), h.small([], ["Got it!"])])]),
      h.div([h.Class("move pass")], [h.span([h.Class("tip up")], [icon(h, "phone")]), h.div([], [h.b([], ["Tip up"]), h.small([], ["Pass"])])]),
    ],
  );

const markTiles = (h: H, marks: Cap["marks"]): Html =>
  marks.length
    ? h.div(
        [h.Class("slips cap-marks")],
        marks.map((x, k) =>
          h.span([h.Class(`slip dropped ${x.verdict}`), h.Style({ "animation-delay": `${Math.min(k, 12) * 60}ms` })], [
            h.span([h.Class("mk")], [x.verdict === "got" ? icon(h, "check") : icon(h, "skip")]),
            `${x.emoji} ${x.word}`,
          ]),
        ),
      )
    : null;

const gotCount = (g: Cap) => g.marks.filter((x) => x.verdict === "got").length;

/** The card's back, as the TV shows it: the guesser can see the TV. */
const cardBack = (h: H, g: Cap, now: number): Html => {
  const n = countdown(g, now);
  return h.div(
    [h.Class("cap-back"), h.AriaLabel("The card is on the guesser's phone")],
    [h.span([h.Class("q")], [n !== null ? String(n) : "?"]), h.small([], [n !== null ? "Phone on forehead!" : "Look at the phone"])],
  );
};

const turnsLabel = (g: Cap) => {
  const done = Math.min(...g.turnsTaken.filter((_, i) => i < g.totals.length));
  return `Turn ${Math.min(g.opts.turnsPerTeam, done + 1)} of ${g.opts.turnsPerTeam}`;
};

// ---------- TV ----------

export const tvCap = (m: Model, h: H, s: P.State, g: Cap): [Html, Html[], string] => {
  const r = s.room;
  const guesser = r.players.find((x) => x.id === g.guesser);
  switch (g.phase) {
    case "ready":
      return [
        stage(h, r, g, [
          h.p([h.Class("subline")], [`${g.deck.emoji} ${g.deck.name} · ${turnsLabel(g)}`]),
          guesserTag(h, r, g, "big in"),
          h.p([h.Class("subline")], [
            guesser && !guesser.connected
              ? "Their phone is asleep. Wake it up, or skip them."
              : "Hold your phone on your forehead, screen out. Your team gives clues. No saying the word!",
          ]),
          howTo(h, "in2"),
        ], true),
        [btn(h, "plain", G({ a: "skipGuesser" }), "Skip player", "skip"), btn(h, "go", G({ a: "startTurn" }), "Start turn", "play")],
        "",
      ];
    case "turn": {
      const flash = flashing(g, m.now);
      return [
        stage(h, r, g, [
          guesserTag(h, r, g),
          h.div([h.Class("turn-row cap-turn")], [
            pie(h, g, m.now, "big", countdown(g, m.now) !== null ? icon(h, "phone") : undefined),
            h.div([h.Class("turn-side")], [
              h.div([h.Class(`cap-score ${flash ? `flash ${flash.verdict}` : ""}`)], [h.b([], [String(gotCount(g))]), h.small([], ["got it"])]),
              cardBack(h, g, m.now),
            ]),
          ]),
          markTiles(h, g.marks.slice(-6)),
        ], true),
        [
          btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
          btn(h, "stop", G({ a: "endTurn" }), "End turn", "stop"),
        ],
        "Teammates can tap Got it or Pass on their phones too.",
      ];
    }
    case "turnEnd":
      return [
        stage(h, r, g, [
          h.h1([h.Class("headline")], [g.lastEnd === "host" ? "Turn over" : "Time's up!"]),
          h.p([h.Class("subline")], [`${guesser?.name ?? "They"} got ${gotCount(g)}`]),
          markTiles(h, g.marks),
        ], false),
        [btn(h, "go", G({ a: "nextTurn" }), g.finalTurn ? "See who won" : "Next player", "play")],
        "",
      ];
    case "gameOver": {
      const w = teamOf(r, g.winners[0] ?? null);
      const tie = g.winners.length > 1;
      return [
        h.div([h.Class("over")], [
          confetti(h, r),
          stage(h, r, g, [
            h.div(
              [h.Class("panel winner in"), h.Style({ "--team": tie ? "#ff5fa2" : w.color })],
              [h.div([h.Class("big")], [tie ? "🤝" : w.emoji]), h.h1([], [tie ? "It's a tie!" : `${w.name} win!`])],
            ),
          ], false),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

export const tvCapOptions = (h: H, o: P.Opts, opt: (key: string) => (v: P.Opts[string]) => Message): Html =>
  h.div(
    [h.Class("panel opts")],
    [
      seg(h, "Seconds", [30, 45, 60, 90], o.turnSeconds, opt("turnSeconds")),
      seg(h, "Turns each team", [1, 2, 3, 5], o.turnsPerTeam, opt("turnsPerTeam")),
      seg(h, "Cards", ["mix", "animals", "food", "pretend", "stuff", "moves", "outside"], o.deck, opt("deck"), (v) => DECK_LABEL[String(v)] ?? String(v)),
    ],
  );

const DECK_LABEL: Record<string, string> = {
  mix: "🎲 Mix", animals: "🐘 Animals", food: "🍕 Food", pretend: "🧙 Pretend", stuff: "🎈 Stuff", moves: "💃 Moves", outside: "🌈 Outside",
};

// ---------- PHONE ----------

/** The guesser's phone: the card faces out, as big as the screen allows. */
const forehead = (m: Model, h: H, g: Cap): Html => {
  const n = countdown(g, m.now);
  const flash = flashing(g, m.now);
  const c = g.card;
  const body: Html[] =
    g.pausedLeft !== null
      ? [h.div([h.Class("face-word")], ["Paused"])]
      : n !== null
        ? [h.div([h.Class("face-count")], [String(n)]), h.div([h.Class("face-hint")], ["On your forehead!"])]
        : flash
          ? [h.div([h.Class("face-flash")], [icon(h, flash.verdict === "got" ? "check" : "skip")]), h.div([h.Class("face-word")], [flash.verdict === "got" ? "Got it!" : "Pass"])]
          : c
            ? [h.div([h.Key(c.id), h.Class("face-pic pulled")], [c.emoji]), h.div([h.Class("face-word")], [c.word])]
            : [];
  return h.div(
    [h.Class(`cap-face ${flash && n === null ? `flash ${flash.verdict}` : ""}`), h.Role("img"), h.AriaLabel(c && n === null ? c.word : "Get ready")],
    [
      h.div([h.Class("face-in")], body),
      h.div([h.Class("face-bar")], [
        pie(h, g, m.now, "face-pie"),
        h.button([h.Class("btn plain"), h.Type("button"), h.OnClick(G({ a: "mark", card: c?.id ?? "", verdict: "pass" })), h.Disabled(!c || n !== null)], [icon(h, "skip"), "Pass"]),
        h.button([h.Class("btn go"), h.Type("button"), h.OnClick(G({ a: "mark", card: c?.id ?? "", verdict: "got" })), h.Disabled(!c || n !== null)], [icon(h, "check"), "Got it"]),
      ]),
    ],
  );
};

export const phoneCap = (m: Model, h: H, s: P.State, me: P.PlayerView, g: Cap): [Html[], Html[]] => {
  const r = s.room;
  const guesser = r.players.find((x) => x.id === g.guesser);
  const turnTeam = teamOf(r, g.teamTurn);
  const myTeam = me.team === g.teamTurn;
  const teamPill = h.span([h.Class("pill"), h.Style({ "--team": turnTeam.color })], [h.span([], [turnTeam.emoji]), turnTeam.name]);
  switch (g.phase) {
    case "ready": {
      if (g.isGuesser) {
        const noTilt = m.motion === "denied" || m.motion === "none";
        return [
          [
            say(h, "You're guessing!", `Hold the phone on your forehead, screen out. ${Math.round(g.turnMs / 1000)} seconds.`, "h1"),
            howTo(h),
            noTilt ? h.p([h.Class("count-note")], ["Tilt doesn't work on this phone. Your team can tap Got it and Pass."]) : null,
          ],
          [
            h.button(
              [h.Class("btn go xxl block"), h.Type("button"), h.OnClick(G({ a: "startTurn" })), ...(m.motion === "ask" ? [h.DataAttribute(ASK_MOTION_ATTR.slice(5), "1")] : [])],
              [icon(h, "play"), "Start"],
            ),
          ],
        ];
      }
      return [
        [
          h.div([h.Class("big-pic"), h.Style({ "--team": turnTeam.color })], [guesser?.avatar ?? "?"]),
          say(h, `${guesser?.name ?? "Someone"} is guessing next`, myTeam ? "Get ready to give clues!" : "Get ready to watch."),
          h.div([h.Class("center-row")], [teamPill]),
        ],
        [],
      ];
    }
    case "turn": {
      if (g.isGuesser) return [[forehead(m, h, g)], []];
      const n = countdown(g, m.now);
      const c = g.card;
      const live = c !== null && n === null && g.pausedLeft === null;
      const card = h.div(
        [h.Class("hat-lip")],
        [
          live
            ? h.div([h.Key(c!.id), h.Class("secret pulled")], [h.div([h.Class("pic")], [c!.emoji]), h.div([h.Class("word")], [c!.word])])
            : h.div([h.Class("secret")], [h.div([h.Class("word")], [n !== null ? String(n) : g.pausedLeft !== null ? "Paused" : "…"])]),
        ],
      );
      if (g.canJudge)
        return [
          [h.div([h.Class("turn-bar")], [pie(h, g, m.now), say(h, "Give clues!", `Don't say the word. ${guesser?.name ?? "They"} guesses.`)]), card],
          [
            h.div([h.Class("row2 cap-judge")], [
              btn(h, "plain", G({ a: "mark", card: c?.id ?? "", verdict: "pass" }), "Pass", "skip", !live),
              btn(h, "go", G({ a: "mark", card: c?.id ?? "", verdict: "got" }), "Got it", "check", !live),
            ]),
            btn(h, "ghost-ink sm block", G({ a: "undo" }), "Oops, undo", "undo", g.marks.length === 0),
          ],
        ];
      return [[h.div([h.Class("turn-bar")], [pie(h, g, m.now), say(h, "Shh… just watch")]), card, h.div([h.Class("center-row")], [teamPill])], []];
    }
    case "turnEnd":
      return [
        [say(h, g.lastEnd === "host" ? "Turn over" : "Time's up!", `${guesser?.name ?? "They"} got ${plural(gotCount(g), "card")}`, "h1"), g.isGuesser ? markTiles(h, g.marks) : h.p([h.Class("count-note")], ["Look at the big screen"])],
        g.isGuesser ? [btn(h, "go xl block", G({ a: "nextTurn" }), "Done", "check")] : [],
      ];
    case "gameOver": {
      const won = me.team !== null && g.winners.includes(me.team);
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "Your team won!" : "Good game!", `${teamOf(r, me.team).name}: ${me.team !== null ? (g.totals[me.team] ?? 0) : 0}`, "h1")], []];
    }
  }
};

export const helperCap = (m: Model, h: H, g: Cap): Html[] => {
  switch (g.phase) {
    case "ready":
      return [btn(h, "plain sm", G({ a: "skipGuesser" }), "Skip player", "skip"), g.isGuesser ? null : btn(h, "go sm", G({ a: "startTurn" }), "Start turn", "play")];
    case "turn":
      return [
        btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
        h.button([h.Class("btn stop sm"), h.Type("button"), h.OnClick(confirm("endTurn", gameAct({ a: "endTurn" })))], [icon(h, "stop"), m.armed === "endTurn" ? "Tap again" : "End turn"]),
      ];
    case "turnEnd":
      return g.isGuesser ? [] : [btn(h, "go sm", G({ a: "nextTurn" }), g.finalTurn ? "See who won" : "Next player", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};
