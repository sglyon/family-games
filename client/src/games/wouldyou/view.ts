// Would You Rather screens. TV: the two sides face off, then the table splits into two piles of
// avatars and the bigger pile gets the ribbon. Phone: tap your side, then tap the side you think
// most people picked. Everything renders a view the server already filtered for this screen.
import type { Html } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import type { WouldYouView } from "../../../../src/games/wouldyou/protocol";
import { G, confirm, roomAct, type Model } from "../../main";
import { avatarOf, btn, icon, nameOf, ordinal, pie, plural, say, seg, whosIn, yesNo } from "../../ui";
import type { Cue, GameUi, H, SetOpt } from "../types";

type V = WouldYouView;
type Side = "a" | "b";
type Face = V["a"];

const face = (g: V, s: Side): Face => (s === "a" ? g.a : g.b);
const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
export const question = (g: { readonly a: { readonly text: string }; readonly b: { readonly text: string } }) => `Would you rather ${lower(g.a.text)}, or ${lower(g.b.text)}?`;

/** One side of the dilemma as a big card. */
const card = (h: H, f: Face, side: Side, cls = "", extra: Html[] = []): Html =>
  h.div([h.Class(`panel wyr-card wyr-${side} ${cls}`)], [h.span([h.Class("pic")], [f.emoji]), h.span([h.Class("txt")], [f.text]), ...extra]);

const or = (h: H, label = "OR"): Html => h.span([h.Class("wyr-or"), h.AriaHidden(true)], [label]);

/** A pile of avatars: who stood on this side. */
const pile = (h: H, s: P.State, ids: ReadonlyArray<string>, right: ReadonlyArray<string>): Html =>
  h.div(
    [h.Class(`wyr-pile ${ids.length > 12 ? "many" : ""}`)],
    ids.map((id, k) =>
      h.span([h.Class(`wyr-av ${right.includes(id) ? "right" : ""}`), h.Style({ "animation-delay": `${120 + k * 60}ms` }), h.Title(nameOf(s.room, id))], [avatarOf(s.room, id)]),
    ),
  );

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html => {
  const d = g.phase === "reveal" ? (g.result?.deltas ?? {}) : {};
  return h.div(
    [h.Class("panel wyr-scores")],
    g.standings.slice(0, limit).map((r) =>
      h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("wyr-av sm")], [avatarOf(s.room, r.pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
        h.span([h.Class(d[r.pid] ? "plus" : "")], [d[r.pid] ? `+${d[r.pid]}` : ""]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]),
    ),
  );
};

// ---------- TV ----------

const tvPick = (m: Model, h: H, s: P.State, g: V): Html =>
  h.div([h.Class("wyr-tv")], [
    h.h1([h.Class("headline wyr-ask")], ["Would you rather…"]),
    h.div([h.Class("wyr-duel")], [card(h, g.a, "a", "in"), or(h), card(h, g.b, "b", "in")]),
    h.div([h.Class("wyr-wait")], [
      g.deadline !== null ? pie(h, clock(g), m.now) : null,
      h.div([], [
        h.p([h.Class("subline")], [`${g.done.length} of ${g.seated.length} in. Pick a side, then guess what most people picked.`]),
        whosIn(h, s.room, g.seated, g.done),
      ]),
    ]),
  ]);

const verdict = (g: V): string => {
  const r = g.result!;
  if (!r.a.length && !r.b.length) return "Nobody picked!";
  if (r.most === null) return "A perfect tie! Every guess counts.";
  return `Most of you would rather ${lower(face(g, r.most).text)}!`;
};

const tvReveal = (h: H, s: P.State, g: V): Html => {
  const r = g.result!;
  const side = (x: Side) => {
    const ids = x === "a" ? r.a : r.b;
    const win = r.most === x;
    return h.div([h.Class(`wyr-col ${win ? "most" : r.most ? "less" : ""}`)], [
      card(h, face(g, x), x, "dropped", [h.span([h.Class("count")], [String(ids.length)]), win ? h.span([h.Class("ribbon")], ["Most picked"]) : null]),
      pile(h, s, ids, r.right),
    ]);
  };
  return h.div([h.Class("wyr-tv reveal")], [
    h.div([h.Class("wyr-split")], [
      h.div([h.Class("wyr-duel")], [side("a"), or(h, r.most === null ? "TIE" : "OR"), side("b")]),
      scoreboard(h, s, g, 8),
    ]),
    h.p([h.Class("subline wyr-verdict")], [verdict(g), " ", r.right.length ? `${plural(r.right.length, "player")} guessed right.` : "Nobody guessed right."]),
  ]);
};

const tvOver = (h: H, s: P.State, g: V): Html => {
  const top = g.standings.filter((r) => r.place === 1);
  return h.div([h.Class("wyr-over")], [
    h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--teal)" })], [
      h.div([h.Class("big")], top.slice(0, 4).map((r) => avatarOf(s.room, r.pid))),
      h.h1([], [top.length > 1 ? "It's a tie!" : `${nameOf(s.room, top[0]?.pid)} wins!`]),
      h.p([], ["Best at guessing the family"]),
    ]),
    scoreboard(h, s, g, 10),
  ]);
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  switch (g.phase) {
    case "pick":
      return [tvPick(m, h, s, g), [btn(h, "go", G({ a: "wyrReveal" }), "Show the answers", "check"), btn(h, "plain", G({ a: "wyrSkip" }), "New question", "shuffle")], `Round ${g.round} of ${g.rounds}`];
    case "reveal":
      return [tvReveal(h, s, g), [btn(h, "go", G({ a: "wyrNext" }), g.round >= g.rounds ? "See who won" : "Next question", "play")], `Round ${g.round} of ${g.rounds}`];
    case "gameOver":
      return [tvOver(h, s, g), [btn(h, "go", G({ a: "wyrAgain" }), "Play again", "undo")], ""];
  }
};

