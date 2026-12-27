// Freeze Dance screens. TV: a disco floor of bouncing pawns while the music plays, then a giant
// FREEZE! the instant it stops (the music itself is cut on the dot by music/floor.ts), pawns
// icing over as phones tap, and who's out. Phone: one huge FREEZE button that looks exactly the
// same whether the music is playing or not, so your ears have to do the work.
import { Option } from "effect";
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { FreezeMiss, FreezeView } from "../../../src/games/freeze/protocol";
import { G, confirm, roomAct, type Model } from "../main";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = FreezeView;

export const MISS: Readonly<Record<FreezeMiss, { emoji: string; label: string }>> = {
  early: { emoji: "🙈", label: "Too soon" },
  slow: { emoji: "🐢", label: "Too slow" },
  judged: { emoji: "👀", label: "The judge saw that" },
};

/** The songs' tempo (beats per minute), for the pawns' bounce. Same order as music/dance.ts. */
const BPM = [124, 112, 128, 118];

const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const livesLeft = (n: number) => `${n} ${n === 1 ? "life" : "lives"} left`;
const stopped = (g: V, now: number) => g.song !== null && now >= g.song.stopAt;
const missed = (g: V) => Object.keys(g.misses);
const outNow = (g: V) => missed(g).filter((pid) => (g.lives[pid] ?? 0) === 0);
const outBefore = (g: V) => g.seated.filter((pid) => !g.dancing.includes(pid));

const hearts = (h: H, left: number, of: number, cls = ""): Html | null =>
  of > 1
    ? h.span([h.Class(`frz-hearts ${cls}`), h.AriaLabel(livesLeft(left))],
        Array.from({ length: of }, (_, i) => h.span([h.Class(i < left ? "on" : "off")], [i < left ? "❤️" : "🤍"])))
    : null;

const ball = (h: H, cls = ""): Html => h.span([h.Class(`frz-ball ${cls}`), h.AriaHidden(true)], []);

// ---------- TV ----------

const pawns = (h: H, s: P.State, g: V, ids: ReadonlyArray<string>, now: number, cls = ""): Html => {
  const frozen = new Set(g.frozen);
  const before = g.song !== null && now < g.song.stopAt;
  return h.div(
    [h.Class(`frz-floor ${ids.length > 14 ? "many" : ""} ${cls}`)],
    ids.map((pid, i) => {
      const miss = g.misses[pid];
      const ice = frozen.has(pid) && !before;
      const oops = frozen.has(pid) && before;
      const asleep = playerOf(s.room, pid)?.connected === false && !g.judged.includes(pid);
      return h.div([h.Class(`frz-pawn ${ice ? "ice" : ""} ${oops ? "oops" : ""} ${miss ? "hit" : ""} ${asleep ? "asleep" : ""}`), h.Style({ "--i": String(i) })], [
        h.span([h.Class("av")], [avatarOf(s.room, pid), ice ? h.span([h.Class("frost")], ["❄️"]) : null, oops ? h.span([h.Class("frost")], ["🙈"]) : null]),
        h.span([h.Class("nm")], [nameOf(s.room, pid)]),
        miss ? h.span([h.Class("why")], [MISS[miss].emoji, " ", MISS[miss].label]) : hearts(h, g.lives[pid] ?? 0, g.rules.lives, "sm"),
      ]);
    }),
  );
};

const outList = (h: H, s: P.State, g: V): Html | null => {
  const out = outBefore(g);
  return out.length
    ? h.div([h.Class("frz-out")], [h.small([], ["Out"]), ...out.map((pid) => h.span([h.Class("av"), h.Title(nameOf(s.room, pid))], [avatarOf(s.room, pid)]))])
    : null;
};

