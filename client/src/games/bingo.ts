// Family Bingo screens. TV: the caller's ball (B 7, or a picture and its name) with the last few
// calls trailing behind, the board of everything called, the round's pattern as a little card,
// and who's one away. Phone: your card (and the card of anyone this phone carries), big squares
// to daub, an Auto dots switch for little ones, and a BINGO button that lights up when you have it.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { BingoCardView, BingoPattern, BingoView, BingoWinView } from "../../../src/games/bingo/protocol";
import { LETTERS, picturesOf, type DeckId } from "../../../src/games/bingo/deck";
import { FREE, waysToWin } from "../../../src/games/bingo/domain";
import { G, confirm, roomAct, type Model } from "../main";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = BingoView;

// ---------- words ----------

/** The letter over a number's column on a classic 5x5 card. */
export const letterOf = (n: number): string => LETTERS[Math.min(4, Math.floor((n - 1) / 15))];

/** What a key looks like: "B 7", or a picture and its name. */
export const ballOf = (deck: DeckId, size: number, key: number): { big: string; small: string; letter: string | null } => {
  if (deck === "numbers") return { big: String(key), small: "", letter: size === 5 ? letterOf(key) : null };
  const p = picturesOf(deck)[key];
  return { big: p?.emoji ?? "❔", small: p?.name ?? "", letter: null };
};

/** What the caller says for one call. */
export const callLine = (deck: DeckId, size: number, key: number): string => {
  if (deck !== "numbers") return `Find the ${picturesOf(deck)[key]?.name ?? "picture"}!`;
  return size === 5 ? `${letterOf(key)} ${key}!` : `Number ${key}!`;
};

export const PATTERN: Readonly<Record<BingoPattern, { label: string; say: string }>> = {
  line: { label: "Get a line", say: "Get a line: across, down, or corner to corner." },
  corners: { label: "Four corners", say: "Get all four corners." },
  x: { label: "Make an X", say: "Make a big X, corner to corner both ways." },
  frame: { label: "All around the edge", say: "Fill the edge all the way around." },
  blackout: { label: "Fill the whole card", say: "Fill the whole card!" },
};
export const readyLine = (p: BingoPattern) => `New cards! ${PATTERN[p].say}`;
export const BINGO_LINE = "Bingo! Let's check that card.";
export const winnersLine = (n: number) => (n > 1 ? "Bingo! We have winners!" : "Bingo! We have a winner!");
export const NOBODY_LINE = "That's everything! Nobody got it this time.";

// ---------- pieces ----------

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const paused = (g: V) => g.pausedLeft !== null;
const last = (g: V): number | null => g.calls.at(-1) ?? null;

/** The pattern as a tiny card: which squares you need. Lines show one row and one column. */
const patternCard = (h: H, pattern: BingoPattern, size: number, cls = ""): Html => {
  const ways = waysToWin(pattern, size);
  const on = new Set(pattern === "line" ? [...ways[Math.floor(size / 2)], ...ways[size + 1]] : ways[0]);
  return h.div([h.Class(`bgo-pat ${cls}`), h.Style({ "--n": String(size) }), h.AriaLabel(PATTERN[pattern].label)],
    Array.from({ length: size * size }, (_, i) => h.span([h.Class(on.has(i) ? "on" : "")], [])));
};

const ball = (h: H, g: V, key: number, cls = ""): Html => {
  const b = ballOf(g.rules.deck, g.rules.size, key);
  return h.div([h.Class(`bgo-ball ${g.rules.deck === "numbers" ? "num" : "pic"} ${cls}`)], [
    b.letter ? h.span([h.Class("ltr")], [b.letter]) : null,
    h.span([h.Class("big")], [b.big]),
    b.small ? h.span([h.Class("sm")], [b.small]) : null,
  ]);
};

