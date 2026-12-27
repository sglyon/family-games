// Secret Location screens. TV: the clock, whose turn it is to ask, and every place it could be (so the
// spy has something to go on), then the votes and the big reveal. Phone: your card face down until you
// tap it (so a shared phone can be passed round), who to ask, "Call a vote", and the spy's guess.
// Everything here renders a view the server already filtered for this screen.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { SecretLocView, SlCard, SlOutcome, SlPlace } from "../../../src/games/secretloc/protocol";
import { G, confirm, gameAct, roomAct, type Message, type Model } from "../main";
import { seatsOf } from "../guests";
import { andList, btn, cappedNote, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = SecretLocView;

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });

/** The spinner with minutes on the hub ("5:56"): a round lasts minutes, not seconds. */
const timer = (h: H, g: V, now: number, cls = ""): Html => {
  const left = g.pausedLeft ?? (g.deadline ? Math.max(0, g.deadline - now) : g.turnMs);
  const secs = Math.ceil(left / 1000);
  const hub = g.pausedLeft !== null ? icon(h, "pause") : secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : String(secs);
  return pie(h, clock(g), now, `sl-timer ${cls}`, h.span([h.Class(secs >= 60 ? "mins" : "")], [hub]));
};
const byId = (s: P.State, id: string | null | undefined) => playerOf(s.room, id);
const names = (s: P.State, ids: readonly string[]) => andList(ids.map((id) => nameOf(s.room, id)));
const spyWord = (n: number) => (n === 1 ? "the spy" : "the spies");
const Spy = (n: number) => (n === 1 ? "The spy" : "The spies");

// ---------- lines the TV reads aloud (fixed words, so `npm run voices:warm` can say them ahead) ----------

export const SL_LINES = {
  peek: "Look at your phone. Tap to peek, and keep it secret!",
  ask: "Let the questions begin! Who is the spy?",
  accuse: "Somebody called a vote! Is it the spy? Vote yes or no on your phone.",
  keepGoing: "Not enough yes votes. Keep asking!",
  lastVote: "Time's up! Everybody vote. Who is the spy?",
  left: "The spy left the game, so nobody scores this round.",
} as const;

/** The reveal line: where we were and who won. */
export const placeLine = (place: string, winner: "agents" | "spies", spies = 1): string =>
  `We were at the ${place}! ${winner === "agents" ? "The agents win!" : spies > 1 ? "The spies win!" : "The spy wins!"}`;

// ---------- pieces ----------

const av = (h: H, p: P.PlayerView | undefined, cls = ""): Html =>
  h.span([h.Class(`sl-av ${cls} ${p && !p.connected ? "asleep" : ""}`)], [p?.avatar ?? "?"]);

const placeTile = (h: H, p: SlPlace, cls = ""): Html =>
  h.div([h.Class(`sl-tile ${cls}`)], [h.span([h.Class("e")], [p.emoji]), h.span([h.Class("nm")], [p.name])]);

const cardFace = (h: H, card: SlCard, cls = ""): Html =>
  card.kind === "spy"
    ? h.div([h.Class(`secret sl-card spy ${cls}`)], [
        h.div([h.Class("pic")], ["🕵️"]),
        h.div([h.Class("word")], ["You're the spy!"]),
        h.p([h.Class("hint")], ["You don't know the place. Listen, blend in, and figure it out."]),
      ])
    : h.div([h.Class(`secret sl-card ${cls}`)], [
        h.div([h.Class("pic")], [card.place.emoji]),
        h.div([h.Class("word")], [card.place.name]),
        h.p([h.Class("role")], [h.span([], ["You are the"]), h.b([], [`${card.role.emoji} ${card.role.name}`])]),
      ]);

/** The card face down. A fresh one (closed) for every player and round, so a passed phone never
 *  opens on the last person's secret. */
const peekCard = (h: H, me: P.PlayerView, g: V, label = "Tap to peek"): Html =>
  g.me.card
    ? h.details(
        [h.Key(`sl-${me.id}-${g.round}`), h.Class("sl-peek")],
        [h.summary([], [h.span([h.Class("back")], ["🗺️"]), h.span([h.Class("lbl")], [label])]), cardFace(h, g.me.card, "small")],
      )
    : null;

