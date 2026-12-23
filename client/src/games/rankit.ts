// Rank It screens. TV: the topic and its items laid out like cards on the table, then the answer
// next to everyone's guess, spot by spot from the last to #1, right ones checked. Phone: tap the items from top to bottom (tap a placed one to take it back), then lock it in.
// Everything renders a view the server already filtered for this screen.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { RankItView } from "../../../src/games/rankit/protocol";
import { G, confirm, roomAct, type Model } from "../main";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = RankItView;
type Item = V["items"][number];

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });
const guessing = (g: V) => g.mode === "guess";
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const range = (g: V) => `${g.topic.hi} to ${lower(g.topic.lo)}`;
const roundLabel = (g: V) => `Round ${g.round} of ${g.rounds}`;

/** One item as a chip: picture and words. */
const chip = (h: H, it: Item, cls = ""): Html =>
  h.span([h.Class(`rank-chip ${cls}`)], [h.span([h.Class("pic")], [it.emoji ?? "•"]), h.span([h.Class("txt")], [it.text])]);

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html => {
  const d = g.phase === "reveal" ? (g.result?.deltas ?? {}) : {};
  return h.div(
    [h.Class("panel rank-scores")],
    g.standings.slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("rank-av sm")], [avatarOf(s.room, r.pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class(d[r.pid] ? "plus" : "")], [d[r.pid] ? `+${d[r.pid]}` : ""]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );
};

const topicHead = (h: H, g: V, size: "tv" | "phone"): Html =>
  h.div([h.Class(`rank-head ${size}`)], [
    h.span([h.Class("rank-topic-pic")], [g.topic.emoji]),
    h.div([], [h.h1([h.Class(size === "tv" ? "headline rank-title" : "rank-title")], [g.topic.title]), h.p([h.Class("rank-range")], [`${g.topic.hi} ➜ ${g.topic.lo}`])]),
  ]);

// ---------- TV ----------

const tvRank = (m: Model, h: H, s: P.State, g: V): Html => {
  const r = g.ranker;
  const who = guessing(g) && r
    ? h.div([h.Class("panel rank-ranker")], [
        h.span([h.Class("rank-av big")], [avatarOf(s.room, r), h.span([h.Class("shh")], ["🤫"])]),
        h.p([], [h.b([], [nameOf(s.room, r)]), ` is ranking in secret. Everyone else: guess ${nameOf(s.room, r)}'s order!`]),
      ])
    : h.div([h.Class("panel rank-ranker")], [h.span([h.Class("rank-av big")], ["👨‍👩‍👧‍👦"]), h.p([], ["Everyone ranks. Score by matching the family's order."])]);
  return h.div([h.Class("rank-tv")], [
    topicHead(h, g, "tv"),
    h.div([h.Class("rank-table")], g.items.map((it, i) => chip(h, it, `card in t${i}`))),
    h.div([h.Class("rank-wait")], [
      g.deadline !== null ? pie(h, clock(g), m.now) : null,
      who,
      h.div([h.Class("rank-who")], [h.p([h.Class("subline")], [`${g.done.length} of ${g.seated.length} locked in`]), whosIn(h, s.room, g.seated, g.done)]),
    ]),
  ]);
};

/** Most guesses the TV can show side by side and still read; past that, the best ones. */
const MAX_COLUMNS = 10;

type Row = NonNullable<V["result"]>["rows"][string];

/** Everyone's guess, best first. */
const guesses = (g: V): [string, Row][] => Object.entries(g.result!.rows).sort(([, a], [, b]) => b.points - a.points);

/** What someone put in one spot, marked right or wrong. */
const guessTile = (h: H, g: V, row: Row, spot: number, words: boolean): Html => {
  const it = g.items[row.order[spot]];
  const hit = row.hits[spot];
  return h.span([h.Class(`rank-tile ${hit ? "hit" : "miss"}`), h.Title(it.text)], [
    words ? chip(h, it) : h.span([h.Class("pic")], [it.emoji ?? it.text]),
    h.span([h.Class("mark"), h.AriaLabel(hit ? "right" : "wrong")], [icon(h, hit ? "check" : "x")]),
  ]);
};