/** Everything that can be called, lit once called. Numbers sit in their B-I-N-G-O rows. */
const board = (h: H, g: V): Html => {
  const called = new Set(g.calls);
  const now = last(g);
  const cell = (k: number) => {
    const b = ballOf(g.rules.deck, g.rules.size, k);
    return h.span([h.Key(String(k)), h.Class(`c ${called.has(k) ? "on" : ""} ${k === now ? "now" : ""}`)], [b.big]);
  };
  if (g.rules.deck === "numbers" && g.rules.size === 5)
    return h.div([h.Class("bgo-board nums")], LETTERS.map((l, r) =>
      h.div([h.Class("row")], [h.span([h.Class("l")], [l]), ...g.bag.slice(r * 15, r * 15 + 15).map(cell)])));
  return h.div([h.Class(`bgo-board ${g.rules.deck === "numbers" ? "nums flat" : "pics"}`), h.Style({ "--cols": String(Math.ceil(g.bag.length / (g.bag.length > 18 ? 3 : 2))) })], g.bag.map(cell));
};

/** A card, small, with the winning squares lit (TV). */
const miniCard = (h: H, s: P.State, g: V, w: BingoWinView): Html => {
  const line = new Set(w.line);
  return h.div([h.Class("bgo-win in")], [
    h.div([h.Class("who")], [h.span([h.Class("av")], [avatarOf(s.room, w.pid)]), h.b([], [nameOf(s.room, w.pid)])]),
    h.div([h.Class(`bgo-grid mini ${g.rules.deck === "numbers" ? "num" : "pic"}`), h.Style({ "--n": String(g.rules.size) })],
      w.cells.map((k, i) => h.span([h.Class(`sq ${line.has(i) ? "hit" : ""} ${k === FREE ? "free" : ""}`)], [k === FREE ? "★" : ballOf(g.rules.deck, g.rules.size, k).big]))),
  ]);
};

const avatars = (h: H, s: P.State, ids: ReadonlyArray<string>, cls = ""): Html =>
  h.div([h.Class(`bgo-avs ${cls}`)], ids.slice(0, 16).map((id) => h.span([h.Class("av"), h.Title(nameOf(s.room, id))], [avatarOf(s.room, id)])));

const scoreboard = (h: H, s: P.State, g: V, top = 8): Html | null => {
  const rows = g.standings.filter((r) => playerOf(s.room, r.pid) && r.score > 0).slice(0, top);
  if (!rows.length) return null;
  return h.div([h.Class("panel bgo-scores")], [
    h.small([], ["Rounds won"]),
    ...rows.map((r) => h.div([h.Class("row")], [
      h.span([h.Class("rk")], [String(r.place)]),
      h.span([h.Class("av")], [avatarOf(s.room, r.pid)]),
      h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
      h.span([h.Class("pts")], [String(r.score)]),
    ])),
  ]);
};

const patternChip = (h: H, g: V): Html =>
  h.div([h.Class("bgo-chip")], [patternCard(h, g.pattern, g.rules.size, "sm"), h.span([], [PATTERN[g.pattern].label])]);

