// Simon Says screens. TV: Simon's speech bubble with the color he calls (and a "Simon says" banner
// when he means it), a fuse burning down, and everyone still standing as pawns that tick when they
// tap. Phone: four big colored buttons with a shape on each (so color is never the only cue), your
// lives as hearts, and after each call whether you're still in.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { SimonCallView, SimonMiss, SimonView } from "../../../src/games/simon/protocol";
import { G, confirm, roomAct, type Model } from "../main";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, whosIn, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = SimonView;
type Color = SimonCallView["color"];

export const COLORS: ReadonlyArray<Color> = ["red", "blue", "yellow", "green"];
export const SHAPE: Readonly<Record<Color, string>> = { red: "circle", blue: "square", yellow: "star", green: "triangle" };
export const MISS: Readonly<Record<SimonMiss, { emoji: string; label: string }>> = {
  slow: { emoji: "🐢", label: "Too slow" },
  wrong: { emoji: "🎨", label: "Wrong color" },
  tricked: { emoji: "🙊", label: "Simon didn't say!" },
};

/** What Simon says out loud (and the TV prints). */
export const callLine = (c: Pick<SimonCallView, "color" | "simon">): string => (c.simon ? `Simon says tap ${c.color}!` : `Tap ${c.color}!`);

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const standing = (g: V) => g.seated.filter((pid) => (g.lives[pid] ?? 0) > 0);
const paused = (g: V) => g.pausedLeft !== null;
const livesLeft = (n: number) => `${n} ${n === 1 ? "life" : "lives"} left`;

const shape = (h: H, c: Color, cls = ""): Html => h.span([h.Class(`sim-shape ${SHAPE[c]} ${cls}`), h.AriaHidden(true)], []);

const hearts = (h: H, left: number, of: number, cls = ""): Html | null =>
  of > 1
    ? h.span([h.Class(`sim-hearts ${cls}`), h.AriaLabel(livesLeft(left))],
        Array.from({ length: of }, (_, i) => h.span([h.Class(i < left ? "on" : "off")], [i < left ? "❤️" : "🤍"])))
    : null;

/** The fuse: a bar that burns down while a call is open. */
const fuse = (h: H, g: V, now: number): Html => {
  const left = g.pausedLeft ?? (g.deadline !== null ? Math.max(0, g.deadline - now) : g.turnMs);
  const frac = Math.min(1, left / Math.max(1, g.turnMs));
  return h.div([h.Class(`sim-fuse ${paused(g) ? "paused" : ""}`), h.Role("timer"), h.AriaLabel(`${Math.ceil(left / 1000)} seconds left`)], [
    h.span([h.Class("burn"), h.Style({ width: `${(frac * 100).toFixed(1)}%` })], [h.span([h.Class("spark")], [])]),
  ]);
};

// ---------- TV ----------

const bubble = (h: H, c: SimonCallView, cls = ""): Html =>
  h.div([h.Class(`sim-bubble ${c.simon ? "says" : "trick"} ${cls}`), h.Style({ "--sim": `var(--sim-${c.color})` })], [
    c.simon ? h.span([h.Class("banner")], ["Simon says"]) : null,
    h.div([h.Class("ask")], [h.span([h.Class("verb")], ["tap"]), h.b([], [c.color]), shape(h, c.color, "big")]),
  ]);

const pawns = (h: H, s: P.State, g: V, ids: ReadonlyArray<string>, cls = ""): Html =>
  h.div(
    [h.Class(`sim-pawns ${ids.length > 14 ? "many" : ""} ${cls}`)],
    ids.map((pid, i) => {
      const miss = g.misses[pid];
      const out = (g.lives[pid] ?? 0) === 0;
      return h.div([h.Class(`sim-pawn ${miss ? "hit" : ""} ${out ? "out" : ""} ${playerOf(s.room, pid)?.connected === false ? "asleep" : ""}`), h.Style({ "--i": String(i) })], [
        h.span([h.Class("av")], [avatarOf(s.room, pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, pid)]),
        miss ? h.span([h.Class("why")], [MISS[miss].emoji, " ", MISS[miss].label]) : hearts(h, g.lives[pid] ?? 0, g.rules.lives, "sm"),
      ]);
    }),
  );