/** The answer next to everyone's guess: one line per spot, one column per guesser. Lines land from the bottom up. */
const ladder = (h: H, s: P.State, g: V): Html => {
  const r = g.result!;
  const n = r.answer!.length;
  const all = guesses(g);
  const cols = all.slice(0, MAX_COLUMNS);
  const size = cols.length <= 3 ? "few" : cols.length <= 6 ? "some" : "lots";
  const who = guessing(g) ? "guessed" : "put";
  return h.div([h.Class(`rank-ladder ${size}`), h.Style({ "--cols": String(Math.max(1, cols.length)) })], [
    h.div([h.Class("rank-cols")], [
      h.div([h.Class("rank-col answer")], [
        h.span([h.Class("rank-av")], [guessing(g) ? avatarOf(s.room, g.ranker) : g.topic.emoji]),
        h.b([], [guessing(g) ? `${nameOf(s.room, g.ranker)}'s order` : "The family's order"]),
      ]),
      ...cols.map(([id]) =>
        h.div([h.Class("rank-col")], [
          h.span([h.Class("rank-av sm")], [avatarOf(s.room, id)]),
          h.b([], [nameOf(s.room, id)]),
          size === "few" ? h.small([], [who]) : null,
        ]),
      ),
    ]),
    ...r.answer!.map((item, spot) =>
      h.div([h.Class("rank-rung"), h.Style({ "animation-delay": `${200 + (n - 1 - spot) * 650}ms` })], [
        h.div([h.Class("rank-answer")], [
          h.span([h.Class("rank-num")], [String(spot + 1)]),
          chip(h, g.items[item]),
          r.avg ? h.span([h.Class("rank-avg")], [`avg ${r.avg[item].toFixed(1)}`]) : null,
        ]),
        ...(cols.length ? cols.map(([, row]) => guessTile(h, g, row, spot, size === "few")) : [h.span([h.Class("none")], [spot === 0 ? "No guesses" : ""])]),
      ]),
    ),
    all.length > cols.length ? h.p([h.Class("rank-more")], [`The ${cols.length} best of ${all.length}. Yours is on your phone.`]) : null,
  ]);
};

const verdict = (s: P.State, g: V): string => {
  const r = g.result!;
  const who = nameOf(s.room, g.ranker);
  if (r.answer === null) return guessing(g) ? `${who} didn't finish ranking, so nobody scores this round.` : "Nobody ranked this one!";
  const perfect = Object.entries(r.rows).filter(([, x]) => x.hits.every(Boolean)).map(([p]) => nameOf(s.room, p));
  const best = andList(r.best.map((p) => nameOf(s.room, p)));
  if (!r.best.length) return guessing(g) ? `Nobody got a single spot! ${who} is a mystery.` : "Nobody matched the family!";
  if (perfect.length) return guessing(g) ? `${andList(perfect)} got every spot! ${who} gets the same points.` : `${andList(perfect)} matched the family exactly!`;
  return guessing(g) ? `${best} ${r.best.length > 1 ? "know" : "knows"} ${who} best!` : `${best} ${r.best.length > 1 ? "think" : "thinks"} most like the family!`;
};

const tvReveal = (h: H, s: P.State, g: V): Html => {
  const r = g.result!;
  return h.div([h.Class("rank-tv reveal")], [
    h.div([h.Class("rank-split")], [
      h.div([h.Class("rank-board")], [
        h.div([h.Class("rank-board-head")], [
          h.h2([], [`${g.topic.emoji} ${g.topic.title}`]),
          h.span([h.Class("rank-range")], [`${g.topic.hi} ➜ ${g.topic.lo}`]),
        ]),
        r.answer ? ladder(h, s, g) : h.div([h.Class("panel rank-void")], ["⏰"]),
      ]),
      h.div([h.Class("rank-aside")], [scoreboard(h, s, g, 8), h.p([h.Class("subline rank-verdict")], [verdict(s, g)])]),
    ]),
  ]);
};

const tvOver = (h: H, s: P.State, g: V): Html => {
  const top = g.standings.filter((r) => r.place === 1);
  return h.div([h.Class("rank-over")], [
    h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
      h.div([h.Class("big")], top.slice(0, 4).map((r) => avatarOf(s.room, r.pid))),
      h.h1([], [top.length > 1 ? "It's a tie!" : `${nameOf(s.room, top[0]?.pid)} wins!`]),
      h.p([], [guessing(g) ? "Knows the family best" : "Thinks most like the family"]),
    ]),
    scoreboard(h, s, g, 10),
  ]);
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "rank":
      return [
        tvRank(m, h, s, g),
        [
          btn(h, "go", G({ a: "rkShow" }), "Show the order", "check"),
          btn(h, "plain", G({ a: "rkSwap" }), "New topic", "shuffle"),
          guessing(g) ? btn(h, "plain", G({ a: "rkPass" }), "Next ranker", "skip") : null,
        ].filter((x): x is Html => x !== null),
        roundLabel(g),
      ];
    case "reveal":
      return [tvReveal(h, s, g), [btn(h, "go", G({ a: "rkNext" }), g.round >= g.rounds ? "See who won" : "Next round", "play")], roundLabel(g)];
    case "gameOver":
      return [tvOver(h, s, g), [btn(h, "go", G({ a: "rkAgain" }), "Play again", "undo")], ""];
  }
};