// ---------- TV ----------

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const pause = btn(h, "plain", G({ a: "pause" }), paused(g) ? "Resume" : "Pause", paused(g) ? "play" : "pause");
  const callBtn = btn(h, g.rules.pace === "manual" ? "go" : "plain", G({ a: "bingoNext" }), "Call next", "play", paused(g) || g.calls.length >= g.bag.length);
  const roundHint = `Round ${g.round} of ${g.rules.rounds} · ${plural(g.playing, "card")}`;
  switch (g.phase) {
    case "ready":
      return [
        h.div([h.Class("bgo-tv bgo-ready")], [
          h.div([h.Class("bgo-title in")], [
            h.h1([h.Class("headline")], [g.rules.rounds > 1 ? `Round ${g.round}` : "Family Bingo"]),
            h.p([h.Class("subline")], ["New cards for everyone. Listen, find it, tap it!"]),
          ]),
          h.div([h.Class("bgo-ready-row")], [
            h.div([h.Class("bgo-goal")], [patternCard(h, g.pattern, g.rules.size, "lg"), h.h2([], [PATTERN[g.pattern].label])]),
            pie(h, clock(g), m.now, "big"),
          ]),
        ]),
        [pause, callBtn],
        roundHint,
      ];
    case "calling": {
      const now = last(g);
      const trail = g.calls.slice(-5, -1).reverse();
      const allOut = g.calls.length >= g.bag.length;
      return [
        h.div([h.Class("bgo-tv bgo-calling")], [
          h.div([h.Class("bgo-caller")], [
            now !== null ? ball(h, g, now, "pop") : null,
            h.div([h.Class("bgo-trail")], trail.map((k) => ball(h, g, k, "old"))),
            h.div([h.Class("bgo-next")], [
              g.rules.pace === "manual" && !allOut ? null : pie(h, clock(g), m.now, "sm"),
              allOut ? h.b([], ["That's everything! Check your cards"]) : h.small([], [`Call ${g.calls.length} of ${g.bag.length}`]),
            ]),
          ]),
          h.div([h.Class("bgo-side")], [
            patternChip(h, g),
            board(h, g),
            g.close.length
              ? h.div([h.Class("bgo-close in")], [h.span([h.Class("lbl")], ["🔥 One away:"]), avatars(h, s, g.close)])
              : null,
          ]),
        ]),
        [pause, callBtn],
        roundHint,
      ];
    }
    case "bingo":
      return [
        h.div([h.Class("bgo-tv bgo-shout")], [
          h.div([h.Class("bgo-stamp in")], ["BINGO!"]),
          h.p([h.Class("subline")], [`${andList(g.winners.map((id) => nameOf(s.room, id)))} ${g.winners.length > 1 ? "have" : "has"} it! Anyone else? Tap BINGO now!`]),
          h.div([h.Class("bgo-wins")], [...g.wins.map((w) => miniCard(h, s, g, w)), pie(h, clock(g), m.now)]),
        ]),
        [pause],
        roundHint,
      ];
    case "roundOver":
      return [
        h.div([h.Class("bgo-tv bgo-round")], [
          h.h1([h.Class("headline in")], [
            g.winners.length ? `${andList(g.winners.map((id) => nameOf(s.room, id)))} ${g.winners.length > 1 ? "win" : "wins"} round ${g.round}!` : "Nobody got it!",
          ]),
          h.div([h.Class("bgo-round-row")], [
            h.div([h.Class("bgo-wins")], g.wins.map((w) => miniCard(h, s, g, w))),
            h.div([h.Class("bgo-round-side")], [scoreboard(h, s, g, 6), h.div([h.Class("bgo-next")], [pie(h, clock(g), m.now, "sm"), h.small([], ["Next round"])])]),
          ]),
        ]),
        [pause, btn(h, "go", G({ a: "bingoNext" }), "Next round", "play", paused(g))],
        roundHint,
      ];
    case "gameOver": {
      const top = g.standings.filter((r) => r.place === 1 && r.score > 0).map((r) => r.pid);
      return [
        h.div([h.Class("bgo-tv bgo-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--orange)" })], [
            h.div([h.Class("big")], top.length ? top.slice(0, 4).map((id) => avatarOf(s.room, id)) : ["🎱"]),
            h.h1([], [top.length ? `${andList(top.map((id) => nameOf(s.room, id)))} ${top.length > 1 ? "win" : "wins"}!` : "Good game!"]),
            h.p([h.Class("subline")], [g.rules.rounds > 1 ? `Most rounds won out of ${g.rules.rounds}` : "First to BINGO"]),
          ]),
          g.wins.length ? h.div([h.Class("bgo-wins")], g.wins.map((w) => miniCard(h, s, g, w))) : null,
          scoreboard(h, s, g, 10),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const card = (h: H, s: P.State, g: V, c: BingoCardView, many: boolean): Html => {
  const live = g.phase === "calling" || g.phase === "bingo";
  const n = g.rules.size;
  const nums = g.rules.deck === "numbers";
  const who = playerOf(s.room, c.pid);
  return h.section([h.Key(c.pid), h.Class(`bgo-card ${c.ready ? "ready" : ""} ${c.claimed ? "claimed" : ""}`), h.AriaLabel(`${who?.name ?? "Your"} card`)], [
    many ? h.div([h.Class("bgo-owner")], [h.span([h.Class("av")], [who?.avatar ?? "?"]), h.b([], [who?.name ?? "?"])]) : null,
    nums && n === 5 ? h.div([h.Class("bgo-head")], LETTERS.map((l) => h.span([], [l]))) : null,
    h.div([h.Class(`bgo-grid ${nums ? "num" : "pic"}`), h.Style({ "--n": String(n) })],
      c.cells.map((k, i) => {
        if (k === FREE) return h.span([h.Key(`f${i}`), h.Class("sq free daubed")], [h.span([h.Class("big")], ["★"]), h.span([h.Class("sm")], ["free"])]);
        const b = ballOf(g.rules.deck, n, k);
        return h.button(
          [h.Key(`c${i}`), h.Type("button"), h.Class(`sq ${c.daubed[i] ? "daubed" : ""}`), h.AriaPressed(String(c.daubed[i])), h.AriaLabel(b.small || b.big),
            h.Disabled(!live || c.claimed), h.OnClick(G({ a: "bingoDaub", pid: c.pid, cell: i }))],
          [h.span([h.Class("big")], [b.big]), b.small ? h.span([h.Class("sm")], [b.small]) : null, h.span([h.Class("dot")], [])],
        );
      })),
    h.div([h.Class("bgo-actions")], [
      h.button(
        [h.Type("button"), h.Class(`bgo-shout-btn ${c.ready && !c.claimed ? "lit" : ""}`), h.Disabled(!live || c.claimed), h.OnClick(G({ a: "bingoClaim", pid: c.pid }))],
        [c.claimed ? "You got it! ✓" : "BINGO!"],
      ),
      h.button(
        [h.Type("button"), h.Class(`bgo-auto ${c.auto ? "on" : ""}`), h.Role("switch"), h.AriaChecked(c.auto), h.OnClick(G({ a: "bingoAuto", pid: c.pid, on: !c.auto }))],
        [h.span([h.Class("knob")], []), "Auto dots"],
      ),
    ]),
  ]);
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (g.phase === "gameOver") {
    const rows = g.cards.map((c) => ({ c, row: g.standings.find((r) => r.pid === c.pid) }));
    const mine = rows[0]?.row;
    const won = mine && mine.place === 1 && mine.score > 0;
    return [[
      h.div([h.Class("big-pic in")], [won ? "🏆" : "🎱"]),
      say(h, won ? "You won!" : mine ? `You came ${ordinal(mine.place)}!` : "Good game!", mine ? `You won ${plural(mine.score, "round")}.` : undefined, "h1"),
      rows.length > 1 ? h.div([h.Class("bgo-also")], rows.slice(1).map(({ c, row }) => h.p([], [`${avatarOf(s.room, c.pid)} ${nameOf(s.room, c.pid)}: ${plural(row?.score ?? 0, "round")}`]))) : null,
    ], []];
  }
  if (!g.cards.length) return [[h.div([h.Class("big-pic in")], ["🎱"]), say(h, "You'll get a card next round!", "Watch the big screen.", "h1")], []];
  const now = last(g);
  const status =
    g.phase === "ready" ? h.span([], ["Get ready…"])
    : g.phase === "roundOver" ? h.span([], [g.cards.some((c) => c.claimed) ? "🎉 You won this round!" : "Next round soon"])
    : g.phase === "bingo" ? h.span([h.Class("hot")], ["Someone said BINGO!"])
    : paused(g) ? h.span([], ["Paused"])
    : now !== null ? h.span([h.Class("call")], ["Called: ", ballOf(g.rules.deck, g.rules.size, now).letter ?? "", " ", h.b([], [ballOf(g.rules.deck, g.rules.size, now).big]), " ", ballOf(g.rules.deck, g.rules.size, now).small])
    : null;
  const top = h.div([h.Class("bgo-top")], [patternChip(h, g), h.div([h.Class("bgo-status")], [status])]);
  return [[top, ...g.cards.map((c) => card(h, s, g, c, g.cards.length > 1))], []];
};

export const helper = (m: Model, h: H, g: V): Html[] => {
  if (g.phase === "gameOver")
    return [
      btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
      h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
    ];
  return [
    btn(h, "plain sm", G({ a: "pause" }), paused(g) ? "Resume" : "Pause", paused(g) ? "play" : "pause"),
    g.phase === "calling" || g.phase === "ready" || g.phase === "roundOver"
      ? btn(h, `${g.rules.pace === "manual" ? "go" : "plain"} sm`, G({ a: "bingoNext" }), g.phase === "roundOver" ? "Next round" : "Call next", "play", paused(g))
      : null,
  ];
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Cards", ["animals", "food", "stuff", "mix", "numbers"], o.deck, set("deck"), (v) =>
    v === "animals" ? "🐶 Animals" : v === "food" ? "🍕 Food" : v === "stuff" ? "🚀 Stuff" : v === "mix" ? "🎲 Mix" : "🔢 Numbers"),
  seg(h, "Card size", [3, 4, 5], o.size, set("size"), (v) => `${v}×${v}`),
  seg(h, "To win", ["line", "corners", "x", "frame", "blackout", "ladder"], o.pattern, set("pattern"), (v) =>
    v === "line" ? "Line" : v === "corners" ? "Corners" : v === "x" ? "X" : v === "frame" ? "Edge" : v === "blackout" ? "Whole card" : "Step up"),
  seg(h, "Rounds", [1, 2, 3, 4, 5], o.rounds, set("rounds")),
  seg(h, "Calls", ["relaxed", "normal", "quick", "manual"], o.pace, set("pace"), (v) =>
    v === "relaxed" ? "Slow" : v === "quick" ? "Quick" : v === "manual" ? "By tap" : "Normal"),
  seg(h, "Auto dots for all", [true, false], o.autoDaub, set("autoDaub"), yesNo),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

// ---------- sounds ----------

export const cues = (prev: V | null, g: V, { onTv }: { onTv: boolean }): Cue[] => {
  const entered = (p: V["phase"]) => g.phase === p && (!prev || prev.phase !== p || (p === "ready" && prev.round !== g.round));
  const fresh = g.phase === "calling" && g.calls.length > 0 && (!prev || prev.calls.length !== g.calls.length || prev.round !== g.round);
  if (onTv) {
    const out: Cue[] = [];
    const read = g.rules.readAloud;
    if (entered("ready") && read) out.push({ kind: "say", text: readyLine(g.pattern) });
    if (fresh) {
      const k = last(g)!;
      out.push(read ? { kind: "say", text: callLine(g.rules.deck, g.rules.size, k) } : { kind: "beep", freq: 660, dur: 0.12, wave: "triangle", vol: 0.2 });
    }
    if (entered("bingo") && read) out.push({ kind: "say", text: BINGO_LINE });
    if (entered("roundOver") && read && !g.winners.length) out.push({ kind: "say", text: NOBODY_LINE });
    if (entered("gameOver") && read) out.push({ kind: "say", text: g.winners.length ? winnersLine(g.winners.length) : NOBODY_LINE });
    return out;
  }
  if (!prev) return [];
  // Phones: a nudge for new cards, "it's you" when a card on this phone has its BINGO, a yay when the shout counts.
  const wasReady = new Set(prev.cards.filter((c) => c.ready).map((c) => c.pid));
  const wasClaimed = new Set(prev.cards.filter((c) => c.claimed).map((c) => c.pid));
  if (g.cards.some((c) => c.claimed && !wasClaimed.has(c.pid))) return [{ kind: "phone", cue: "yay" }];
  if (g.cards.some((c) => c.ready && !c.claimed && !wasReady.has(c.pid))) return [{ kind: "phone", cue: "turn" }];
  if (entered("ready") && g.round > 1) return [{ kind: "phone", cue: "nudge" }];
  return [];
};

export const BingoUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🎱"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
  // The BINGO moment gets the reveal sting; the round's end is quieter (it already had one).
  sting: (prev, next) => (prev && prev.phase !== next.phase ? (next.phase === "bingo" ? "reveal" : next.phase === "gameOver" ? "fanfare" : null) : null),
};
