// Mind Dial on the TV and phones. The dial is a half-moon gauge with a rainbow rim (the 1975 game
// box look): the TV shows it big with the needle moving live as the team drags it; the clue-giver's
// phone shows the secret scoring wedge on it; dialers' phones put an invisible range slider over
// the gauge, so a finger anywhere along it moves the needle to point straight up from that finger.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { MindDialView } from "../../../src/games/minddial/protocol";
import { G, Message, confirm, gameAct, roomAct, type Model } from "../main";
import { btn, confetti, giverTag, icon, nameOf, phoneOver, pie, playerOf, plural, say, seg, stage, teamOf, winnerCard, yesNo } from "../ui";
import type { Cue, GameUi, H } from "./types";

type V = MindDialView;
type Card = V["card"];
type Ring = NonNullable<V["outcome"]>["ring"];

// ---------- the dial ----------

const CX = 120, CY = 120, R = 108;
/** Rings around the secret spot, widest first: [half-width, points, class]. Mirrors domain RINGS. */
const ZONES: ReadonlyArray<readonly [number, number, string]> = [[16, 2, "near"], [10, 3, "close"], [4, 4, "bull"]];

const clamp = (p: number) => Math.max(0, Math.min(100, p));
const pt = (p: number, r: number): [number, number] => {
  const t = Math.PI * (1 - clamp(p) / 100);
  return [CX + r * Math.cos(t), CY - r * Math.sin(t)];
};
const f = (n: number) => n.toFixed(2);
const wedge = (a: number, b: number, r: number) => {
  const [x1, y1] = pt(a, r), [x2, y2] = pt(b, r);
  return `M${CX} ${CY}L${f(x1)} ${f(y1)}A${r} ${r} 0 0 1 ${f(x2)} ${f(y2)}Z`;
};
const arc = (r: number) => `M${CX - r} ${CY}A${r} ${r} 0 0 1 ${CX + r} ${CY}`;

/** The slider's 0-1000 runs straight across the gauge; the needle points up from the finger. */
export const posOfSlider = (v: number): number => (1 - Math.acos(Math.max(-1, Math.min(1, (2 * v) / 1000 - 1))) / Math.PI) * 100;
export const sliderOfPos = (p: number): number => ((1 + Math.cos(Math.PI * (1 - clamp(p) / 100))) / 2) * 1000;

interface DialOpts {
  readonly target?: number | null;
  readonly needle: number | null; // null: no needle (the giver studying the secret)
  readonly locked?: boolean;
  readonly reveal?: boolean; // fan the wedge open
  readonly cls?: string;
  readonly team?: string;
}

const zones = (h: H, target: number, reveal: boolean): Html =>
  h.g(
    [h.Class(`md-zones ${reveal ? "fan" : ""}`)],
    [
      ...ZONES.map(([w, , cls]) => h.path([h.Class(`md-zone ${cls}`), h.D(wedge(target - w, target + w, R - 10))])),
      ...ZONES.flatMap(([w, pts], k) => {
        const inner = ZONES[k + 1]?.[0] ?? 0;
        const mids = inner ? [target - (w + inner) / 2, target + (w + inner) / 2] : [target];
        return mids.filter((m) => m >= 1 && m <= 99).map((m) => {
          const [x, y] = pt(m, R - 26);
          return h.text([h.Class("md-pts"), h.X(f(x)), h.Y(f(y)), h.TextAnchor("middle"), h.DominantBaseline("central")], [String(pts)]);
        });
      }),
    ],
  );