const outList = (h: H, s: P.State, g: V): Html | null => {
  const out = g.seated.filter((pid) => (g.lives[pid] ?? 0) === 0 && !g.misses[pid]);
  return out.length
    ? h.div([h.Class("sim-out")], [h.small([], ["Out"]), ...out.map((pid) => h.span([h.Class("av"), h.Title(nameOf(s.room, pid))], [avatarOf(s.room, pid)]))])
    : null;
};

const legend = (h: H): Html =>
  h.div([h.Class("sim-legend")], COLORS.map((c) => h.span([h.Class(`sim-key ${c}`)], [shape(h, c)])));

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const left = standing(g);
  const hint = g.n ? `Call ${g.n} · ${plural(left.length, "player")} standing` : "";
  const pause = btn(h, "plain", G({ a: "pause" }), paused(g) ? "Resume" : "Pause", paused(g) ? "play" : "pause");
  switch (g.phase) {
    case "ready":
      return [
        h.div([h.Class("sim-tv sim-ready")], [
          h.div([h.Class("sim-title in")], [h.h1([h.Class("headline")], ["Simon says…"]), h.p([h.Class("subline")], ["Tap the color only when Simon says. If he doesn't say it, don't touch!"])]),
          h.div([h.Class("sim-ready-row")], [legend(h), pie(h, clock(g), m.now, "big")]),
          pawns(h, s, g, left),
        ]),
        [pause],
        "Get ready",
      ];
    case "call": {
      const c = g.call!;
      return [
        h.div([h.Class("sim-tv sim-calling")], [
          bubble(h, c, "pop"),
          fuse(h, g, m.now),
          whosIn(h, s.room, left, g.tapped, "var(--mustard)"),
          outList(h, s, g),
        ]),
        [pause],
        hint,
      ];
    }
    case "result": {
      const c = g.call!;
      const hit = Object.keys(g.misses);
      const fell = hit.filter((pid) => (g.lives[pid] ?? 0) === 0);
      return [
        h.div([h.Class("sim-tv sim-result")], [
          h.div([h.Class("sim-verdict in")], [
            bubble(h, c, "small"),
            h.h2([h.Class("headline")], [
              hit.length === 0
                ? c.simon ? "Everyone got it!" : "Nobody fell for it!"
                : fell.length
                  ? `${andList(fell.map((pid) => nameOf(s.room, pid)))} ${fell.length > 1 ? "are" : "is"} out!`
                  : `${plural(hit.length, "player")} lost a life`,
            ]),
          ]),
          hit.length ? pawns(h, s, g, hit, "hits") : pawns(h, s, g, left),
          outList(h, s, g),
        ]),
        [pause],
        hint,
      ];
    }
    case "gameOver": {
      const ws = g.winners;
      return [
        h.div([h.Class("sim-tv sim-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--orange)" })], [
            h.div([h.Class("big")], ws.slice(0, 4).map((id) => avatarOf(s.room, id))),
            h.h1([], [ws.length > 1 ? `${andList(ws.map((id) => nameOf(s.room, id)))} win!` : `${nameOf(s.room, ws[0])} wins!`]),
            h.p([h.Class("subline")], [`Standing after ${plural(g.n, "call")}`]),
          ]),
          h.div(
            [h.Class("panel sim-board")],
            g.standings.filter((r) => playerOf(s.room, r.pid)).slice(0, 10).map((r) =>
              h.div([h.Class("row")], [
                h.span([h.Class("rk")], [String(r.place)]),
                h.span([h.Class("av")], [avatarOf(s.room, r.pid)]),
                h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
                h.span([h.Class("pts")], [plural(r.score, "call")]),
              ]),
            ),
          ),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const pad = (h: H, g: V, live: boolean): Html =>
  h.div(
    [h.Class(`sim-pad ${live ? "live" : "idle"} ${g.me.tap ? "tapped" : ""}`)],
    COLORS.map((c) =>
      h.button(
        [
          h.Type("button"),
          h.Class(`sim-btn ${c} ${g.me.tap === c ? "mine" : ""}`),
          h.AriaLabel(c),
          h.Disabled(!live || g.me.tap !== null),
          h.OnClick(G({ a: "simonTap", color: c })),
        ],
        [shape(h, c)],
      ),
    ),
  );

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated)
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in the next game!", "Watch the big screen and practice your fast fingers.", "h1")], []];
  const top = h.div([h.Class("sim-me")], [hearts(h, g.me.lives, g.rules.lives), h.span([h.Class("sim-listen")], [paused(g) ? "Paused" : g.phase === "call" ? "👂 Listen!" : g.phase === "ready" ? "Get ready…" : ""])]);
  if (g.phase === "gameOver") {
    const row = g.standings.find((r) => r.pid === me.id);
    const won = g.winners.includes(me.id);
    return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : row ? `You came ${ordinal(row.place)}!` : "Good game!", row ? `You lasted ${plural(row.score, "call")}.` : undefined, "h1")], []];
  }
  const miss = g.phase === "result" ? g.misses[me.id] : undefined;
  if (g.me.lives === 0 && !miss) {
    return [[h.div([h.Class("big-pic in")], ["💤"]), say(h, "You're out!", g.call && g.phase === "result" ? `Simon: “${callLine(g.call)}”` : "Cheer everyone on. Who will be last?", "h1")], []];
  }
  switch (g.phase) {
    case "ready":
    case "call":
      return [[top, pad(h, g, g.phase === "call" && !paused(g))], []];
    case "result": {
      const c = g.call!;
      const said = c.simon ? `Simon said tap ${c.color}.` : `Simon didn't say! It was just “tap ${c.color}”.`;
      if (miss)
        return [[
          h.div([h.Class("big-pic in sim-oops")], [MISS[miss].emoji]),
          say(h, g.me.lives === 0 ? "You're out!" : `${MISS[miss].label}!`, g.me.lives === 0 ? `${MISS[miss].label}. ${said}` : `${said} ${livesLeft(g.me.lives)}.`, "h1"),
        ], []];
      return [[top, h.div([h.Class("big-pic in sim-safe")], ["👍"]), say(h, "Still in!", said, "h1")], []];
    }
  }
};

