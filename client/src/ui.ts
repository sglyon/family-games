// Game-box primitives shared by the TV and phone views: drawn icons, the hat of names,
// the spinner timer (pie), team board lanes (pile), name tags.
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../src/protocol";
import { mostHidden } from "../../src/kit/sides";
import type { Cue, CueCtx } from "./games/types";
import type { Message } from "./main";

type H = HtmlBuilder<Message>;

// One stroke family (24 grid, 2.6 round) for every control icon.
const ICONS = {
  play: ["M8 5.2v13.6L19 12z"],
  paw: ["M12 13c-3 0-5.5 2.6-5.5 4.8 0 1.6 1.4 2.4 3 2.1 1-.2 1.6-.6 2.5-.6s1.5.4 2.5.6c1.6.3 3-.5 3-2.1C17.5 15.6 15 13 12 13z", "M6 9.5a1.6 2 0 1 0 .1 0", "M9.8 5.5a1.7 2.1 0 1 0 .1 0", "M14.2 5.5a1.7 2.1 0 1 0 .1 0", "M18 9.5a1.6 2 0 1 0 .1 0"],
  person: ["M12 3.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z", "M5 20.5c.6-4.2 3.3-6.5 7-6.5s6.4 2.3 7 6.5"],
  box: ["M4 8.5l8-4 8 4v8l-8 4-8-4z", "M4 8.5l8 4 8-4", "M12 12.5v8"],
  ball: ["M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z", "M3.8 10c3 1.6 5.4 4.6 6.2 10.3", "M14 3.7c-.6 4.2 1.3 8 6.4 9.6"],
  check: ["M4.5 12.8l5 5L19.5 6.8"],
  skip: ["M5 6l6.5 6L5 18", "M12.5 6l6.5 6-6.5 6"],
  undo: ["M9 14L4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"],
  pause: ["M8.5 5v14", "M15.5 5v14"],
  stop: ["M6.5 6.5h11v11h-11z"],
  shuffle: ["M3 7h3.5c4 0 6.5 10 11 10H21", "M3 17h3.5c1.6 0 2.8-1.6 3.9-3.6", "M13.6 9.6C14.7 8 15.8 7 17.5 7H21", "M18 4l3 3-3 3", "M18 14l3 3-3 3"],
  plus: ["M12 5v14", "M5 12h14"],
  dice: ["M5.5 4h13a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4z", "M9 9h.01", "M15 9h.01", "M12 12h.01", "M9 15h.01", "M15 15h.01"],
  x: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"],
  star: ["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"],
  door: ["M14 4h5v16h-5", "M10 8l-4 4 4 4", "M6 12h10"],
  swap: ["M5 8h13l-3.5-3.5", "M19 16H6l3.5 3.5"],
  talk: ["M4 5.5h16v10.5H11l-5 4v-4H4z"],
  act: ["M12 2.8a2 2 0 1 1 0 4 2 2 0 0 1 0-4z", "M12 9v6", "M12 15l-3.5 5.5", "M12 15l3.5 5.5", "M5 6l7 4.5L19 6"],
  moon: ["M19.5 14.5A7.8 7.8 0 1 1 9.5 4.5a6.2 6.2 0 0 0 10 10z"],
  tv: ["M3.5 5.5h17v11h-17z", "M9 20.5h6", "M12 16.5v4"],
  phone: ["M8 2.8h8a1.5 1.5 0 0 1 1.5 1.5v15.4a1.5 1.5 0 0 1-1.5 1.5H8a1.5 1.5 0 0 1-1.5-1.5V4.3A1.5 1.5 0 0 1 8 2.8z", "M11 18h2"],
  home: ["M4 11l8-7 8 7", "M6.5 9.5V20h11V9.5"],
  note: ["M9 17.5V5.5l10-2v12", "M6.3 14.8a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z", "M16.3 12.8a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z"],
  mute: ["M9 17.5V5.5l10-2v12", "M6.3 14.8a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z", "M16.3 12.8a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z", "M3 3l18 18"],
  book: ["M3.5 5.5c2.8-1.2 5.8-1 8.5.9 2.7-1.9 5.7-2.1 8.5-.9v13.2c-2.8-1.2-5.8-1-8.5.9-2.7-1.9-5.7-2.1-8.5-.9z", "M12 6.4v13.6"],
  bell: ["M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z", "M10 20.5a2 2 0 0 0 4 0"],
  share: ["M12 15V3.5", "M8 7l4-4 4 4", "M7 10.5H5.5v10h13v-10H17"],
  back: ["M15 4.5L7.5 12l7.5 7.5"],
  pencil: ["M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z", "M13.5 7l3 3"],
  eye: ["M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z", "M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z"],
} as const;
export type IconName = keyof typeof ICONS;