// ---------- PHONE ----------

const phoneRank = (m: Model, h: H, s: P.State, g: V): [Html[], Html[]] => {
  const d = g.me.draft;
  const n = g.items.length;
  const iRank = guessing(g) && g.ranker !== null && s.me?.id === g.ranker;
  const timer = g.deadline !== null ? pie(h, clock(g), m.now) : null;
  const ask = iRank
    ? say(h, "🤫 Your secret order", `Tap them from ${range(g)}.`)
    : guessing(g)
      ? say(h, `How will ${nameOf(s.room, g.ranker)} rank these?`, `Tap them from ${range(g)}.`)
      : say(h, "Rank them your way!", `Tap from ${range(g)}. Match the family to score.`);
  const rungs = Array.from({ length: n }, (_, spot) => {
    const item = d[spot];
    const label = spot === 0 ? g.topic.hi : spot === n - 1 ? g.topic.lo : "";
    return item === undefined
      ? h.div([h.Class(`rank-slot empty ${spot === d.length ? "next" : ""}`)], [h.span([h.Class("rank-num")], [String(spot + 1)]), h.span([h.Class("lbl")], [label])])
      : h.button(
          [h.Type("button"), h.Class("rank-slot full"), h.AriaLabel(`Take ${g.items[item].text} off spot ${spot + 1}`), h.OnClick(G({ a: "rkTap", item, put: false }))],
          [h.span([h.Class("rank-num")], [String(spot + 1)]), chip(h, g.items[item]), h.span([h.Class("lbl")], [label]), h.span([h.Class("x")], [icon(h, "x")])],
        );
  });
  // Every thing keeps its place in the tray (a placed one leaves a faint gap), so nothing slides
  // under a quick finger when a tap lands and the tray redraws.
  const tray = d.length < n
    ? h.div(
        [h.Class("rank-tray")],
        g.items.map((it, i) =>
          d.includes(i)
            ? h.div([h.Key(`t${i}`), h.Class("rank-pick taken"), h.AriaHidden(true)], [chip(h, it)])
            : h.button([h.Key(`t${i}`), h.Type("button"), h.Class("rank-pick"), h.OnClick(G({ a: "rkTap", item: i, put: true }))], [chip(h, it)]),
        ),
      )
    : null;
  const footer: Html[] = g.me.locked
    ? [h.p([h.Class("count-note")], [`Locked in! Waiting for ${plural(g.seated.length - g.done.length, "more player")}. Tap one to change.`])]
    : d.length === n
      ? [btn(h, "go", G({ a: "rkLock" }), "Lock it in", "check")]
      : d.length
        ? [btn(h, "plain sm", G({ a: "rkClear" }), "Start over", "undo")]
        : iRank && g.done.length === 0
          ? [btn(h, "plain sm", G({ a: "rkSwap" }), "Different topic", "shuffle")]
          : [];
  return [
    [
      h.div([h.Class("turn-bar")], [timer, h.div([h.Class("rank-phone-top")], [h.p([h.Class("rank-mini-topic")], [`${g.topic.emoji} ${g.topic.title}`]), ask])]),
      h.div([h.Class(`rank-slots ${g.me.locked ? "locked" : ""}`)], rungs),
      tray,
    ].filter((x): x is Html => x !== null),
    footer,
  ];
};

