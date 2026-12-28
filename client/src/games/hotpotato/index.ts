// Hot Potato screens. TV: everyone sits round a big circle with the sizzling potato over whoever
// holds it, the round's task in the middle (and the holder's four pictures, so the room can shout
// hints), and a fuse that only shows how hot it is, never how long. Phone: when the potato is on
// your phone (yours, or a kid's you carry) it shakes and ticks: four big picture tiles or an
// "I said it!" button, then who to throw it to. Otherwise you watch who has it and get ready.
import type { Html } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import type { HotPotatoView, PotatoRound, PotatoTask } from "../../../../src/games/hotpotato/protocol";
import { G, confirm, roomAct, type Model } from "../../main";
import type { Music, StingKind } from "../../music";
import { andList, avatarOf, btn, icon, nameOf, ordinal, pie, playerOf, plural, say, seg, yesNo } from "../../ui";
import type { Cue, GameUi, H, SetOpt } from "../types";
import { ensureTicker } from "./ticker";

type V = HotPotatoView;

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: g.pausedLeft });
const active = (g: V) => g.seated.filter((pid) => !g.out.includes(pid));
const HEAT = ["", "Warm", "Hot!", "SIZZLING!"] as const;

/** Fixed lines the TV says when it pops (rotating by round), so the voice can have them ready. */
export const POP_LINES = ["Pop! Too hot to handle!", "Kaboom! Hot potato!", "Pop goes the potato!", "Ouch! That potato was hot!"] as const;
export const popLine = (n: number) => POP_LINES[(n - 1) % POP_LINES.length];
export const roundLine = (r: Pick<PotatoRound, "line">) => r.line;

const potato = (h: H, heat: number, cls = ""): Html =>
  h.span([h.Class(`hp-potato heat-${heat} ${cls}`), h.AriaHidden(true)], [
    h.span([h.Class("spud")], ["🥔"]),
    heat ? h.span([h.Class("fizz")], ["✨"]) : null,
  ]);

const flames = (h: H, heat: number): Html =>
  h.span([h.Class(`hp-heat heat-${heat}`), h.AriaLabel(HEAT[heat] || "Cool")], [
    ...Array.from({ length: 3 }, (_, i) => h.span([h.Class(i < heat ? "on" : "off")], ["🔥"])),
    h.b([], [HEAT[heat]]),
  ]);

const pops = (h: H, n: number): Html | null => (n ? h.span([h.Class("hp-pops"), h.AriaLabel(plural(n, "pop"))], ["💥".repeat(Math.min(n, 4)), n > 4 ? `×${n}` : ""]) : null);

const card = (h: H, r: PotatoRound, total: number | null, cls = ""): Html =>
  h.div([h.Class(`hp-card ${r.kind} ${cls}`)], [
    h.small([], [total ? `Round ${r.n} of ${total}` : `Round ${r.n}`]),
    h.span([h.Class("pic")], [r.emoji]),
    h.b([], [r.line]),
  ]);

const tiles = (h: H, t: Extract<PotatoTask, { kind: "tap" }>, opts: { live: boolean; locked: boolean }): Html =>
  h.div(
    [h.Class(`hp-tiles ${opts.live ? "live" : ""} ${opts.locked ? "locked" : ""}`)],
    t.tiles.map((x, i) =>
      opts.live
        ? h.button(
            [h.Type("button"), h.Class(`hp-tile ${x.wrong ? "wrong" : ""}`), h.AriaLabel(x.text), h.Disabled(x.wrong || opts.locked), h.OnClick(G({ a: "potatoTap", i }))],
            [h.span([h.Class("pic")], [x.emoji]), h.span([h.Class("word")], [x.text])],
          )
        : h.div([h.Class(`hp-tile ${x.wrong ? "wrong" : ""}`)], [h.span([h.Class("pic")], [x.emoji]), h.span([h.Class("word")], [x.text])]),
    ),
  );

// ---------- TV ----------