// ---------- PHONE ----------

/** A tappable side. `big` for the first question, compact once answered. */
const choice = (h: H, g: V, side: Side, on: boolean, msg: ReturnType<typeof G>, cls: string): Html => {
  const f = face(g, side);
  return h.button(
    [h.Type("button"), h.Class(`wyr-opt wyr-${side} ${cls} ${on ? "on" : ""}`), h.AriaPressed(on ? "true" : "false"), h.OnClick(msg)],
    [h.span([h.Class("pic")], [f.emoji]), h.span([h.Class("txt")], [f.text]), on ? h.span([h.Class("tick")], [icon(h, "check")]) : null],
  );
};

const pair = (h: H, g: V, chosen: Side | null, act: "wyrPick" | "wyrCall", cls: string): Html =>
  h.div([h.Class(`wyr-pair ${cls}`)], [choice(h, g, "a", chosen === "a", G({ a: act, side: "a" }), cls), or(h), choice(h, g, "b", chosen === "b", G({ a: act, side: "b" }), cls)]);

const phonePick = (m: Model, h: H, g: V): Html[] => {
  const { pick, call } = g.me;
  const timer = g.deadline !== null ? pie(h, clock(g), m.now) : null;
  if (pick === null)
    return [h.div([h.Class("turn-bar")], [timer, say(h, "Would you rather…", "Tap one.")]), pair(h, g, null, "wyrPick", "big")];
  if (call === null)
    return [
      h.p([h.Class("wyr-step")], ["You'd rather"]),
      pair(h, g, pick, "wyrPick", "small"),
      h.div([h.Class("turn-bar")], [timer, say(h, "👥 What will MOST people pick?", "Guess right to score!")]),
      pair(h, g, null, "wyrCall", "mid"),
    ];
  return [
    say(h, "You're in!", `Waiting for ${plural(g.seated.length - g.done.length, "more player")}. Tap to change.`),
    h.p([h.Class("wyr-step")], ["You'd rather"]),
    pair(h, g, pick, "wyrPick", "small"),
    h.p([h.Class("wyr-step")], ["👥 Most people will pick"]),
    pair(h, g, call, "wyrCall", "small"),
    g.deadline !== null ? pie(h, clock(g), m.now, "watch-pie small") : null,
  ];
};

const phoneReveal = (h: H, s: P.State, me: P.PlayerView, g: V): Html[] => {
  const r = g.result!;
  const mine = r.a.includes(me.id) ? "a" : r.b.includes(me.id) ? "b" : null;
  const right = r.right.includes(me.id);
  const team = mine === "a" ? r.a : mine === "b" ? r.b : [];
  const big = right ? "+1! You called it!" : g.me.call === null ? "Too slow!" : "Not this time!";
  const small =
    mine === null ? "You didn't pick this time." : team.length === 1 ? "You were the only one on your side!" : `You were with ${plural(team.length - 1, "other")}.`;
  return [
    h.div([h.Class("big-pic in"), h.Style({ "--team": right ? "var(--teal)" : "var(--amber)" })], [right ? "🎯" : mine ? face(g, mine).emoji : "🙈"]),
    say(h, big, small, "h1"),
    h.div([h.Class("wyr-mini")], [
      h.span([h.Class(r.most === "a" ? "most" : "")], [`${g.a.emoji} ${r.a.length}`]),
      h.span([], ["vs"]),
      h.span([h.Class(r.most === "b" ? "most" : "")], [`${g.b.emoji} ${r.b.length}`]),
    ]),
    h.p([h.Class("count-note")], [`You have ${plural(g.standings.find((x) => x.pid === me.id)?.score ?? 0, "point")}`]),
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "pick":
      if (!g.me.seated) return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen.", "h1")], []];
      return [phonePick(m, h, g), []];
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
    case "pick": return [btn(h, "go sm", G({ a: "wyrReveal" }), "Show answers", "check"), btn(h, "plain sm", G({ a: "wyrSkip" }), "New question", "shuffle")];
    case "reveal": return [btn(h, "go sm", G({ a: "wyrNext" }), g.round >= g.rounds ? "See who won" : "Next", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "wyrAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Questions", [5, 8, 12, 20], o.rounds, set("rounds")),
  seg(h, "Seconds", [0, 20, 30, 45], o.seconds, set("seconds"), (v) => (v === 0 ? "No clock" : String(v))),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** TV reads each new question aloud and chimes on the reveal; phones buzz when a new question lands. */
const cues = (prev: V | null, g: V, { onTv }: { onTv: boolean }): Cue[] => {
  const fresh = g.phase === "pick" && (!prev || prev.phase !== "pick" || prev.round !== g.round || prev.a.text !== g.a.text);
  const out: Cue[] = [];
  if (onTv) {
    if (fresh && g.readAloud) out.push({ kind: "say", text: question(g) });
    if (prev?.phase === "pick" && g.phase === "reveal") out.push({ kind: "beep", freq: 660, dur: 0.12, wave: "triangle", vol: 0.25 }, { kind: "beep", freq: 990, dur: 0.2, wave: "triangle", vol: 0.25 });
  } else if (fresh && prev) out.push({ kind: "buzz", pattern: [120, 80, 120] });
  return out;
};

export const WouldYouUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["⚖️"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