const dialSvg = (h: H, o: DialOpts): Html =>
  h.svg(
    [h.Class("md-svg"), h.ViewBox("0 0 240 128"), h.AriaHidden(true)],
    [
      // rainbow rim, then the cream face
      ...["#e2572b", "#f29a24", "#f6c63c", "#2f8f83"].map((c, k) => h.path([h.D(arc(R + 9 - k * 4.5)), h.Fill("none"), h.Stroke(c), h.StrokeWidth("5")])),
      h.path([h.Class("md-face"), h.D(`${arc(R)}Z`)]),
      ...Array.from({ length: 11 }, (_, k) => {
        const [x1, y1] = pt(k * 10, R - 2), [x2, y2] = pt(k * 10, R - (k % 5 === 0 ? 12 : 7));
        return h.line([h.Class("md-tick"), h.X1(f(x1)), h.Y1(f(y1)), h.X2(f(x2)), h.Y2(f(y2))]);
      }),
      o.target != null ? zones(h, o.target, !!o.reveal) : null,
      o.needle === null ? null : h.g(
        [h.Class(`md-needle ${o.locked ? "locked" : ""}`), h.Style({ transform: `rotate(${(clamp(o.needle) * 1.8 - 90).toFixed(1)}deg)`, ...(o.team ? { "--team": o.team } : {}) })],
        [
          h.line([h.Class("md-shaft"), h.X1(String(CX)), h.Y1(String(CY)), h.X2(String(CX)), h.Y2(String(CY - R + 16))]),
          h.circle([h.Class("md-knob"), h.Cx(String(CX)), h.Cy(String(CY - R + 16)), h.R("8")]),
        ],
      ),
      h.circle([h.Class("md-hub"), h.Cx(String(CX)), h.Cy(String(CY)), h.R("11")]),
    ],
  );

const ends = (h: H, c: Card): Html =>
  h.div([h.Class("md-ends")], [
    h.div([h.Class("md-end left")], [h.span([h.Class("em")], [c.leftEmoji]), h.b([], [c.left])]),
    h.div([h.Class("md-end right")], [h.span([h.Class("em")], [c.rightEmoji]), h.b([], [c.right])]),
  ]);

const dialBox = (h: H, c: Card, o: DialOpts, overlay?: Html): Html =>
  h.div([h.Class(`md-dial ${o.cls ?? ""}`)], [h.div([h.Class("md-gauge")], [dialSvg(h, o), overlay ?? null]), ends(h, c)]);

const cardLabel = (c: Card) => `${c.left} to ${c.right}`;

// ---------- words ----------

export const RING: Record<Ring, { big: string; say: string }> = {
  bullseye: { big: "Right on it!", say: "Right on it! Four points!" },
  close: { big: "So close!", say: "So close! Three points!" },
  near: { big: "Pretty near!", say: "Pretty near! Two points." },
  miss: { big: "Missed it!", say: "Oh no, missed it!" },
};
export const cardLine = (c: Pick<Card, "left" | "right">) => `${c.left}... or ${c.right}?`;
export const BET_LINE = "Other teams: is the secret spot to the left, or to the right?";

const hasClock = (g: V) => g.turnMs > 0 && (g.deadline !== null || g.pausedLeft !== null);
const isOut = (g: V) => g.phase === "reveal" || g.phase === "gameOver";

/** The needle as this screen should draw it: its own drag while it was the last to move. */
const needleFor = (m: Model, me: P.PlayerView | null, g: V): number => {
  const local = m.inputs[dialKey(g)];
  return me && g.dialBy === me.id && local !== undefined ? Number(local) : g.dial;
};
const dialKey = (g: V) => `md:dial:${g.turnNo}`;

const clueChip = (h: H, g: V, cls = ""): Html =>
  g.clue ? h.div([h.Key(`c${g.turnNo}`), h.Class(`md-clue ${cls}`)], [h.small([], ["The clue"]), `“${g.clue}”`]) : null;

const teamBanner = (h: H, room: P.RoomView, team: number, text: string): Html => {
  const t = teamOf(room, team);
  return h.div([h.Class("md-banner"), h.Style({ "--team": t.color })], [h.span([h.Class("em")], [t.emoji]), h.b([], [t.name]), text]);
};

const outcomeLines = (room: P.RoomView, g: V): [string, string] => {
  const o = g.outcome;
  if (!o) return ["", ""];
  const t = teamOf(room, g.team);
  const main = o.points ? `+${o.points} for ${t.name}` : `No points for ${t.name}`;
  const bets = o.bets.filter((b) => b.won).map((b) => teamOf(room, b.team).name);
  return [RING[o.ring].big, bets.length ? `${main}. ${bets.join(" and ")} bet right: +1!` : `${main}.`];
};