export const icon = (h: H, name: IconName): Html =>
  h.svg(
    [h.Class(`i i-${name}`), h.ViewBox("0 0 24 24"), h.AriaHidden(true)],
    ICONS[name].map((d) => h.path([h.D(d)])),
  );

/** Round rule glyph: talk, a single "1", or a figure acting. */
export const roundGlyph = (h: H, round: number): Html =>
  round === 1 ? h.span([h.Class("one")], ["1"]) : icon(h, round === 2 ? "act" : "talk");

export const rule = (h: H, g: P.NameGameView, round = g.round, cls = ""): Html => {
  const r = g.rounds[round];
  if (!r) return null;
  return h.div(
    [h.Class(`rule ${cls}`)],
    [h.span([h.Class("glyph")], [roundGlyph(h, round)]), h.div([], [h.b([], [`Round ${round + 1}: ${r.name}`]), h.small([], [r.rule])])],
  );
};

/** The hat of names, drawn like a board-game piece: thick brown outline, stripe band. */
export const hat = (h: H, count: number | null, size: string, cls = ""): Html =>
  h.div(
    [h.Class(`hat ${cls}`), h.Style({ "--hat": size }), h.AriaLabel(count === null ? "The hat" : `${count} names in the hat`)],
    [
      h.svg(
        [h.ViewBox("0 0 220 190"), h.AriaHidden(true)],
        [
          h.path([h.D("M54 26Q110 12 166 26L156 146Q110 158 64 146Z"), h.Fill("#3b2314")]),
          h.path([h.D("M62 104Q110 114 158 104L157 118Q110 128 63 118Z"), h.Fill("#e2572b")]),
          h.path([h.D("M63 118Q110 128 157 118L156 132Q110 142 64 132Z"), h.Fill("#f29a24")]),
          h.path([h.D("M64 132Q110 142 156 132L156 146Q110 156 64 146Z"), h.Fill("#f6c63c")]),
          h.path([h.D("M8 158Q110 128 212 158Q214 182 110 184Q6 182 8 158Z"), h.Fill("#3b2314")]),
          h.path([h.D("M70 34Q110 26 150 34"), h.Stroke("rgba(255,246,223,.22)"), h.StrokeWidth("5"), h.Fill("none"), h.StrokeLinecap("round")]),
        ],
      ),
      count === null ? null : h.span([h.Class("count")], [String(count)]),
    ],
  );

/** Turn timer: a board-game spinner whose teal wedge shrinks. Readable without the number. */
/** Anything with a turn clock. */
export interface Clock { turnMs: number; pausedLeft: number | null; deadline: number | null }
/** Anything with team scores and a team whose turn it is. */
export interface Scored { totals: ReadonlyArray<number>; teamTurn: number; giver: string | null }