/** Everyone round a circle; the potato sits on the holder. */
const ring = (h: H, s: P.State, g: V): Html => {
  const ids = g.seated.filter((pid) => playerOf(s.room, pid)); // anyone removed from the room leaves the circle
  const n = ids.length;
  const size = n > 20 ? "many" : n > 12 ? "some" : "";
  return h.div([h.Class(`hp-ring ${size}`)], ids.map((pid, i) => {
    const a = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2;
    const holds = g.holder === pid && g.phase === "live";
    const popped = g.popped === pid && g.phase === "boom";
    const out = g.out.includes(pid);
    return h.div(
      [
        h.Key(pid),
        h.Class(`hp-seat ${holds ? "holds" : ""} ${popped ? "popped" : ""} ${out ? "out" : ""} ${playerOf(s.room, pid)?.connected === false ? "asleep" : ""}`),
        h.Style({ "--x": `${(50 + 46 * Math.cos(a)).toFixed(2)}%`, "--y": `${(50 + 45 * Math.sin(a)).toFixed(2)}%` }),
      ],
      [
        h.span([h.Class("av")], [avatarOf(s.room, pid)]),
        h.span([h.Class("nm")], [nameOf(s.room, pid)]),
        pops(h, g.burns[pid] ?? 0),
        holds ? potato(h, g.heat, "on-seat") : null,
        popped ? h.span([h.Class("hp-burst")], ["💥"]) : null,
      ],
    );
  }));
};