const scoreboard = (h: H, s: P.State, g: V, limit = 10): Html => {
  const rows = Object.entries(g.scores).filter(([id]) => byId(s, id)).sort((a, b) => b[1] - a[1]).slice(0, limit);
  const d = g.phase === "reveal" ? (g.reveal?.deltas ?? {}) : {};
  return h.div(
    [h.Class("panel sl-scores")],
    rows.map(([id, n], i) =>
      h.div([h.Key(id), h.Class("row")], [
        h.span([h.Class("rk")], [String(i + 1)]),
        av(h, byId(s, id)),
        h.span([h.Class("nm")], [byId(s, id)?.name ?? "?"]),
        h.span([h.Class(d[id] ? "plus" : "")], [d[id] ? `+${d[id]}` : ""]),
        h.span([h.Class("pts")], [String(n)]),
      ]),
    ),
  );
};

/** What happened, as a headline. */
export const outcomeLine = (s: P.State, o: SlOutcome, spies: number): string => {
  const who = nameOf(s.room, o.who);
  switch (o.how) {
    case "caught": return `${who} was a spy! The agents win!`;
    case "wrongPick": return `${who} wasn't a spy! ${Spy(spies)} ${spies === 1 ? "wins" : "win"}!`;
    case "guessed": return `${who} named the place! ${Spy(spies)} ${spies === 1 ? "wins" : "win"}!`;
    case "badGuess": return `${who} guessed ${o.guess?.name ?? "wrong"}. Wrong! The agents win!`;
    case "escaped": return `Nobody got picked. ${Spy(spies)} got away!`;
    case "left": return SL_LINES.left;
  }
};

/** A grid of players to tap (who to ask, who to accuse, who to vote for). */
const pickGrid = (
  h: H,
  s: P.State,
  ids: readonly string[],
  onPick: (id: string) => Message | null,
  opts: { on?: string | null; note?: (id: string) => string | null } = {},
): Html =>
  h.div(
    [h.Class(`sl-pick ${ids.length > 8 ? "many" : ""}`)],
    ids.map((id) => {
      const p = byId(s, id);
      const msg = onPick(id);
      const note = opts.note?.(id) ?? null;
      return h.button(
        [h.Key(id), h.Type("button"), h.Class(opts.on === id ? "on" : ""), h.Disabled(!msg), ...(msg ? [h.OnClick(msg)] : [])],
        [h.span([h.Class("e")], [p?.avatar ?? "?"]), h.span([h.Class("nm")], [p?.name ?? "?"]), note ? h.small([], [note]) : null],
      );
    }),
  );

// ---------- TV ----------