export const pie = (h: H, g: Clock, now: number, cls = "", inner?: Html): Html => {
  const total = Math.max(1, g.turnMs);
  const left = g.pausedLeft !== null ? g.pausedLeft : g.deadline ? Math.max(0, g.deadline - now) : g.turnMs;
  const secs = Math.ceil(left / 1000);
  const frac = Math.min(1, left / total);
  const low = g.pausedLeft === null && g.deadline !== null && secs <= 5;
  return h.div(
    [
      h.Class(`spinner ${cls} ${low ? "low" : ""} ${g.pausedLeft !== null ? "paused" : ""}`),
      h.Style({ "--frac": frac.toFixed(4) }),
      h.Role("timer"),
      h.AriaLabel(`${secs} seconds left`),
    ],
    [
      h.span([h.Class("wedge")], []),
      h.span([h.Class("ticks")], []),
      h.span([h.Class("arrow")], []),
      h.span([h.Class("hub")], [inner ?? (g.pausedLeft !== null ? icon(h, "pause") : String(secs))]),
    ],
  );
};

export const teamOf = (room: P.RoomView, i: number | null): P.Team =>
  (i === null ? undefined : room.teams[i]) ?? { name: "?", emoji: "❔", color: "#6a6f96" };

/** A team's lane on the board: one square per name caught, the pawn on the latest. */
export const pile = (h: H, room: P.RoomView, totals: ReadonlyArray<number>, i: number, turn: boolean, len = 12): Html => {
  const t = teamOf(room, i);
  const n = totals[i] ?? 0;
  return h.div(
    [h.Class(`lane ${turn ? "turn" : ""}`), h.Style({ "--team": t.color })],
    [
      h.span([h.Class("who")], [h.span([h.Class("em")], [t.emoji]), t.name]),
      h.span(
        [h.Class("squares"), h.AriaHidden(true)],
        Array.from({ length: len }, (_, k) => h.i([h.Class(k < n ? "on" : "")], k === n - 1 || (n === 0 && k === 0) ? [h.b([h.Class(n === 0 ? "pawn start" : "pawn")], [])] : [])),
      ),
      h.span([h.Class("score")], [String(n)]),
    ],
  );
};

export const tag = (h: H, p: P.PlayerView, room: P.RoomView, attrs: ReturnType<H["OnClick"]>[] = [], el: "span" | "button" = "span"): Html =>
  h[el](
    [h.Class(`tag ${p.connected ? "" : "asleep"}`), h.Style({ "--team": teamOf(room, p.team).color }), ...attrs],
    [
      h.span([h.Class("av")], [p.avatar]),
      h.span([h.Class("nm")], [p.name]),
      p.vip ? h.span([h.Class("star"), h.AriaLabel("helper")], [icon(h, "star")]) : null,
      p.connected ? null : h.span([h.Class("zz"), h.AriaLabel("phone asleep")], [icon(h, "moon")]),
    ],
  );

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const say = (h: H, big: string, small?: string, size: "h1" | "h2" = "h2"): Html =>
  h.div([h.Class("say")], [h[size]([], [big]), small ? h.p([], [small]) : null]);

export const teamPill = (h: H, room: P.RoomView, team: number): Html => {
  const t = teamOf(room, team);
  return h.span([h.Class("pill"), h.Style({ "--team": t.color })], [h.span([], [t.emoji]), t.name]);
};

/** The player whose turn it is, in their team color. */
export const giverTag = (h: H, room: P.RoomView, g: Scored, cls = ""): Html => {
  const p = playerOf(room, g.giver);
  const t = teamOf(room, g.teamTurn);
  return h.div(
    [h.Class(`giver-tag ${cls}`), h.Style({ "--team": t.color })],
    [
      h.span([h.Class("av")], [p?.avatar ?? "?"]),
      h.div([], [h.b([], [p?.name ?? "Someone"]), h.small([], [`${t.emoji} ${t.name}`, p && !p.connected ? " · phone asleep" : ""])]),
    ],
  );
};