/** The judge's panel: tap anyone who moved (kids without phones, or everyone in judge mode). */
const judgePanel = (h: H, s: P.State, g: V, cls = ""): Html => {
  const who = g.rules.mode === "judge" ? g.dancing : g.dancing.filter((pid) => g.judged.includes(pid) || pid in g.misses);
  return h.div([h.Class(`frz-judge ${cls}`)], [
    h.p([h.Class("ask")], [g.rules.mode === "judge" ? "Judge: tap everyone who moved." : "Judge: did any of these dancers move?"]),
    h.div(
      [h.Class("chips")],
      who.map((pid) =>
        h.button([h.Type("button"), h.Class(`frz-chip ${pid in g.misses ? "on" : ""}`), h.AriaPressed(String(pid in g.misses)), h.OnClick(G({ a: "freezeMark", pid }))], [
          h.span([h.Class("av")], [avatarOf(s.room, pid)]),
          nameOf(s.room, pid),
          pid in g.misses ? h.span([h.Class("tag")], ["moved"]) : null,
        ]),
      ),
    ),
  ]);
};

const verdict = (s: P.State, g: V): string => {
  if (g.redo) return "Everybody moved! Same song again.";
  const out = outNow(g), hit = missed(g);
  if (!hit.length) return g.waitingOnJudge ? "Freeze! Who moved?" : "Great statues! Nobody's out.";
  if (out.length) return `${andList(out.map((pid) => nameOf(s.room, pid)))} ${out.length > 1 ? "are" : "is"} out!`;
  return `${plural(hit.length, "dancer")} lost a life`;
};