const placesBoard = (h: H, g: V): Html =>
  h.div([h.Class("sl-board")], [
    h.p([h.Class("lbl")], ["Where are we? It's one of these:"]),
    h.div([h.Class(`sl-places ${g.places.length > 18 ? "many" : ""}`)], g.places.map((p) => placeTile(h, p))),
  ]);

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "peek":
      return [
        h.div([h.Class("fill")], [
          h.h1([h.Class("headline")], ["Look at your phone!"]),
          h.p([h.Class("subline")], [`Everyone gets the same place, except ${g.spyCount === 1 ? "one spy" : `${g.spyCount} spies`}.`]),
          h.p([h.Class("subline sl-pass")], [icon(h, "phone"), "Sharing a phone? Peek, tap I've seen it, then pass it on."]),
          whosIn(h, s.room, g.seated, g.seen),
          h.p([h.Class("subline")], [`${g.seen.length} of ${g.seated.length} ready`]),
        ]),
        [btn(h, "go", G({ a: "slBegin" }), "Start questions", "play")],
        "Don't show anyone your phone!",
      ];
    case "ask": {
      const p = byId(s, g.asker);
      const paused = g.pausedLeft !== null;
      return [
        h.div([h.Class("sl-stage")], [
          h.div([h.Class("sl-asker in")], [
            timer(h, g, m.now, "big"),
            av(h, p, "xl"),
            h.div([], [
              h.b([], [p?.name ?? "Someone"]),
              h.small([], [paused ? "Paused" : p && !p.connected ? "Phone asleep" : "Ask anyone a question!"]),
            ]),
          ]),
          placesBoard(h, g),
          h.p([h.Class("sl-hint")], [`${plural(g.asked, "question")} so far. Think you know ${spyWord(g.spyCount)}? Call a vote on your phone.`]),
        ]),
        [
          btn(h, "plain", G({ a: "slPause" }), paused ? "Resume" : "Pause", paused ? "play" : "pause"),
          btn(h, "plain", G({ a: "slNewAsker" }), "New asker", "shuffle"),
          btn(h, "go", G({ a: "slTimeUp" }), "Vote now", "check"),
        ],
        "",
      ];
    }
    case "accuse": {
      const a = g.accusation!;
      return [
        h.div([h.Class("fill")], [
          h.div([h.Class("sl-accuse in")], [av(h, byId(s, a.by), "lg"), h.span([h.Class("arrow")], ["👉"]), av(h, byId(s, a.suspect), "xl")]),
          h.h1([h.Class("headline")], [`${nameOf(s.room, a.by)} thinks ${nameOf(s.room, a.suspect)} is the spy!`]),
          h.p([h.Class("subline")], ["Vote on your phone: yes or no? More than half yes, and they're picked."]),
          whosIn(h, s.room, g.seated.filter((id) => id !== a.suspect), a.voted, "var(--orange)"),
          h.p([h.Class("subline")], [`${a.voted.length} of ${a.jurors} voted`]),
        ]),
        [btn(h, "go", G({ a: "slCloseVote" }), "Count the votes", "check")],
        "The clock is stopped",
      ];
    }
    case "lastVote":
      return [
        h.div([h.Class("fill")], [
          h.h1([h.Class("headline")], ["Time's up!"]),
          h.p([h.Class("subline")], [`Everybody vote on your phone: who is ${spyWord(g.spyCount)}?`]),
          whosIn(h, s.room, g.seated, g.lastVoted, "var(--orange)"),
          h.p([h.Class("subline")], [`${g.lastVoted.length} of ${g.seated.length} voted`]),
        ]),
        [btn(h, "go", G({ a: "slCountLast" }), "Count the votes", "check")],
        "",
      ];
    case "reveal":
      return [revealBoard(h, s, g), [btn(h, "go", G({ a: "slNext" }), g.round >= g.rules.rounds ? "See who won" : "Next round", "play")], `Round ${g.round} of ${g.rules.rounds}`];
    case "gameOver": {
      const top = Math.max(0, ...Object.values(g.scores));
      const winners = Object.keys(g.scores).filter((id) => g.scores[id] === top && byId(s, id));
      return [
        h.div([h.Class("sl-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
            h.div([h.Class("big")], winners.slice(0, 4).map((id) => byId(s, id)?.avatar ?? "?")),
            h.h1([], [winners.length > 1 ? `${names(s, winners)} tie!` : `${names(s, winners)} wins!`]),
          ]),
          scoreboard(h, s, g),
        ]),
        [btn(h, "go", G({ a: "slAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

const revealBoard = (h: H, s: P.State, g: V): Html => {
  const r = g.reveal!;
  const o = r.outcome;
  const won = o.winner === "agents" ? "agents" : o.winner === "spies" ? "spies" : "";
  return h.div([h.Class("sl-result")], [
    h.div([h.Class("sl-reveal")], [
      h.div([h.Class("col")], [h.p([h.Class("lbl")], ["We were at the"]), placeTile(h, r.place, "big dropped")]),
      h.div([h.Class("col")], [
        h.h1([h.Class(`sl-verdict ${won}`)], [outcomeLine(s, o, r.spies.length)]),
        h.p([h.Class("lbl")], [r.spies.length > 1 ? "The spies" : "The spy"]),
        h.div([h.Class("sl-spies")], r.spies.map((id) => h.div([h.Key(id), h.Class("panel sl-spy in2")], [av(h, byId(s, id), "lg"), h.b([], [nameOf(s.room, id)])]))),
        h.div(
          [h.Class("sl-roles")],
          Object.entries(r.roles).slice(0, 16).map(([id, role]) =>
            h.span([h.Key(id), h.Class("chip")], [byId(s, id)?.avatar ?? "?", " ", nameOf(s.room, id), ": ", role.emoji, " ", role.name]),
          ),
        ),
      ]),
    ]),
    scoreboard(h, s, g, 8),
  ]);
};

// ---------- PHONE ----------

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated && g.phase !== "reveal" && g.phase !== "gameOver")
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch and listen. Can you work out the place?", "h1")], []];
  const shared = seatsOf(s).length > 0;
  switch (g.phase) {
    case "peek": {
      const seen = g.seen.includes(me.id);
      if (seen)
        return [[say(h, "Shh, it's a secret!", shared ? "Hand the phone to whoever's next." : "Waiting for everyone…", "h1"), peekCard(h, me, g, "Peek again")], []];
      return [
        [say(h, `${me.name}, your secret card`, shared ? "Only you look! Tap to peek, then hand the phone back." : "Tap to peek. Don't let anyone see!"), peekCard(h, me, g)],
        [btn(h, "go xl block", G({ a: "slSeen" }), "I've seen it", "check")],
      ];
    }
    case "ask": return askPhone(m, h, s, me, g);
    case "accuse": {
      const a = g.accusation!;
      if (a.suspect === me.id)
        return [[h.div([h.Class("big-pic in")], ["😬"]), say(h, "Everyone is voting on you!", "Stay cool…", "h1")], [peekCard(h, me, g, "Peek at my card")]];
      if (a.by === me.id)
        return [[av(h, byId(s, a.suspect), "xl"), say(h, `You picked ${nameOf(s.room, a.suspect)}`, `Waiting for votes: ${a.voted.length} of ${a.jurors}`)], []];
      const v = g.me.verdict;
      return [
        [
          h.div([h.Class("sl-accuse sm")], [av(h, byId(s, a.by)), h.span([h.Class("arrow")], ["👉"]), av(h, byId(s, a.suspect), "lg")]),
          say(h, `Is ${nameOf(s.room, a.suspect)} the spy?`, `${nameOf(s.room, a.by)} thinks so. ${v === null ? "What do you think?" : "Tap the other one to change."}`),
        ],
        [
          h.div([h.Class("sl-yesno")], [
            h.button([h.Type("button"), h.Class(`yes ${v === true ? "on" : ""}`), h.OnClick(G({ a: "slVerdict", yes: true }))], ["👍 Yes"]),
            h.button([h.Type("button"), h.Class(`no ${v === false ? "on" : ""}`), h.OnClick(G({ a: "slVerdict", yes: false }))], ["👎 No"]),
          ]),
        ],
      ];
    }
    case "lastVote": {
      const others = g.seated.filter((id) => id !== me.id);
      return [
        [
          say(h, "Who is the spy?", g.me.lastVote ? `You picked ${nameOf(s.room, g.me.lastVote)}. Tap someone else to change.` : "Time's up! Tap who you think it is."),
          pickGrid(h, s, others, (id) => G({ a: "slLastVote", pid: id }), { on: g.me.lastVote }),
        ],
        [peekCard(h, me, g, "Peek at my card")],
      ];
    }
    case "reveal": {
      const r = g.reveal!;
      const d = r.deltas[me.id] ?? 0;
      const wasSpy = r.spies.includes(me.id);
      return [
        [
          say(h, d > 0 ? `+${d}!` : "No points", outcomeLine(s, r.outcome, r.spies.length), "h1"),
          placeTile(h, r.place, "big"),
          h.p([h.Class("count-note")], [wasSpy ? "You were the spy." : `${Spy(r.spies.length)}: ${names(s, r.spies)}.`, " ", `You have ${plural(g.scores[me.id] ?? 0, "point")}.`]),
        ],
        [],
      ];
    }
    case "gameOver": {
      const ranked = Object.entries(g.scores).sort((a, b) => b[1] - a[1]);
      const place = ranked.findIndex(([id]) => id === me.id) + 1;
      const won = (g.scores[me.id] ?? -1) === ranked[0]?.[1];
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : `You came ${ordinal(place)}!`, plural(g.scores[me.id] ?? 0, "point"), "h1")], []];
    }
  }
};

