// Odd One Out screens: the TV (turn order, timer, votes, the big reveal) and the phone
// (your secret card, your clue turn, your vote, your guess). Everything here renders a view
// the server already filtered for this screen, so nothing secret can be shown by mistake.
import type { Html } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import type { OddOneOutView } from "../../../../src/games/oddoneout/protocol";
import { G as O, confirm, roomAct, type Model } from "../../main";
import { btn, icon, pie, say, seg } from "../../ui";
import type { Cue, GameUi, H, SetOpt } from "../types";

type V = OddOneOutView;

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const byId = (s: P.State, id: string | null | undefined) => s.room.players.find((p) => p.id === id);
const names = (s: P.State, ids: readonly string[]) => {
  const ns = ids.map((id) => byId(s, id)?.name ?? "Someone");
  return ns.length <= 1 ? (ns[0] ?? "") : `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}`;
};
const oddWord = (n: number) => (n === 1 ? "one odd one out" : `${n} odd ones out`);
const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });

const av = (h: H, p: P.PlayerView | undefined, cls = ""): Html =>
  h.span([h.Class(`ooo-av ${cls} ${p && !p.connected ? "asleep" : ""}`)], [p?.avatar ?? "?"]);

const wordCard = (h: H, w: { word: string; emoji: string }, cls = ""): Html =>
  h.div([h.Class(`secret ooo-card ${cls}`)], [h.div([h.Class("pic")], [w.emoji]), h.div([h.Class("word")], [w.word])]);

const oddCard = (h: H, category: string, cls = ""): Html =>
  h.div(
    [h.Class(`secret ooo-card odd ${cls}`)],
    [h.div([h.Class("pic")], ["🕵️"]), h.div([h.Class("word")], ["You're the odd one out!"]), h.p([h.Class("hint")], [`Hint: it's ${lower(category)}. Listen, then blend in.`])],
  );

const myCard = (h: H, card: V["me"]["card"], cls = ""): Html =>
  !card ? null : card.kind === "word" ? wordCard(h, card.word, cls) : oddCard(h, card.category, cls);

/** Folded card you can peek at during clues and votes, so nobody reads it over your shoulder. */
const peek = (h: H, g: V): Html =>
  g.me.card ? h.details([h.Class("ooo-peek")], [h.summary([], [icon(h, "eye"), "Peek at my card"]), myCard(h, g.me.card, "small")]) : null;

/** Row of seated players in clue order; the speaker is raised, finished speakers dimmed. */
const order = (h: H, s: P.State, g: V): Html => {
  const n = g.seated.length || 1;
  const lap = Math.floor(g.turn / n);
  const pos = g.turn % n;
  return h.div(
    [h.Class(`ooo-order ${g.seated.length > 14 ? "many" : ""}`)],
    g.seated.map((id, i) => {
      const p = byId(s, id);
      const cls = g.phase !== "clues" ? "" : i === pos ? "now" : i < pos ? "done" : "";
      return h.div([h.Class(`ooo-seat ${cls}`)], [av(h, p), h.span([h.Class("nm")], [p?.name ?? "?"])]);
    }).concat(g.laps > 1 && g.phase === "clues" ? [h.span([h.Class("ooo-lap")], [`Lap ${lap + 1} of ${g.laps}`])] : []),
  );
};

const checklist = (h: H, s: P.State, g: V, done: readonly string[]): Html =>
  h.div(
    [h.Class("progress")],
    g.seated.map((id) => {
      const p = byId(s, id);
      const ok = done.includes(id);
      return h.div(
        [h.Class(`p ${p?.connected ? "" : "asleep"}`), h.Style({ "--team": "var(--amber)" })],
        [h.span([h.Class("av")], [p?.avatar ?? "?", ok ? h.span([h.Class("done")], [icon(h, "check")]) : null]), p?.name ?? "?"],
      );
    }),
  );