const phoneReveal = (h: H, s: P.State, me: P.PlayerView, g: V): Html[] => {
  const r = g.result!;
  const pts = r.deltas[me.id] ?? 0;
  const iRank = guessing(g) && g.ranker === me.id;
  const mine = r.rows[me.id];
  const big = r.answer === null ? "No points this round" : pts ? `+${pts}!` : mine ? "No spots this time!" : "Too slow!";
  const small =
    r.answer === null
      ? guessing(g) ? `${nameOf(s.room, g.ranker)} didn't finish ranking.` : ""
      : iRank
        ? r.best.length ? `${andList(r.best.map((p) => nameOf(s.room, p)))} ${r.best.length > 1 ? "know" : "knows"} you best!` : "Nobody guessed a spot. You're a mystery!"
        : mine
          ? mine.hits.every(Boolean) ? "You got every spot!" : mine.points ? `You got ${plural(mine.hits.filter(Boolean).length, "spot")} right.` : guessing(g) ? `${nameOf(s.room, g.ranker)} surprised you!` : "Your order is all your own!"
          : "You didn't lock in this time.";
  // your guess, or on the ranker's phone their best guesser's
  const [byId, row] = (iRank ? guesses(g)[0] : mine && [me.id, mine]) ?? [];
  const pic = r.answer === null ? "⏰" : iRank ? "🪜" : mine?.hits.every(Boolean) ? "🎯" : pts ? "👍" : "🙈";
  return [
    h.div([h.Class("big-pic in rank-pic"), h.Style({ "--team": pts ? "var(--teal)" : "var(--amber)" })], [pic]),
    say(h, big, small, "h1"),
    r.answer
      ? h.div([h.Class(`rank-mine ${row ? "two" : ""}`)], [
          h.div([h.Class("heads")], [
            h.b([], [iRank ? "Your order" : guessing(g) ? `${nameOf(s.room, g.ranker)}'s order` : "The family's order"]),
            row ? h.b([], [byId !== me.id ? `${nameOf(s.room, byId)}'s guess` : guessing(g) ? "Your guess" : "Your order"]) : null,
          ]),
          ...r.answer.map((item, spot) =>
            h.div([h.Class("row")], [
              h.span([h.Class("rank-num")], [String(spot + 1)]),
              chip(h, g.items[item]),
              row ? guessTile(h, g, row, spot, true) : null,
            ]),
          ),
        ])
      : null,
    h.p([h.Class("count-note")], [`You have ${plural(g.standings.find((x) => x.pid === me.id)?.score ?? 0, "point")}`]),
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "rank":
      if (!g.me.seated) return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen.", "h1")], []];
      return phoneRank(m, h, s, g);
    case "reveal":
      return [phoneReveal(h, s, me, g), []];
    case "gameOver": {
      const row = g.standings.find((x) => x.pid === me.id);
      const won = row?.place === 1;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : `You came ${ordinal(row?.place ?? g.standings.length)}!`, plural(row?.score ?? 0, "point"), "h1")], []];
    }
  }
};

/** Buttons for the ⭐ helper's phone. */
export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "rank":
      return [
        btn(h, "go sm", G({ a: "rkShow" }), "Show order", "check"),
        btn(h, "plain sm", G({ a: "rkSwap" }), "New topic", "shuffle"),
        guessing(g) ? btn(h, "plain sm", G({ a: "rkPass" }), "Next ranker", "skip") : null,
      ].filter((x): x is Html => x !== null);
    case "reveal":
      return [btn(h, "go sm", G({ a: "rkNext" }), g.round >= g.rounds ? "See who won" : "Next", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "rkAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Mode", ["guess", "crowd"], o.mode, set("mode"), (v) => (v === "guess" ? "Guess the ranker" : "Match the family")),
  seg(h, "Things to rank", [4, 5], o.items, set("items")),
  seg(h, "Rounds", [0, 5, 8, 12], o.rounds, set("rounds"), (v) => (v === 0 ? "One each" : String(v))),
  seg(h, "Seconds", [0, 30, 45, 60], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** TV reads each new topic and the #1 aloud; phones buzz when a new round lands. */
export const numberOneLine = (item: string) => `Number one: ${item}!`;

const cues = (prev: V | null, g: V, { onTv, state }: { onTv: boolean; state: P.State }): Cue[] => {
  const fresh = g.phase === "rank" && (!prev || prev.phase !== "rank" || prev.round !== g.round || prev.topic.title !== g.topic.title || prev.ranker !== g.ranker);
  const out: Cue[] = [];
  if (onTv) {
    if (fresh && g.readAloud) {
      const lead = guessing(g) && g.ranker ? `${nameOf(state.room, g.ranker)} is ranking. ` : "";
      out.push({ kind: "say", text: `${lead}${g.topic.title}, from ${range(g)}: ${andList(g.items.map((i) => i.text))}.` });
    }
    if (prev?.phase === "rank" && g.phase === "reveal") {
      out.push({ kind: "beep", freq: 520, dur: 0.12, wave: "triangle", vol: 0.25 }, { kind: "beep", freq: 780, dur: 0.2, wave: "triangle", vol: 0.25 });
      const a = g.result?.answer;
      if (g.readAloud && a) out.push({ kind: "say", text: numberOneLine(g.items[a[0]].text) });
    }
  } else if (fresh && prev) out.push({ kind: "phone", cue: "nudge" });
  return out;
};

export const RankItUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🪜"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