const tvDance = (m: Model, h: H, s: P.State, g: V): Html => {
  const song = g.song!;
  const now = m.now;
  const beat = 60 / (BPM[song.track % BPM.length] * song.tempo);
  if (now < song.stopAt)
    return h.div([h.Class("frz-tv frz-party"), h.Style({ "--beat": `${beat.toFixed(3)}s` })], [
      ball(h, "spin"),
      h.h1([h.Class("frz-shout dance")], ["Dance!"]),
      pawns(h, s, g, g.dancing, now),
      outList(h, s, g),
    ]);
  const hold = g.rules.mode === "judge";
  const left = Math.max(0, (g.deadline ?? now) - now);
  return h.div([h.Class("frz-tv frz-stopped")], [
    h.h1([h.Class("frz-shout freeze")], ["FREEZE!"]),
    h.p([h.Class("subline")], [hold ? `Hold it… ${Math.ceil(left / 1000)}` : "Tap FREEZE! Statues, don't move!"]),
    pawns(h, s, g, g.dancing, now),
  ]);
};

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const hint = g.n ? `Song ${g.n} · ${plural(g.dancing.length, "dancer")} in` : "";
  switch (g.phase) {
    case "ready":
      return [
        h.div([h.Class("frz-tv frz-ready")], [
          ball(h),
          h.div([h.Class("frz-title in")], [
            h.h1([h.Class("headline")], ["Freeze Dance!"]),
            h.p([h.Class("subline")], [
              g.rules.mode === "judge"
                ? "Dance while the music plays. When it stops, freeze like a statue! The judge is watching."
                : "Dance while the music plays. When it stops, FREEZE and tap your phone!",
            ]),
          ]),
          pie(h, { turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null }, m.now, "big"),
          pawns(h, s, g, g.dancing, m.now),
        ]),
        [],
        "Get ready to dance",
      ];
    case "dance":
      return [tvDance(m, h, s, g), [], hint];
    case "result": {
      const hit = missed(g);
      const fast = g.reactions[0];
      return [
        h.div([h.Class("frz-tv frz-result")], [
          h.div([h.Class("frz-verdict in")], [
            h.h2([h.Class("headline")], [verdict(s, g)]),
            fast && !g.redo ? h.p([h.Class("frz-fast")], ["⚡ Fastest freeze: ", h.b([], [nameOf(s.room, fast.pid)]), ` in ${secs(fast.ms)}`]) : null,
          ]),
          hit.length && !g.waitingOnJudge ? pawns(h, s, g, hit, m.now, "hits") : pawns(h, s, g, g.dancing, m.now),
          g.waitingOnJudge || g.judged.length ? judgePanel(h, s, g) : null,
          outList(h, s, g),
        ]),
        g.waitingOnJudge ? [btn(h, "go", G({ a: "freezeNext" }), "Next song", "play")] : [],
        hint,
      ];
    }
    case "gameOver": {
      const ws = g.winners;
      return [
        h.div([h.Class("frz-tv frz-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--orange)" })], [
            h.div([h.Class("big")], ws.slice(0, 4).map((id) => avatarOf(s.room, id))),
            h.h1([], [ws.length > 1 ? `${andList(ws.map((id) => nameOf(s.room, id)))} win!` : `${nameOf(s.room, ws[0])} wins!`]),
            h.p([h.Class("subline")], [`Last dancer${ws.length > 1 ? "s" : ""} standing after ${plural(g.n, "song")}`]),
          ]),
          h.div(
            [h.Class("panel frz-board")],
            g.standings.filter((r) => playerOf(s.room, r.pid)).slice(0, 10).map((r) =>
              h.div([h.Class("row")], [
                h.span([h.Class("rk")], [String(r.place)]),
                h.span([h.Class("av")], [avatarOf(s.room, r.pid)]),
                h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
                h.span([h.Class("pts")], [plural(r.score, "song")]),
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

const freezeButton = (h: H, g: V, live: boolean): Html =>
  h.button(
    [
      h.Type("button"),
      h.Class(`frz-btn ${g.me.frozen ? "done" : ""} ${live ? "live" : "idle"}`),
      h.Disabled(!live || g.me.frozen),
      // pointerdown, not click: a click lands when the finger lifts, a little later
      h.OnPointerDown(() => Option.some(G({ a: "freezeTap" }))),
      h.OnClick(G({ a: "freezeTap" })),
    ],
    g.me.frozen
      ? [h.span([h.Class("ice")], ["🧊"]), h.span([h.Class("word")], ["Frozen!"]), h.span([h.Class("sub")], ["Hold still…"])]
      : [h.span([h.Class("ice")], ["❄️"]), h.span([h.Class("word")], ["FREEZE"]), h.span([h.Class("sub")], [live ? "Tap when the music stops" : "Get ready…"])],
  );

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated)
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in the next game!", "Dance along anyway!", "h1")], []];
  if (g.phase === "gameOver") {
    const row = g.standings.find((r) => r.pid === me.id);
    const won = g.winners.includes(me.id);
    return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : row ? `You came ${ordinal(row.place)}!` : "Good game!", row ? `You lasted ${plural(row.score, "song")}.` : undefined, "h1")], []];
  }
  const miss = g.phase === "result" ? g.misses[me.id] : undefined;
  if (!g.dancing.includes(me.id))
    return [[h.div([h.Class("big-pic in")], ["💃"]), say(h, "You're out!", "Keep dancing anyway! Who will be the last statue?", "h1")], []];
  const top = h.div([h.Class("frz-me")], [hearts(h, g.me.lives, g.rules.lives), h.span([h.Class("frz-listen")], ["👂 Listen!"])]);
  if (g.phase === "result") {
    if (g.redo) return [[h.div([h.Class("big-pic in")], ["🔁"]), say(h, "Everybody moved!", "Same song again. Listen closely!", "h1")], []];
    if (miss) {
      const out = g.me.lives === 0;
      return [[
        h.div([h.Class("big-pic in frz-oops")], [MISS[miss].emoji]),
        say(h, out ? "You're out!" : `${MISS[miss].label}!`, `${miss === "early" ? "The music was still playing." : miss === "slow" ? "Others froze faster." : "Statues can't wiggle!"}${out ? "" : ` ${livesLeft(g.me.lives)}.`}`, "h1"),
      ], []];
    }
    const mine = g.reactions.find((r) => r.pid === me.id);
    if (g.waitingOnJudge && g.me.judged) return [[h.div([h.Class("big-pic in frz-cool")], ["🗿"]), say(h, "Hold that statue!", "The judge is looking…", "h1")], []];
    return [[h.div([h.Class("big-pic in frz-cool")], ["😎"]), say(h, "Still in!", mine ? `You froze in ${secs(mine.ms)}.` : "Great statue!", "h1")], []];
  }
  if (g.me.judged)
    return [[
      h.div([h.Class("big-pic in frz-cool")], ["🕺"]),
      say(h, "Dance!", "When the music stops, freeze like a statue. The judge is watching!", "h1"),
    ], []];
  return [[top, freezeButton(h, g, g.phase === "dance")], []];
};

export const helper = (m: Model, h: H, s: P.State, g: V): Html[] => {
  if (g.phase === "gameOver")
    return [
      btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
      h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
    ];
  if (g.phase === "result" && (g.waitingOnJudge || g.judged.length))
    return [judgePanel(h, s, g, "sm"), btn(h, "go sm", G({ a: "freezeNext" }), "Next song", "play")];
  return [];
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Freeze on", ["phones", "judge"], o.mode, set("mode"), (v) => (v === "judge" ? "A judge" : "Phones")),
  seg(h, "Speed", ["gentle", "normal", "fast"], o.pace, set("pace"), (v) => (v === "gentle" ? "Gentle" : v === "fast" ? "Fast" : "Normal")),
  // a judge picks who moved, so nobody is timed
  ...(o.mode === "judge" ? [] : [seg(h, "Out each stop", ["auto", "one", "few"], o.cut, set("cut"), (v) => (v === "auto" ? "Auto" : v === "one" ? "Slowest one" : "Slowest few"))]),
  seg(h, "Lives", [1, 2, 3], o.lives, set("lives")),
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

export const READY_LINE = "Get ready to dance! When the music stops, freeze!";
export const REDO_LINE = "Everybody moved! Let's try that again.";
export const NOBODY_LINE = "Great statues! Nobody's out.";
export const winnersLine = (n: number) => (n > 1 ? "We have winners!" : "We have a winner!");

const songKey = (g: V) => (g.song ? `${g.song.n}:${g.song.startAt}` : "");

export const cues = (prev: V | null, g: V, { onTv, me, state }: { onTv: boolean; me: P.PlayerView | null; state: P.State }): Cue[] => {
  const judged = g.phase === "result" && prev?.phase === "dance";
  if (onTv) {
    const out: Cue[] = [];
    if (!prev) out.push({ kind: "floor", song: null }); // warms the songs up
    if (g.phase === "dance" && g.song && songKey(g) !== (prev ? songKey(prev) : "") ) {
      const { n, track, tempo, startAt, stopAt } = g.song;
      out.push({ kind: "floor", song: { key: `${n}:${startAt}`, track, tempo, startAt, stopAt } });
    }
    if (g.phase !== "dance" && prev?.phase === "dance" && prev.song && g.phase !== "result") out.push({ kind: "floor", song: null });
    if (g.rules.readAloud) {
      if (g.phase === "ready" && prev?.phase !== "ready") out.push({ kind: "say", text: READY_LINE });
      if (judged && g.redo) out.push({ kind: "say", text: REDO_LINE });
      else if (judged && !g.waitingOnJudge) {
        const fell = outNow(g).map((pid) => nameOf(state.room, pid));
        out.push({ kind: "say", text: fell.length ? `${andList(fell)} ${fell.length > 1 ? "are" : "is"} out!` : missed(g).length ? `${plural(missed(g).length, "dancer")} lost a life!` : NOBODY_LINE });
      }
      if (g.phase === "gameOver" && prev?.phase !== "gameOver") out.push({ kind: "say", text: winnersLine(g.winners.length) });
    }
    return out;
  }
  // Phones only ever sound for your own tap and your own result, never for the stop itself.
  if (!me || !prev) return [];
  if (g.me.frozen && !prev.me.frozen) return [{ kind: "phone", cue: "lockIn" }];
  if (judged && g.me.seated && g.dancing.includes(me.id)) return [{ kind: "phone", cue: g.misses[me.id] ? "oops" : "yay" }];
  return [];
};

export const FreezeUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🕺"]),
  lobbyOpts,
  tv,
  phone,
  helper,
  helperNeeds: (g) => (g.phase === "result" && g.waitingOnJudge ? "Who moved?" : null),
  cues,
  // The dance floor (music/floor.ts) plays the songs; the house band sits out until the end.
  music: (g) => (g.phase === "gameOver" ? undefined : { bed: "off", intensity: 0 }),
};