const askPhone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const others = g.seated.filter((id) => id !== me.id);
  const spy = g.me.card?.kind === "spy";
  const canAccuse = !g.accusers.includes(me.id);
  const head: Html[] =
    g.asker === me.id
      ? [
          h.div([h.Class("turn-bar")], [timer(h, g, m.now), say(h, "Your turn to ask!", "Ask anyone a question out loud. Then tap who you asked.")]),
          pickGrid(h, s, others, (id) => (id === g.lastAsker && others.length > 1 ? null : G({ a: "slAsk", pid: id })), {
            note: (id) => (id === g.lastAsker && others.length > 1 ? "just asked you" : null),
          }),
        ]
      : [
          h.div([h.Class("turn-bar")], [
            timer(h, g, m.now),
            h.div([h.Class("big-pic sm")], [byId(s, g.asker)?.avatar ?? "?"]),
            say(h, `${nameOf(s.room, g.asker)} is asking`, spy ? "Listen for clues about the place!" : "Listen. Does their answer sound right?"),
          ]),
        ];
  // The spy's guess box looks just like "Call a vote", so a glance at a phone gives nothing away.
  const guess = spy
    ? h.details([h.Key(`sl-guess-${me.id}`), h.Class("sl-more")], [
        h.summary([], ["🕵️ I know the place!"]),
        h.p([h.Class("hint")], ["Tap twice to guess. Wrong, and the spy loses!"]),
        h.div(
          [h.Class("sl-guess")],
          g.places.map((p) => {
            const key = `sl-guess:${p.id}`;
            return h.button(
              [h.Key(String(p.id)), h.Type("button"), h.Class(m.armed === key ? "armed" : ""), h.OnClick(confirm(key, gameAct({ a: "slGuessPlace", place: p.id })))],
              [h.span([h.Class("e")], [p.emoji]), h.span([h.Class("nm")], [m.armed === key ? "Tap again!" : p.name])],
            );
          }),
        ),
      ])
    : null;
  return [[...head, guess, accuseGrid(m, h, s, me, g, others, canAccuse)], [peekCard(h, me, g, "Peek at my card")]];
};