const betChips = (h: H, room: P.RoomView, g: V): Html =>
  g.outcome && g.outcome.bets.length
    ? h.div(
        [h.Class("md-bets")],
        g.outcome.bets.map((b) => {
          const t = teamOf(room, b.team);
          const call = b.side === "left" ? `⬅️ ${g.card.left}` : b.side === "right" ? `${g.card.right} ➡️` : b.left + b.right ? "Split vote" : "No bet";
          return h.span([h.Class(`md-bet ${b.won ? "won" : ""}`), h.Style({ "--team": t.color })], [`${t.emoji} ${call}`, b.won ? " ✓ +1" : " ✗"]);
        }),
      )
    : null;

// ---------- lobby piece ----------

const piece = (h: H, size: string): Html =>
  h.div(
    [h.Class("md-piece"), h.Style({ "--md": size }), h.AriaHidden(true)],
    [
      h.svg([h.ViewBox("0 0 240 140")], [
        ...["#e2572b", "#f29a24", "#f6c63c", "#2f8f83"].map((c, k) => h.path([h.D(arc(R + 4 - k * 9)), h.Fill("none"), h.Stroke(c), h.StrokeWidth("10")])),
        h.path([h.D(`${arc(R - 18)}Z`), h.Fill("#fff6df"), h.Stroke("#3b2314"), h.StrokeWidth("6")]),
        h.path([h.D(wedge(58, 78, R - 22)), h.Fill("#e2572b")]),
        h.line([h.X1("120"), h.Y1("120"), h.X2("176"), h.Y2("50"), h.Stroke("#3b2314"), h.StrokeWidth("9"), h.StrokeLinecap("round")]),
        h.circle([h.Cx("120"), h.Cy("120"), h.R("14"), h.Fill("#3b2314")]),
      ]),
    ],
  );

// ---------- TV ----------

/** The TV's middle: the dial big in the center, who and what on the left, the call to action on the right. */
const tvRow = (h: H, left: Html[], dial: Html, right: Html[]): Html =>
  h.div([h.Class("md-tv")], [h.div([h.Class("md-col l")], left), dial, h.div([h.Class("md-col r")], right)]);

const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const r = s.room;
  const giver = playerOf(r, g.giver);
  const t = teamOf(r, g.team);
  const board = { totals: g.totals, teamTurn: g.team };
  const left = [giverTag(h, r, { ...board, giver: g.giver }, "md-giver"), clueChip(h, g, "tv")];
  const clock = hasClock(g) ? pie(h, g, m.now, "md-pie") : null;
  switch (g.phase) {
    case "clue":
      return [
        stage(h, r, board, [
          tvRow(h, left, dialBox(h, g.card, { needle: 50, cls: "tv", team: t.color }), [
            h.h2([h.Class("md-say")], [giver && !giver.connected ? "Their phone is asleep" : "is thinking of a clue…"]),
            h.p([h.Class("md-small")], [`Listen! Where on the dial does it go?`]),
          ]),
        ], true),
        [btn(h, "plain", G({ a: "mdSwap" }), "New card", "shuffle"), btn(h, "plain", G({ a: "mdSkip" }), "Skip player", "skip")],
        `Only ${giver?.name ?? "the clue-giver"} can see the secret spot.`,
      ];
    case "dial":
      return [
        stage(h, r, board, [
          tvRow(h, left, dialBox(h, g.card, { needle: g.dial, cls: "tv live", team: t.color }), [
            clock,
            teamBanner(h, r, g.team, g.dialers.every((p) => playerOf(r, p)?.team === g.team) ? "turn the dial!" : "Everyone, turn the dial!"),
          ]),
        ], true),
        [
          hasClock(g) ? btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause") : null,
          btn(h, "go", G({ a: "mdLock" }), "Lock it in", "check"),
        ],
        "Drag the needle on your phones.",
      ];
    case "bet":
      return [
        stage(h, r, board, [
          tvRow(h, left, dialBox(h, g.card, { needle: g.dial, locked: true, cls: "tv", team: t.color }), [
            clock,
            h.div([h.Class("md-betask")], [
              h.b([], [g.bettingTeams.map((b) => teamOf(r, b).name).join(" and ")]),
              h.span([], ["Is the secret spot ⬅️ left or right ➡️ of the needle?"]),
              h.small([], [`${g.betsIn} of ${plural(g.betsNeeded, "bet")} in`]),
            ]),
          ]),
        ], true),
        [btn(h, "go", G({ a: "mdReveal" }), "Reveal!", "eye")],
        "Bet on your phones.",
      ];
    case "reveal": {
      const [big, small] = outcomeLines(r, g);
      return [
        stage(h, r, board, [
          tvRow(h, left, dialBox(h, g.card, { needle: g.dial, target: g.target, locked: true, reveal: true, cls: "tv", team: t.color }), [
            h.h1([h.Key(`r${g.turnNo}`), h.Class(`md-ring ${g.outcome?.ring ?? ""}`)], [big]),
            h.p([h.Class("md-small")], [small]),
            betChips(h, r, g),
          ]),
        ], false),
        [btn(h, "go", G({ a: "next" }), g.finalTurn ? "See who won" : "Next turn", "play")],
        "",
      ];
    }
    case "gameOver":
      return [
        h.div([h.Class("over")], [confetti(h, r), stage(h, r, board, [winnerCard(h, r, g.totals)], false)]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again", "undo")],
        "",
      ];
  }
};