/** TV layout for team games: the score board along the bottom, the action above it. */
export const stage = (h: H, room: P.RoomView, g: Pick<Scored, "totals" | "teamTurn">, center: Html[], highlight: boolean): Html => {
  const ids = room.teams.map((_, i) => i).filter((i) => i < g.totals.length);
  const len = Math.max(20, Math.ceil((Math.max(...g.totals) + 1) / 20) * 20); // full rows of 20
  return h.div(
    [h.Class("stage")],
    [
      h.div([h.Class("board")], ids.map((i) => pile(h, room, g.totals, i, highlight && g.teamTurn === i, len))),
      h.div([h.Class("stage-center")], center),
    ],
  );
};

export type SlipView = { readonly text: string; readonly emoji?: string | undefined };
export const slips = (h: H, got: ReadonlyArray<SlipView>, cls = ""): Html =>
  got.length
    ? h.div(
        [h.Class(`slips ${cls}`)],
        got.map((x, k) => h.span([h.Class("slip dropped"), h.Style({ "animation-delay": `${k * 70}ms` })], [x.emoji ? `${x.emoji} ` : "", x.text])),
      )
    : null;

export const confetti = (h: H, room: P.RoomView): Html =>
  h.div(
    [h.Class("confetti"), h.AriaHidden(true)],
    Array.from({ length: 36 }, (_, k) =>
      h.i(
        [
          h.Style({
            left: `${(k * 37) % 100}%`,
            background: [...room.teams.map((t) => t.color), "#ffc531", "#ff5fa2", "#fff8e9"][k % (room.teams.length + 3)],
            "animation-duration": `${4 + ((k * 13) % 5)}s`,
            "animation-delay": `${-((k * 7) % 6)}s`,
          }),
        ],
        [],
      ),
    ),
  );

export const winners = (totals: ReadonlyArray<number>): number[] => {
  const max = Math.max(...totals);
  return totals.flatMap((v, i) => (v === max ? [i] : []));
};

/** The TV's winner card. */
export const winnerCard = (h: H, room: P.RoomView, totals: ReadonlyArray<number>): Html => {
  const ws = winners(totals);
  const w = teamOf(room, ws[0] ?? null);
  return h.div(
    [h.Class("panel winner in"), h.Style({ "--team": ws.length > 1 ? "#ff5fa2" : w.color })],
    [h.div([h.Class("big")], [ws.length > 1 ? "🤝" : w.emoji]), h.h1([], [ws.length > 1 ? "It's a tie!" : `${w.name} win!`])],
  );
};

/** The phone's end-of-game screen. */
export const phoneOver = (h: H, room: P.RoomView, me: P.PlayerView, totals: ReadonlyArray<number>): Html[] => {
  const won = me.team !== null && winners(totals).includes(me.team);
  return [
    h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]),
    say(h, won ? "Your team won!" : "Good game!", `${teamOf(room, me.team).name}: ${me.team !== null ? (totals[me.team] ?? 0) : 0}`, "h1"),
  ];
};

/** A two-tap button: the first tap arms it, the second within a few seconds sends. */
export const confirmBtn = (h: H, armed: string | null, key: string, msg: Message, cls: string, label: string, again: string, ic: IconName): Html =>
  h.button([h.Class(`btn ${cls}`), h.Type("button"), h.OnClick(msg)], [icon(h, ic), armed === key ? again : label]);

/** A labelled segmented control (lobby options, team count). */
export const seg = (h: H, label: string, values: ReadonlyArray<P.Opts[string]>, current: unknown, toMsg: (v: P.Opts[string]) => Message, fmt: (v: P.Opts[string]) => string = String): Html =>
  h.span(
    [h.Class("optlabel")],
    [
      label,
      h.span(
        [h.Class("seg"), h.Role("radiogroup"), h.AriaLabel(label)],
        values.map((v) => h.button([h.Type("button"), h.Class(v === current ? "on" : ""), h.Role("radio"), h.AriaChecked(v === current), h.OnClick(toMsg(v))], [fmt(v)])),
      ),
    ],
  );

/** The lobby's note when a hidden side can't be as big as asked at this table (0 asks for auto). */
export const cappedNote = (players: number, asked: unknown, one: string, many: string): string | null => {
  const most = mostHidden(players);
  return Number(asked) > most ? `With ${players} players: ${most} ${most === 1 ? one : many}` : null;
};