const pauseBtn = (h: H, g: V) => btn(h, "plain", G({ a: "pause" }), g.paused ? "Resume" : "Pause", g.paused ? "play" : "pause");

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const total = g.rules.mode === "rounds" ? g.rules.rounds : null;
  const hint = g.rules.mode === "out" ? `${plural(active(g).length, "player")} left` : g.round ? `Round ${g.round.n} of ${g.rules.rounds}` : "";
  switch (g.phase) {
    case "ready":
      return [
        h.div([h.Class("hp-tv")], [
          ring(h, s, g),
          h.div([h.Class("hp-middle")], [
            h.h1([h.Class("headline hp-title")], ["Hot Potato!"]),
            g.round ? card(h, g.round, total, "in") : null,
            pie(h, clock(g), m.now, "big"),
          ]),
        ]),
        [pauseBtn(h, g)],
        hint,
      ];
    case "live": {
      const holder = g.holder;
      return [
        h.div([h.Class(`hp-tv live heat-${g.heat}`), ...(g.paused ? [] : [h.DataAttribute("hp-tick", String(g.heat)), h.DataAttribute("hp-on", "tv")])], [
          ring(h, s, g),
          h.div([h.Class("hp-middle")], [
            g.round ? card(h, g.round, total, "small") : null,
            h.div([h.Class("hp-holder")], [
              h.span([h.Class("av")], [avatarOf(s.room, holder)]),
              h.b([], [g.paused ? "Paused" : `${nameOf(s.room, holder)} has it!`]),
            ]),
            g.task?.kind === "tap" && !g.armed ? tiles(h, g.task, { live: false, locked: g.locked }) : null,
            g.armed ? h.p([h.Class("hp-throwing")], ["Throw it!"]) : g.task?.kind === "say" ? h.p([h.Class("hp-throwing")], ["Say one out loud!"]) : null,
            flames(h, g.heat),
          ]),
        ]),
        [pauseBtn(h, g)],
        g.throws ? `${hint} · ${plural(g.throws, "throw")}` : hint,
      ];
    }
    case "boom": {
      const who = g.popped;
      const knocked = g.rules.mode === "out";
      return [
        h.div([h.Class("hp-tv boom")], [
          ring(h, s, g),
          h.div([h.Class("hp-middle")], [
            h.div([h.Class("hp-pop in")], [h.span([h.Class("bang")], ["POP!"]), h.span([h.Class("av")], [avatarOf(s.room, who)])]),
            h.h2([h.Class("headline")], [knocked ? `${nameOf(s.room, who)} is out!` : `${nameOf(s.room, who)} got the hot potato!`]),
            h.p([h.Class("subline")], [g.throws ? `After ${plural(g.throws, "throw")}` : "Nobody even threw it!"]),
            pie(h, clock(g), m.now),
          ]),
        ]),
        [pauseBtn(h, g)],
        hint,
      ];
    }
    case "gameOver": {
      const ws = g.winners;
      const many = ws.length > 4;
      return [
        h.div([h.Class("hp-tv hp-over")], [
          h.div([h.Class("panel winner in"), h.Style({ "--team": "var(--orange)" })], [
            h.div([h.Class("big")], ws.slice(0, 4).map((id) => avatarOf(s.room, id))),
            h.h1([], [many ? `${plural(ws.length, "player")} win!` : ws.length > 1 ? `${andList(ws.map((id) => nameOf(s.room, id)))} win!` : `${nameOf(s.room, ws[0])} wins!`]),
            h.p([h.Class("subline")], [g.rules.mode === "out" ? "Last one standing" : (g.burns[ws[0]] ?? 0) === 0 ? "Never got popped!" : "Fewest pops"]),
          ]),
          h.div(
            [h.Class("panel hp-board")],
            g.standings.filter((r) => playerOf(s.room, r.pid)).slice(0, 10).map((r) =>
              h.div([h.Class("row")], [
                h.span([h.Class("rk")], [String(r.place)]),
                h.span([h.Class("av")], [avatarOf(s.room, r.pid)]),
                h.span([h.Class("nm")], [nameOf(s.room, r.pid)]),
                h.span([h.Class("pts")], [r.score ? "💥".repeat(Math.min(r.score, 5)) : "😎"]),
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

const forWho = (s: P.State, me: P.PlayerView, g: V): string | null => (g.holder && g.holder !== me.id ? nameOf(s.room, g.holder) : null);

const hotPhone = (h: H, s: P.State, me: P.PlayerView, g: V): Html[] => {
  const guest = forWho(s, me, g);
  const head = h.div([h.Class(`hp-hot-head heat-${g.heat}`)], [
    potato(h, g.heat),
    h.div([], [h.b([], [guest ? `${guest} has it!` : "You have it!"]), g.round ? h.small([], [g.round.line]) : null]),
  ]);
  const ticking = g.paused ? [] : [h.DataAttribute("hp-tick", String(g.heat)), h.DataAttribute("hp-on", "phone")];
  if (g.paused) return [h.div([h.Class("hp-hot")], [head, say(h, "Paused", "Hold on to it!")])];
  if (g.armed) {
    const pick = g.me.targets;
    return [
      h.div([h.Class("hp-hot throw"), ...ticking], [
        head,
        h.h2([h.Class("hp-throw-title")], ["Throw it to…"]),
        h.button([h.Type("button"), h.Class("btn go hp-surprise"), h.OnClick(G({ a: "potatoThrow", to: null }))], ["🎲 Surprise!"]),
        h.div(
          [h.Class(`hp-targets ${pick.length > 9 ? "many" : ""}`)],
          pick.map((pid) =>
            h.button([h.Key(pid), h.Type("button"), h.Class("hp-target"), h.OnClick(G({ a: "potatoThrow", to: pid }))], [
              h.span([h.Class("av")], [avatarOf(s.room, pid)]),
              h.span([h.Class("nm")], [nameOf(s.room, pid)]),
            ]),
          ),
        ),
      ]),
    ];
  }
  const t = g.task;
  if (t?.kind === "tap")
    return [h.div([h.Class(`hp-hot ${g.locked ? "shake" : ""}`), ...ticking], [head, tiles(h, t, { live: true, locked: g.locked })])];
  if (t?.kind === "say")
    return [
      h.div([h.Class("hp-hot"), ...ticking], [
        head,
        h.div([h.Class("hp-say")], [h.span([h.Class("pic")], [g.round?.emoji ?? "🗣️"]), h.b([], [g.round?.line ?? "Say one!"]), h.small([], ["Out loud, so everyone hears!"])]),
        h.button([h.Type("button"), h.Class("btn go hp-said"), h.Disabled(!t.ready), h.OnClick(G({ a: "potatoSaid" }))], [t.ready ? "I said it!" : "Say it…"]),
      ]),
    ];
  return [head];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (g.phase === "gameOver") {
    const row = g.standings.find((r) => r.pid === me.id);
    const won = g.winners.includes(me.id);
    return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "🥔"]), say(h, won ? "You won!" : row ? `You came ${ordinal(row.place)}!` : "Good game!", row ? (row.score ? `You got popped ${row.score === 1 ? "once" : `${row.score} times`}.` : "You never got popped!") : undefined, "h1")], []];
  }
  if (g.me.hot && g.phase === "live") return [hotPhone(h, s, me, g), []];
  if (!g.me.seated)
    return [[h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in the next game!", "Watch out for the hot potato.", "h1")], []];
  if (g.phase === "boom") {
    const mine = g.popped === me.id;
    const who = nameOf(s.room, g.popped);
    return [[
      h.div([h.Class(`big-pic in ${mine ? "hp-boom-me" : ""}`)], [mine ? "💥" : "😅"]),
      say(h, mine ? "POP! You got it!" : "Phew!", mine ? (g.rules.mode === "out" ? "You're out. Cheer everyone on!" : "Next round starts with you.") : `${who} got the hot potato.`, "h1"),
    ], []];
  }
  if (g.me.out)
    return [[h.div([h.Class("big-pic in")], ["🍿"]), say(h, "You're out!", "Watch who gets popped next.", "h1")], []];
  if (g.phase === "ready")
    return [[g.round ? card(h, g.round, g.rules.mode === "rounds" ? g.rules.rounds : null, "in") : null, say(h, "Get ready!", "The potato is coming…")], []];
  // live, somebody else has it
  return [[
    h.div([h.Class("hp-watch")], [
      h.span([h.Class("av")], [avatarOf(s.room, g.holder)]),
      potato(h, g.heat, "small"),
    ]),
    say(h, g.paused ? "Paused" : `${nameOf(s.room, g.holder)} has it!`, g.round ? `${g.round.line} Get ready to catch!` : "Get ready to catch!"),
    flames(h, g.heat),
  ], []];
};

export const helper = (m: Model, h: H, g: V): Html[] => {
  if (g.phase === "gameOver")
    return [
      btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
      h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
    ];
  return [btn(h, "plain sm", G({ a: "pause" }), g.paused ? "Resume" : "Pause", g.paused ? "play" : "pause")];
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Mode", ["rounds", "out"], o.mode, set("mode"), (v) => (v === "out" ? "Knock out" : "Rounds")),
  ...(o.mode === "out" ? [] : [seg(h, "Rounds", [3, 5, 8], o.rounds, set("rounds"))]),
  seg(h, "Fuse", ["short", "medium", "long"], o.fuse, set("fuse"), (v) => (v === "short" ? "Short" : v === "long" ? "Long" : "Medium")),
  seg(h, "Tasks", ["mix", "pictures", "say"], o.tasks, set("tasks"), (v) => (v === "pictures" ? "Pictures" : v === "say" ? "Say it" : "Mix")),
  seg(h, "Throw to", ["anyone", "next"], o.pass, set("pass"), (v) => (v === "next" ? "Next player" : "Anyone")),
  ...(o.tasks === "pictures" ? [] : [seg(h, "Grown-up prompts", [true, false], o.hard, set("hard"), yesNo)]), // only the spoken tasks have them
  seg(h, "Read aloud", [true, false], o.readAloud, set("readAloud"), yesNo),
];

/** TV: tense music that builds with the heat; calm otherwise. */
const music = (g: V): Music | undefined =>
  g.phase === "live" && !g.paused ? { bed: "tense", intensity: Math.min(1, g.heat / 3) } : g.phase === "gameOver" ? undefined : { bed: "think", intensity: 0 };

const sting = (prev: V | null, g: V): StingKind | null | undefined =>
  g.phase === "boom" && prev?.phase === "live" ? "reveal" : undefined;

export const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  ensureTicker();
  const popped = g.phase === "boom" && prev?.phase === "live";
  const thrown = g.phase === "live" && prev?.phase === "live" && g.throws > prev.throws;
  if (onTv) {
    const out: Cue[] = [];
    if (g.phase === "ready" && prev?.phase !== "ready" && g.round && g.rules.readAloud) out.push({ kind: "say", text: roundLine(g.round) });
    if (thrown) out.push({ kind: "beep", freq: 720, dur: 0.09, wave: "triangle", vol: 0.12 });
    if (popped) {
      out.push({ kind: "beep", freq: 70, dur: 0.7, wave: "sawtooth", vol: 0.3 });
      if (g.rules.readAloud && g.round) out.push({ kind: "say", text: popLine(g.round.n) });
    }
    return out;
  }
  if (!me || !prev) return [];
  const wasHot = prev.me.hot && prev.phase === "live";
  if (popped && wasHot) return [{ kind: "phone", cue: "oops" }, { kind: "buzz", pattern: [500, 80, 300] }];
  if (g.phase === "live" && g.me.hot && (!wasHot || g.holder !== prev.holder)) return [{ kind: "phone", cue: "turn" }];
  if (g.phase === "live" && g.me.hot && wasHot) {
    const wrong = (t: PotatoTask | null) => (t?.kind === "tap" ? t.tiles.filter((x) => x.wrong).length : 0);
    if (wrong(g.task) > wrong(prev.task)) return [{ kind: "phone", cue: "oops" }];
    if (g.armed && !prev.armed) return [{ kind: "phone", cue: "yay" }];
  }
  if (thrown && wasHot && !g.me.hot) return [{ kind: "phone", cue: "lockIn" }];
  if (g.phase === "ready" && prev.phase !== "ready" && g.me.seated && !g.me.out) return [{ kind: "phone", cue: "nudge" }];
  return [];
};

export const HotPotatoUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🥔"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  music,
  sting,
  cues,
};