export const helper = (m: Model, h: H, g: V): Html[] => {
  if (g.phase === "gameOver")
    return [
      btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
      h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
    ];
  return [btn(h, "plain sm", G({ a: "pause" }), paused(g) ? "Resume" : "Pause", paused(g) ? "play" : "pause")];
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Lives", [1, 2, 3], o.lives, set("lives")),
  seg(h, "Speed", ["gentle", "normal", "fast"], o.pace, set("pace"), (v) => (v === "gentle" ? "Gentle" : v === "fast" ? "Fast" : "Normal")),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

export const READY_LINE = "Get ready! Only tap when Simon says.";
export const winnersLine = (n: number) => (n > 1 ? "We have winners!" : "We have a winner!");

export const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const fresh = g.phase === "call" && (!prev || prev.phase !== "call" || prev.n !== g.n);
  const judged = g.phase !== "call" && prev?.phase === "call";
  if (onTv) {
    const out: Cue[] = [];
    if (g.phase === "ready" && prev?.phase !== "ready" && g.rules.readAloud) out.push({ kind: "say", text: READY_LINE });
    if (fresh && g.call) out.push(g.rules.readAloud ? { kind: "say", text: callLine(g.call) } : { kind: "beep", freq: 660, dur: 0.12, wave: "square", vol: 0.2 });
    if (judged && Object.keys(g.misses).length) out.push({ kind: "beep", freq: 140, dur: 0.35, wave: "sawtooth", vol: 0.2 });
    if (g.phase === "gameOver" && prev?.phase !== "gameOver" && g.rules.readAloud) out.push({ kind: "say", text: winnersLine(g.winners.length) });
    return out;
  }
  if (!me || !prev) return [];
  if (judged && g.misses[me.id]) return [{ kind: "buzz", pattern: [300, 80, 300] }];
  return [];
};

export const SimonUi: GameUi<V> = {
  teamless: true,
  quietPhone: true, // a sound on one phone would tip off the next
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🙋"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
};