const DECK_LABEL: Record<string, string> = { kids: "🧸 Kids", family: "🏠 Family", silly: "🤪 Silly", mix: "🎲 Mix" };

const lobbyOpts = (h: H, o: P.Opts, opt: (key: string) => (v: P.Opts[string]) => Message): Html[] => [
  seg(h, "Cards", ["kids", "family", "silly", "mix"], o.deck, opt("deck"), (v) => DECK_LABEL[String(v)] ?? String(v)),
  seg(h, "Turns each team", [1, 2, 3, 4], o.turns, opt("turns")),
  seg(h, "Dial clock", [0, 60, 90, 120], o.seconds, opt("seconds"), (v) => (v ? `${v}s` : "Off")),
  seg(h, "Other teams bet", [true, false], o.bets, opt("bets"), yesNo),
  seg(h, "Read cards aloud", [true, false], o.readAloud, opt("readAloud"), yesNo),
];

// ---------- PHONE ----------

const SAID_KEY = "md:clue";

const clueForm = (m: Model, h: H): Html => {
  const text = m.inputs[SAID_KEY] ?? "";
  return h.details([h.Class("md-type")], [
    h.summary([], ["✏️ Or type the clue for the TV"]),
    h.form([h.Class("slip-form"), h.OnSubmit(Message.SubmittedText({ key: SAID_KEY, act: gameAct({ a: "mdSaid", text: text.trim() }) }))], [
      h.input([
        h.Id("md-clue"), h.Class("field"), h.Value(text), h.OnInput((value) => Message.ChangedText({ key: SAID_KEY, value, max: 40 })),
        h.Placeholder("a cup of cocoa"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Your clue"),
      ]),
      h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(text.trim() === "")], [icon(h, "check"), "Show it on the TV"]),
    ]),
  ]);
};