/** "Call a vote": a folded list of players, two taps to accuse. */
const accuseGrid = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V, others: readonly string[], canAccuse: boolean): Html => {
  if (!canAccuse) return h.p([h.Class("count-note")], ["You've called your vote this round."]);
  return h.details([h.Key(`sl-accuse-${me.id}-${g.round}`), h.Class("sl-more")], [
    h.summary([], ["🫵 Call a vote"]),
    h.p([h.Class("hint")], ["Who's the spy? Tap twice. You get one vote call each round."]),
    h.div(
      [h.Class(`sl-pick ${others.length > 8 ? "many" : ""}`)],
      others.map((id) => {
        const key = `sl-accuse:${id}`;
        const p = byId(s, id);
        return h.button(
          [h.Key(id), h.Type("button"), h.Class(m.armed === key ? "armed" : ""), h.OnClick(confirm(key, gameAct({ a: "slAccuse", pid: id })))],
          [h.span([h.Class("e")], [p?.avatar ?? "?"]), h.span([h.Class("nm")], [m.armed === key ? "Tap again!" : (p?.name ?? "?")])],
        );
      }),
    ),
  ]);
};

const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "peek": return [btn(h, "go sm", G({ a: "slBegin" }), "Start questions", "play")];
    case "ask":
      return [
        btn(h, "plain sm", G({ a: "slPause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
        btn(h, "plain sm", G({ a: "slNewAsker" }), "New asker", "shuffle"),
        btn(h, "go sm", G({ a: "slTimeUp" }), "Vote now", "check"),
      ];
    case "accuse": return [btn(h, "go sm", G({ a: "slCloseVote" }), "Count votes", "check")];
    case "lastVote": return [btn(h, "go sm", G({ a: "slCountLast" }), "Count votes", "check")];
    case "reveal": return [btn(h, "go sm", G({ a: "slNext" }), "Next round", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "slAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Places", ["town", "adventure", "all"], o.deck, set("deck"), (v) => (v === "town" ? "Around town" : v === "adventure" ? "Adventures" : "Both")),
  seg(h, "Minutes", [4, 6, 8], o.minutes, set("minutes")),
  seg(h, "Spies", [0, 1, 2, 3], o.spies, set("spies"), (v) => (v === 0 ? "Auto" : String(v))),
  seg(h, "Rounds", [3, 5, 8], o.rounds, set("rounds")),
];

const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const entered = (ph: V["phase"]) => g.phase === ph && prev?.phase !== ph;
  if (onTv) {
    if (entered("peek")) return [{ kind: "say", text: SL_LINES.peek }];
    if (entered("ask")) return [{ kind: "say", text: prev?.phase === "accuse" ? SL_LINES.keepGoing : SL_LINES.ask }];
    if (entered("accuse")) return [{ kind: "say", text: SL_LINES.accuse }];
    if (entered("lastVote")) return [{ kind: "say", text: SL_LINES.lastVote }];
    if (entered("reveal") && g.reveal) {
      const o = g.reveal.outcome;
      return [{ kind: "say", text: o.winner === "nobody" ? SL_LINES.left : placeLine(g.reveal.place.name, o.winner, g.reveal.spies.length) }];
    }
    return [];
  }
  if (!me) return [];
  // Every phone hears the same "secret" sound when cards are dealt, spy or not.
  if (entered("peek")) return [{ kind: "phone", cue: "secret" }];
  if (!prev) return [];
  const out: Cue[] = [];
  if (g.asker === me.id && prev.asker !== me.id) out.push({ kind: "phone", cue: "turn" });
  if (entered("accuse") || entered("lastVote")) out.push({ kind: "phone", cue: "nudge" });
  if (entered("reveal") && g.reveal) out.push({ kind: "phone", cue: (g.reveal.deltas[me.id] ?? 0) > 0 ? "yay" : "oops" });
  return out;
};

export const SecretLocUi: GameUi<V> = {
  teamless: true,
  lobbyNote: (o, n) => cappedNote(n, o.spies, "spy", "spies"),
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🗺️"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
  tracks: { think: "pencil" },
  music: (g) => (g.phase === "accuse" ? { bed: "tense", intensity: 0.5 } : g.phase === "lastVote" ? { bed: "tense", intensity: 0.85 } : undefined),
};