/** Scoreboard: everyone in a ranked column, with this round's points. */
const scoreboard = (h: H, s: P.State, g: V, limit = 12): Html => {
  const rows = Object.entries(g.scores)
    .filter(([id]) => byId(s, id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
  const d = g.phase === "result" ? (g.reveal?.deltas ?? {}) : {};
  return h.div(
    [h.Class("panel ooo-scores")],
    rows.map(([id, n], i) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(i + 1)]),
        av(h, byId(s, id)),
        h.span([h.Class("nm")], [byId(s, id)?.name ?? "?"]),
        h.span([h.Class(d[id] ? "plus" : "")], [d[id] ? `+${d[id]}` : ""]),
        h.span([h.Class("pts")], [String(n)]),
      ]),
    ),
  );
};

/** One line per odd one: what happened to them. */
const fate = (g: V, id: string): string => {
  const r = g.reveal!;
  if (!g.caught.includes(id)) return "Got away!";
  const gs = r.guesses[id];
  if (gs?.right) return "Caught, but guessed the word!";
  return gs ? `Caught! Guessed ${gs.word.word}.` : "Caught!";
};

// ---------- TV ----------

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "reveal":
      return [
        h.div([h.Class("fill")], [
          h.h1([h.Class("headline")], ["Look at your phone!"]),
          h.p([h.Class("subline")], [`Everyone gets the same secret word, except ${oddWord(g.oddCount)}.`]),
          checklist(h, s, g, g.seen),
          h.p([h.Class("subline")], [`${g.seen.length} of ${g.seated.length} ready`]),
        ]),
        [btn(h, "go", O({ a: "beginClues" }), "Start clues", "play")],
        "Don't show anyone your phone!",
      ];
    case "clues": {
      const p = byId(s, g.speaker);
      return [
        h.div([h.Class("ooo-stage")], [
          h.div([h.Class("ooo-speaker in")], [
            av(h, p, "xl"),
            h.div([], [h.b([], [p?.name ?? "Someone"]), h.small([], [p && !p.connected ? "Phone asleep" : "Your turn for a clue"])]),
          ]),
          h.div([h.Class("turn-row")], [
            pie(h, clock(g), m.now, "big"),
            h.div([h.Class("rule big")], [
              h.span([h.Class("glyph")], [h.span([h.Class("one")], ["1"])]),
              h.div([], [h.b([], ["Say ONE word"]), h.small([], ["about your secret. Don't give it away!"])]),
            ]),
          ]),
          order(h, s, g),
        ]),
        [btn(h, "plain", O({ a: "skipClue" }), "Skip", "skip")],
        "",
      ];
    }
    case "vote":
      return [
        h.div([h.Class("fill")], [
          h.h1([h.Class("headline")], ["Who's the odd one out?"]),
          h.p([h.Class("subline")], [g.oddCount > 1 ? `There are ${g.oddCount} of them. Vote on your phone.` : "Vote on your phone."]),
          checklist(h, s, g, g.voted),
          h.p([h.Class("subline")], [`${g.voted.length} of ${g.seated.length} voted`]),
        ]),
        [btn(h, "go", O({ a: "countVotes" }), "Count the votes", "check")],
        "",
      ];
    case "guess":
      return [
        h.div([h.Class("fill")], [
          h.div([h.Class("ooo-caught in")], g.caught.map((id) => av(h, byId(s, id), "xl"))),
          h.h1([h.Class("headline")], [`Caught ${names(s, g.guessers)}!`]),
          h.p([h.Class("subline")], [`${g.guessers.length > 1 ? "They were odd ones out" : "That was an odd one out"}. Guess the secret word to steal some points!`]),
          tallyRow(h, s, g),
        ]),
        [btn(h, "plain", O({ a: "endGuessing" }), "Stop guessing", "stop")],
        "Guessing on their phone…",
      ];
    case "result":
      return [resultBoard(h, s, g), [btn(h, "go", O({ a: "nextRound" }), g.round >= g.rules.rounds ? "See who won" : "Next round", "play")], `Round ${g.round} of ${g.rules.rounds}`];
    case "gameOver": {
      const top = Math.max(0, ...Object.values(g.scores));
      const winners = Object.keys(g.scores).filter((id) => g.scores[id] === top && byId(s, id));
      return [
        h.div([h.Class("ooo-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
            h.div([h.Class("big")], winners.slice(0, 4).map((id) => byId(s, id)?.avatar ?? "?")),
            h.h1([], [winners.length > 1 ? `${names(s, winners)} tie!` : `${names(s, winners)} wins!`]),
          ]),
          scoreboard(h, s, g, 10),
        ]),
        [btn(h, "go", O({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

const tallyRow = (h: H, s: P.State, g: V): Html => {
  const t = g.tally ?? {};
  const ids = Object.keys(t).sort((a, b) => t[b] - t[a]).slice(0, 8);
  return h.div(
    [h.Class("ooo-tally")],
    ids.map((id) => h.div([h.Class(`t ${g.caught.includes(id) ? "caught" : ""}`)], [av(h, byId(s, id)), h.b([], [String(t[id])]), h.small([], [byId(s, id)?.name ?? "?"])])),
  );
};

const resultBoard = (h: H, s: P.State, g: V): Html => {
  const r = g.reveal!;
  return h.div([h.Class("ooo-result")], [
    h.div([h.Class("ooo-reveal")], [
      h.div([h.Class("col")], [h.p([h.Class("lbl")], ["The secret word"]), wordCard(h, r.secret, "dropped")]),
      h.div([h.Class("col")], [
        h.p([h.Class("lbl")], [r.odd.length > 1 ? "The odd ones out" : "The odd one out"]),
        r.voided
          ? h.p([h.Class("subline")], ["They left the game, so nobody scores."])
          : h.div(
              [h.Class(`ooo-odds ${r.odd.length > 1 ? "many" : ""}`)],
              r.odd.map((id) =>
                h.div([h.Class("panel ooo-odd in2")], [
                  av(h, byId(s, id), "lg"),
                  h.div([], [
                    h.b([], [byId(s, id)?.name ?? "Someone"]),
                    h.small([], [r.close ? `had ${r.close.emoji} ${r.close.word}` : "had no word"]),
                    h.span([h.Class(`fate ${g.caught.includes(id) && !r.guesses[id]?.right ? "lost" : "won"}`)], [fate(g, id)]),
                  ]),
                ]),
              ),
            ),
        tallyRow(h, s, g),
      ]),
    ]),
    scoreboard(h, s, g, 8),
  ]);
};

// ---------- PHONE ----------

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated && g.phase !== "result" && g.phase !== "gameOver")
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen and figure out the word.", "h1")], []];
  switch (g.phase) {
    case "reveal": {
      const seen = g.seen.includes(me.id);
      return [
        [say(h, seen ? "Shh, it's a secret!" : "Your secret card", seen ? "Waiting for everyone…" : "Don't show anyone!"), myCard(h, g.me.card, "pulled")],
        seen ? [] : [btn(h, "go xl block", O({ a: "seen" }), "Got it!", "check")],
      ];
    }
    case "clues": {
      if (g.speaker === me.id)
        return [
          [h.div([h.Class("turn-bar")], [pie(h, clock(g), m.now), say(h, "Your turn!", "Say ONE word about your secret.")]), myCard(h, g.me.card, "small")],
          [btn(h, "go xxl block", O({ a: "doneClue" }), "Done", "check")],
        ];
      const p = byId(s, g.speaker);
      const n = g.seated.length || 1;
      const myTurn = g.seated.indexOf(me.id);
      const away = (myTurn - (g.turn % n) + n) % n;
      return [
        [
          h.div([h.Class("big-pic"), h.Style({ "--team": "var(--amber)" })], [p?.avatar ?? "?"]),
          say(h, `Listen to ${p?.name ?? "them"}`, away === 1 ? "You're next! Think of a word." : "What's their word telling you?"),
          pie(h, clock(g), m.now, "watch-pie small"),
        ],
        [peek(h, g)],
      ];
    }
    case "vote": {
      const others = g.seated.filter((id) => id !== me.id);
      return [
        [
          say(h, g.oddCount > 1 ? `Who's odd? (${g.oddCount} are)` : "Who's the odd one out?", g.me.vote ? `You picked ${byId(s, g.me.vote)?.name}. Tap someone else to change.` : "Tap who you think it is."),
          h.div(
            [h.Class(`ooo-vote ${others.length > 8 ? "many" : ""}`)],
            others.map((id) => {
              const p = byId(s, id);
              return h.button(
                [h.Type("button"), h.Class(g.me.vote === id ? "on" : ""), h.OnClick(O({ a: "vote", pid: id }))],
                [h.span([h.Class("e")], [p?.avatar ?? "?"]), h.span([h.Class("nm")], [p?.name ?? "?"])],
              );
            }),
          ),
        ],
        [peek(h, g)],
      ];
    }
    case "guess": {
      if (g.me.choices.length)
        return [
          [say(h, "You got caught!", "Which one is everyone's secret word? Get it right and steal points.", "h2")],
          [
            h.div(
              [h.Class("ooo-choices")],
              g.me.choices.map((w, i) => h.button([h.Type("button"), h.OnClick(O({ a: "guess", choice: i }))], [h.span([h.Class("e")], [w.emoji]), h.span([h.Class("nm")], [w.word])])),
            ),
          ],
        ];
      if (g.caught.includes(me.id) && !g.guessers.includes(me.id))
        return [[h.div([h.Class("big-pic in")], ["😅"]), say(h, "They picked you…", "…but you weren't odd! Shh, don't help them guess.")], []];
      if (g.guessers.includes(me.id)) return [[say(h, "Guess sent!", "Look at the big screen.")], []];
      return [[h.div([h.Class("big-pic in")], ["🤫"]), say(h, `${names(s, g.guessers)} is guessing`, "Don't say the word!")], []];
    }
    case "result": {
      const r = g.reveal!;
      const wasOdd = r.odd.includes(me.id);
      const d = r.deltas[me.id] ?? 0;
      return [
        [
          say(h, d > 0 ? `+${d}!` : wasOdd ? "Caught!" : "No points", wasOdd ? (r.close ? `You had ${r.close.word}. The word was:` : "You were the odd one out. The word was:") : `The odd one out: ${names(s, r.odd)}. The word was:`, "h1"),
          wordCard(h, r.secret, "small dropped"),
          h.p([h.Class("count-note")], [`You have ${plural(g.scores[me.id] ?? 0, "point")}`]),
        ],
        [],
      ];
    }
    case "gameOver": {
      const ranked = Object.entries(g.scores).sort((a, b) => b[1] - a[1]);
      const place = ranked.findIndex(([id]) => id === me.id) + 1;
      const won = place === 1 || (g.scores[me.id] ?? -1) === ranked[0]?.[1];
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : `You came ${ordinal(place)}!`, plural(g.scores[me.id] ?? 0, "point"), "h1")], []];
    }
  }
};

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** Buttons for the helper's phone (the player who runs the game when the TV is just a display). */
export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "reveal": return [btn(h, "go sm", O({ a: "beginClues" }), "Start clues", "play")];
    case "clues": return [btn(h, "plain sm", O({ a: "skipClue" }), "Skip", "skip")];
    case "vote": return [btn(h, "go sm", O({ a: "countVotes" }), "Count votes", "check")];
    case "guess": return [btn(h, "plain sm", O({ a: "endGuessing" }), "Stop guessing", "stop")];
    case "result": return [btn(h, "go sm", O({ a: "nextRound" }), "Next round", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", O({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

/** Lobby options on the TV. */
const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Odd one gets", ["blank", "close"], o.mode, set("mode"), (v) => (v === "close" ? "Close word" : "No word")),
  seg(h, "Seconds", [10, 15, 20, 30], o.clueSeconds, set("clueSeconds")),
  seg(h, "Odd ones", [0, 1, 2, 3], o.oddCount, set("oddCount"), (v) => (v === 0 ? "Auto" : String(v))),
  seg(h, "Rounds", [3, 5, 8], o.rounds, set("rounds")),
];

/** Buzz a phone when it's that player's turn to speak, and when voting or guessing starts. */
const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  if (onTv || !me || !prev) return [];
  const out: Cue[] = [];
  if (g.speaker === me.id && prev.speaker !== me.id) out.push({ kind: "buzz", pattern: [100, 60, 100, 60, 300] });
  if (g.phase !== prev.phase && (g.phase === "vote" || g.phase === "reveal")) out.push({ kind: "buzz", pattern: [120, 80, 120] });
  if (g.me.choices.length && !prev.me.choices.length) out.push({ kind: "buzz", pattern: [300] });
  return out;
};

export const OddOneOutUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🕵️"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