/** The draggable dial: an invisible slider laid over the gauge, plus arrow nudges for small hands. */
const dialControl = (m: Model, h: H, me: P.PlayerView, g: V): Html[] => {
  const pos = needleFor(m, me, g);
  const key = dialKey(g);
  const move = (p: number) => Message.MovedLive({ key, value: String(Math.round(clamp(p))), act: gameAct({ a: "mdTurn", pos: Math.round(clamp(p)) }) });
  const overlay = h.input([
    h.Type("range"), h.Class("md-range"), h.Min("0"), h.Max("1000"), h.Step("1"), h.Value(sliderOfPos(pos).toFixed(0)),
    h.AriaLabel(`Dial, from ${g.card.left} to ${g.card.right}`), h.AriaValuetext(`${Math.round(pos)} out of 100`),
    h.OnInput((v) => move(posOfSlider(Number(v)))),
  ]);
  return [
    dialBox(h, g.card, { needle: pos, cls: "phone drag", team: teamOf(m.server!.room, g.team).color }, overlay),
    h.div([h.Class("md-nudge")], [
      h.button([h.Type("button"), h.Class("btn plain"), h.AriaLabel(`Toward ${g.card.left}`), h.OnClick(move(pos - 3))], [`⬅️ ${g.card.leftEmoji}`]),
      h.button([h.Type("button"), h.Class("btn plain"), h.AriaLabel(`Toward ${g.card.right}`), h.OnClick(move(pos + 3))], [`${g.card.rightEmoji} ➡️`]),
    ]),
  ];
};

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  const r = s.room;
  const t = teamOf(r, g.team);
  const giverName = nameOf(r, g.giver);
  const mine = me.team === g.team;
  switch (g.phase) {
    case "clue":
      if (g.isGiver)
        return [
          [
            say(h, "You're the clue-giver!", "Shh! Say a clue out loud that belongs right on the orange spot.", "h1"),
            dialBox(h, g.card, { needle: null, target: g.target, cls: "phone mine", team: t.color }),
            clueForm(m, h),
          ],
          [
            btn(h, "go xl block", G({ a: "mdSaid", text: "" }), "I said it!", "talk"),
            btn(h, "ghost-ink sm", G({ a: "mdSwap" }), "New card", "shuffle"),
          ],
        ];
      return [
        [
          dialBox(h, g.card, { needle: 50, cls: "phone", team: t.color }),
          say(h, `${giverName} is thinking of a clue`, mine ? "Listen close. Your team turns the dial!" : `Listen to the clue. Then guess where ${t.name} put the needle.`),
        ],
        [],
      ];
    case "dial": {
      if (g.isGiver)
        return [
          [
            dialBox(h, g.card, { needle: g.dial, target: g.target, cls: "phone mine", team: t.color }),
            say(h, "No more hints!", "Watch your team turn the dial."),
            hasClock(g) ? pie(h, g, m.now, "md-pie sm") : null,
          ],
          [],
        ];
      if (g.canDial)
        return [
          [
            h.div([h.Class("md-ptop")], [clueChip(h, g), hasClock(g) ? pie(h, g, m.now, "md-pie sm") : null]),
            h.p([h.Class("md-hint")], ["Drag the needle to where the clue goes"]),
            ...dialControl(m, h, me, g),
          ],
          [h.button([h.Class("btn go xl block"), h.Type("button"), h.OnClick(confirm("mdLock", gameAct({ a: "mdLock" })))], [icon(h, "check"), m.armed === "mdLock" ? "Tap again to lock" : "Lock it in!"])],
        ];
      return [
        [
          clueChip(h, g),
          dialBox(h, g.card, { needle: g.dial, cls: "phone", team: t.color }),
          say(h, `${t.name} are turning the dial`, g.opts.bets ? "Get ready to bet: left or right?" : "Watch the needle!"),
        ],
        [],
      ];
    }
    case "bet": {
      if (g.canBet)
        return [
          [
            clueChip(h, g),
            dialBox(h, g.card, { needle: g.dial, locked: true, cls: "phone", team: t.color }),
            say(h, "Where's the secret spot?", `Left or right of the ${t.name}' needle?`),
          ],
          [
            h.div([h.Class("md-betpad")], (["left", "right"] as const).map((side) =>
              h.button(
                [h.Type("button"), h.Class(`btn md-side ${side} ${g.myBet === side ? "on" : ""}`), h.AriaPressed(g.myBet === side ? "true" : "false"), h.OnClick(G({ a: "mdBet", side }))],
                side === "left" ? [h.span([], ["⬅️"]), h.b([], ["Left"]), h.small([], [g.card.left])] : [h.span([], ["➡️"]), h.b([], ["Right"]), h.small([], [g.card.right])],
              ),
            )),
          ],
        ];
      return [
        [
          clueChip(h, g),
          dialBox(h, g.card, { needle: g.dial, locked: true, cls: "phone", team: t.color }),
          say(h, "Locked in!", `The other teams are betting. ${g.betsIn} of ${g.betsNeeded} in.`),
        ],
        [],
      ];
    }
    case "reveal": {
      const [big, small] = outcomeLines(r, g);
      return [
        [
          dialBox(h, g.card, { needle: g.dial, target: g.target, locked: true, reveal: true, cls: "phone", team: t.color }),
          say(h, big, small, "h1"),
        ],
        g.isGiver ? [btn(h, "go xl block", G({ a: "next" }), g.finalTurn ? "See who won" : "Next turn", "play")] : [],
      ];
    }
    case "gameOver":
      return [phoneOver(h, r, me, g.totals), []];
  }
};