export const yesNo = (v: P.Opts[string]) => (v ? "Yes" : "No");

/** The usual cues for a timed team turn: a ding per card got (TV), a buzzer at time (TV + phones),
 *  a tap when the turn starts, and a long buzz on the phone of whoever is up next. */
export const turnCues = (pg: { phase: string; turnGotCount: number; giver: string | null } | null, g: NonNullable<typeof pg>, ctx: CueCtx): Cue[] => {
  const out: Cue[] = [];
  if (!pg) return out;
  const beepC = (freq: number, dur: number, wave: OscillatorType, vol: number): Cue => ({ kind: "beep", freq, dur, wave, vol });
  if (ctx.onTv && g.phase === "turn" && g.turnGotCount > pg.turnGotCount) out.push(beepC(880, 0.1, "sine", 0.25), beepC(1320, 0.15, "sine", 0.25));
  if (pg.phase === "turn" && g.phase !== "turn") {
    if (ctx.onTv) out.push(beepC(180, 0.6, "sawtooth", 0.3));
    out.push({ kind: "buzz", pattern: [200, 100, 200] });
  }
  if (g.phase === "turn" && pg.phase !== "turn") out.push({ kind: "buzz", pattern: [60] });
  if (ctx.me && g.giver === ctx.me.id && pg.giver !== ctx.me.id && g.phase === "ready") out.push({ kind: "buzz", pattern: [100, 60, 100, 60, 300] });
  return out;
};

export const btn = (h: H, cls: string, msg: Message, label: string, ic?: IconName, disabled = false): Html =>
  h.button([h.Class(`btn ${cls}`), h.Type("button"), h.OnClick(msg), h.Disabled(disabled)], [ic ? icon(h, ic) : null, label]);

// ---------- players and standings (shared by every game's views) ----------

export const playerOf = (room: P.RoomView, id: string | null | undefined): P.PlayerView | undefined =>
  id == null ? undefined : room.players.find((p) => p.id === id);
export const nameOf = (room: P.RoomView, id: string | null | undefined, fallback = "Someone"): string => playerOf(room, id)?.name ?? fallback;
export const avatarOf = (room: P.RoomView, id: string | null | undefined, fallback = "❔"): string => playerOf(room, id)?.avatar ?? fallback;

/** "Mia", "Mia and Leo", "Mia, Leo and Ava". */
export const andList = (names: ReadonlyArray<string>): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export const ordinal = (n: number): string =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** Who has handed in: one avatar per seated player, ticked when done, dimmed when the phone sleeps. */
export const whosIn = (h: H, room: P.RoomView, seated: ReadonlyArray<string>, done: ReadonlyArray<string>, color = "var(--amber)"): Html =>
  h.div(
    [h.Class("progress")],
    seated.map((id) => {
      const p = playerOf(room, id);
      const ok = done.includes(id);
      return h.div(
        [h.Class(`p ${p?.connected ? "" : "asleep"}`), h.Style({ "--team": color })],
        [h.span([h.Class("av")], [p?.avatar ?? "?", ok ? h.span([h.Class("done")], [icon(h, "check")]) : null]), p?.name ?? "?"],
      );
    }),
  );

/** The iOS app's back button (it has no browser chrome): a round glass chevron. `inline` sits in a
 *  screen's own top row; otherwise it floats top left. On the Duo both join the right-hand rail. */
export const backButton = (h: H, label: string, go: { href: string } | { msg: Message }, inline = false): Html =>
  "href" in go
    ? h.a([h.Class(`nav-back${inline ? " inline" : ""}`), h.Href(go.href), h.AriaLabel(label)], [icon(h, "back")])
    : h.button([h.Class(`nav-back${inline ? " inline" : ""}`), h.Type("button"), h.OnClick(go.msg), h.AriaLabel(label)], [icon(h, "back")]);