const helper = (m: Model, h: H, _s: P.State, g: V): Html[] => {
  switch (g.phase) {
    case "clue":
      return [btn(h, "plain sm", G({ a: "mdSwap" }), "New card", "shuffle"), btn(h, "plain sm", G({ a: "mdSkip" }), "Skip player", "skip")];
    case "dial":
      return [
        hasClock(g) ? btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause") : null,
        g.canDial ? null : btn(h, "go sm", G({ a: "mdLock" }), "Lock it in", "check"),
      ];
    case "bet":
      return [btn(h, "go sm", G({ a: "mdReveal" }), "Reveal!", "eye")];
    case "reveal":
      return g.isGiver ? [] : [btn(h, "go sm", G({ a: "next" }), g.finalTurn ? "See who won" : "Next turn", "play")];
    case "gameOver":
      return [
        btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
  }
};

// ---------- sounds and buzzes ----------

const beep = (freq: number, dur: number, wave: OscillatorType = "sine", vol = 0.2): Cue => ({ kind: "beep", freq, dur, wave, vol });

const cues = (prev: V | null, g: V, { onTv, me }: { onTv: boolean; me: P.PlayerView | null }): Cue[] => {
  const out: Cue[] = [];
  const turnStart = !prev || prev.turnNo !== g.turnNo;
  if (onTv) {
    if (g.phase === "clue" && (turnStart || prev?.card.left !== g.card.left) && g.opts.readAloud) out.push({ kind: "say", text: cardLine(g.card) });
    if (prev && prev.phase === "dial" && g.phase === "dial" && prev.dial !== g.dial && Math.floor(prev.dial / 10) !== Math.floor(g.dial / 10))
      out.push(beep(300 + g.dial * 6, 0.03, "square", 0.06)); // a soft click as the needle crosses each tick
    if (prev && prev.phase === "dial" && g.phase === "bet") {
      out.push(beep(392, 0.08, "square", 0.15), beep(523, 0.12, "square", 0.15));
      if (g.opts.readAloud) out.push({ kind: "say", text: BET_LINE });
    }
    if (prev && prev.phase !== "reveal" && g.phase === "reveal" && g.outcome && g.opts.readAloud) out.push({ kind: "say", text: RING[g.outcome.ring].say });
  }
  if (me && prev) {
    const crossed = prev.dial !== g.dial && Math.floor(prev.dial / 10) !== Math.floor(g.dial / 10);
    if (g.phase === "clue" && g.isGiver && (turnStart || !prev.isGiver)) out.push({ kind: "phone", cue: "turn" });
    if (g.phase === "dial" && prev.phase === "clue" && g.canDial) out.push({ kind: "phone", cue: "nudge" });
    if (g.phase === "dial" && prev.phase === "dial" && g.canDial && crossed) out.push({ kind: "phone", cue: "tick" }); // the dial clicks under your finger
    if (g.phase === "bet" && prev.phase !== "bet" && g.canBet) out.push({ kind: "phone", cue: "nudge" });
    if (g.phase === "reveal" && prev.phase !== "reveal" && g.outcome) {
      const bet = g.outcome.bets.find((b) => b.team === me.team);
      const won = me.team === g.team ? g.outcome.points >= 3 : bet?.won;
      const lost = me.team === g.team ? g.outcome.points === 0 : bet && bet.side !== null && !bet.won;
      if (won) out.push({ kind: "phone", cue: "yay" });
      else if (lost) out.push({ kind: "phone", cue: "oops" });
    }
  }
  return out;
};

export const MindDialUi: GameUi<V> = { tracks: { think: "moodring" }, piece, lobbyOpts, tv, phone, helper, cues };
