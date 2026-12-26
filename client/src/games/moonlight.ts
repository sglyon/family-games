// Moonlight Village screens: the TV is the narrator, each phone holds one secret card.
// Every phone shows the same night screen whatever the card, so nobody can tell from across
// the room who is a fox.
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { MoonlightAct, MoonlightView, MoonSeat } from "../../../src/games/moonlight/protocol";
import { Message, confirm, roomAct } from "../main";
import { avatarOf, btn, icon, nameOf, playerOf, plural, type IconName } from "../ui";

type H = HtmlBuilder<Message>;
type Role = NonNullable<MoonSeat["role"]>;
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const M = (x: DistOmit<MoonlightAct, "t" | "scope">) =>
  Message.ClickedGameAct({ act: { t: "act", scope: "game", ...x } as MoonlightAct });

export const CARDS: Record<Role, { emoji: string; name: string; side: "foxes" | "village"; job: string }> = {
  fox: { emoji: "🦊", name: "Fox", side: "foxes", job: "At night, you and the other foxes pick someone to catch. In the day, act like a villager!" },
  owl: { emoji: "🦉", name: "Owl", side: "village", job: "Each night, peek at one person to see if they're a fox." },
  dog: { emoji: "🐶", name: "Guard Dog", side: "village", job: "Each night, guard one house. If the foxes come there, you scare them away. You can't guard the same house two nights in a row." },
  villager: { emoji: "🏡", name: "Villager", side: "village", job: "Find the foxes and vote them out!" },
};

const who = playerOf;
const seatOf = (g: MoonlightView, id: string | null) => g.seats.find((s) => s.id === id);
const inGame = (g: MoonlightView) => g.seats.filter((s) => s.out === null);

/** The board-game spinner, counting down the night, the talk, or the vote. */
const clock = (h: H, g: MoonlightView, now: number, cls = ""): Html => {
  if (!g.deadline) return null;
  const left = Math.max(0, g.deadline - now);
  const secs = Math.ceil(left / 1000);
  const label = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : String(secs);
  return h.div(
    [
      h.Class(`spinner ${cls} ${secs <= 5 ? "low" : ""}`),
      h.Style({ "--frac": Math.min(1, left / Math.max(1, g.phaseMs)).toFixed(4) }),
      h.Role("timer"),
      h.AriaLabel(`${secs} seconds left`),
    ],
    [h.span([h.Class("wedge")], []), h.span([h.Class("ticks")], []), h.span([h.Class("arrow")], []), h.span([h.Class("hub")], [label])],
  );
};

/** A role card, face up. */
const card = (h: H, role: Role, cls = ""): Html => {
  const c = CARDS[role];
  return h.div(
    [h.Class(`moon-card ${c.side} ${cls}`)],
    [h.div([h.Class("pic")], [c.emoji]), h.div([h.Class("nm")], [c.name]), h.p([], [c.job])],
  );
};

/** The secret card, face down until tapped. */
const peekCard = (h: H, role: Role, label = "Tap to see your card"): Html =>
  h.details(
    [h.Class("moon-peek")],
    [h.summary([], [h.span([h.Class("back")], ["🌙"]), h.span([], [label])]), card(h, role, "small")],
  );

/** A player's little house on the village board. */
const house = (h: H, room: P.RoomView, s: MoonSeat, mark: Html = null): Html =>
  h.div(
    [h.Class(`house ${s.out ? "out" : ""} ${who(room, s.id)?.connected === false ? "asleep" : ""}`)],
    [
      h.span([h.Class("av")], [avatarOf(room, s.id), mark]),
      h.span([h.Class("nm")], [nameOf(room, s.id)]),
      s.role && s.out ? h.span([h.Class("was")], [CARDS[s.role].emoji, " ", CARDS[s.role].name]) : null,
      s.out && !s.role ? h.span([h.Class("was")], ["out"]) : null,
    ],
  );

const board = (h: H, room: P.RoomView, g: MoonlightView, mark: (s: MoonSeat) => Html = () => null): Html =>
  h.div([h.Class("village"), h.Style({ "--n": String(g.seats.length) })], g.seats.map((s) => house(h, room, s, mark(s))));

const check = (h: H): Html => h.span([h.Class("done")], [icon(h, "check")]);

const deckLine = (g: MoonlightView) =>
  [
    plural(g.deck.foxes, "fox").replace("foxs", "foxes"),
    g.deck.owl ? "an owl" : "",
    g.deck.dog ? "a guard dog" : "",
    "villagers",
  ].filter(Boolean).join(", ");

// ---------- narration: one line per moment, shown on the TV and read aloud ----------

export const story = (room: P.RoomView, g: MoonlightView): { head: string; line: string } => {
  const n = (id: string | null) => nameOf(room, id);
  const wasA = (id: string | null) => {
    const r = seatOf(g, id)?.role;
    return r ? ` ${n(id)} was ${r === "owl" ? "the owl" : r === "dog" ? "the guard dog" : `a ${CARDS[r].name.toLowerCase()}`}.` : "";
  };
  switch (g.phase) {
    case "deal":
      return { head: "Moonlight Village", line: "Look at your secret card. Don't show anyone!" };
    case "night":
      return { head: `Night ${g.round}`, line: "Night falls on the village. Everyone, look at your own phone and keep it secret." };
    case "morning": {
      const m = g.morning;
      if (m?.caught) return { head: "Good morning!", line: `The foxes caught ${n(m.caught)} in the night. ${n(m.caught)} is out.${wasA(m.caught)}` };
      if (m?.saved) return { head: "Good morning!", line: "The foxes came in the night, but the guard dog scared them away. Everyone is safe!" };
      return { head: "Good morning!", line: "Nobody was caught last night." };
    }
    case "day":
      return { head: "Talk it over", line: "Who do you think is a fox? Talk it over." };
    case "vote":
      return { head: "Time to vote!", line: "Vote on your phone. Who should be out?" };
    case "verdict": {
      const c = g.verdict?.chosen ?? null;
      return c
        ? { head: `${n(c)} is out`, line: `The village voted ${n(c)} out.${wasA(c)}` }
        : { head: "Nobody is out", line: "It's a tie, so nobody is out." };
    }
    case "over":
      return g.won === "village"
        ? { head: "The village wins!", line: "The village wins! All the foxes are found." }
        : { head: "The foxes win!", line: "The foxes win! They were too sneaky." };
  }
};

/** What to say aloud when the TV moves to a new moment (null: nothing new). */
export const narration = (room: P.RoomView, prev: MoonlightView | null, next: MoonlightView): string | null => {
  if (!next.opts.narrator) return null;
  if (prev && prev.phase === next.phase && prev.round === next.round) return null;
  const s = story(room, next);
  const won = next.won && next.phase !== "over" ? " And that's the end of the game!" : "";
  return s.line + won;
};

// ---------- TV ----------

const nextLabel = (g: MoonlightView): [string, IconName] => {
  switch (g.phase) {
    case "deal": return ["Night falls", "moon"];
    case "night": return ["Hurry up", "skip"];
    case "morning": return g.won ? ["See who won", "star"] : ["Start the day", "play"];
    case "day": return ["Vote now", "check"];
    case "vote": return ["Count the votes", "check"];
    case "verdict": return g.won ? ["See who won", "star"] : ["Night falls", "moon"];
    case "over": return ["Play again", "undo"];
  }
};

const nextBtn = (h: H, g: MoonlightView, cls: string): Html => {
  const [label, ic] = nextLabel(g);
  return btn(h, cls, g.phase === "over" ? M({ a: "moonAgain" }) : M({ a: "moonNext" }), label, ic);
};

const sky = (h: H, kids: Html[]): Html =>
  h.div([h.Class("panel sky in")], [h.span([h.Class("moon-disc"), h.AriaHidden(true)], []), h.div([h.Class("stars"), h.AriaHidden(true)], []), ...kids]);

export const tvMoonlight = (now: number, h: H, s: P.State, g: MoonlightView): [Html, Html[], string] => {
  const r = s.room;
  const t = story(r, g);
  const head = h.h1([h.Class("headline")], [t.head]);
  const line = h.p([h.Class("subline")], [t.line]);
  const go = [nextBtn(h, g, g.phase === "night" || g.phase === "day" || g.phase === "vote" ? "plain" : "go")];
  switch (g.phase) {
    case "deal":
      return [
        h.div([h.Class("moon-stage")], [
          head, line,
          h.p([h.Class("subline deck")], [`In this village: ${deckLine(g)}.`]),
          board(h, r, g, (x) => (g.ready.includes(x.id) ? check(h) : null)),
          h.p([h.Class("subline")], [`${g.ready.length} of ${g.seats.length} have seen their card`]),
        ]),
        go,
        "Start the night when everyone has seen their card.",
      ];
    case "night":
      return [
        sky(h, [
          h.h1([h.Class("headline")], [t.head]),
          h.p([h.Class("subline")], ["Everyone: look at your own phone and keep it secret!"]),
          h.div([h.Class("night-row")], [clock(h, g, now, "big"), h.p([h.Class("subline")], [`${g.nightDone} of ${inGame(g).length} done`])]),
        ]),
        go,
        "",
      ];
    case "morning": {
      const c = g.morning?.caught ?? null;
      return [
        h.div([h.Class("moon-stage dawn")], [
          head,
          c ? h.div([h.Class("out-tag in")], [h.span([h.Class("av")], [avatarOf(r, c)]), h.b([], [nameOf(r, c)])]) : h.div([h.Class("big-emoji in")], [g.morning?.saved ? "🐶" : "🌅"]),
          line,
          board(h, r, g),
        ]),
        go,
        "",
      ];
    }
    case "day":
      return [
        h.div([h.Class("moon-stage")], [
          h.div([h.Class("day-row")], [h.div([], [head, line]), clock(h, g, now, "big")]),
          board(h, r, g),
        ]),
        go,
        "When you're ready, vote on your phones.",
      ];
    case "vote":
      return [
        h.div([h.Class("moon-stage")], [
          h.div([h.Class("day-row")], [h.div([], [head, line, h.p([h.Class("subline")], [`${g.voted.length} of ${inGame(g).length} voted`])]), clock(h, g, now, "big")]),
          board(h, r, g, (x) => (g.voted.includes(x.id) ? check(h) : null)),
        ]),
        go,
        "",
      ];
    case "verdict":
      return [h.div([h.Class("moon-stage")], [head, line, tallyView(h, r, g)]), go, ""];
    case "over":
      return [
        h.div([h.Class("moon-stage")], [
          h.div([h.Class(`panel winner in ${g.won}`)], [h.div([h.Class("big")], [g.won === "village" ? "🏡" : "🦊"]), h.h1([], [t.head])]),
          h.div([h.Class("reveal")], g.seats.map((x) => h.div([h.Class(`reveal-card ${x.role ? CARDS[x.role].side : ""}`)], [
            h.span([h.Class("av")], [avatarOf(r, x.id)]),
            h.b([], [nameOf(r, x.id)]),
            x.role ? h.span([], [CARDS[x.role].emoji, " ", CARDS[x.role].name]) : null,
          ]))),
        ]),
        go,
        "",
      ];
  }
};

const tallyView = (h: H, r: P.RoomView, g: MoonlightView): Html => {
  const v = g.verdict;
  if (!v || v.counts.length === 0) return h.p([h.Class("subline")], ["Nobody voted."]);
  const voters = (target: string) => Object.entries(v.ballots).filter(([, t]) => t === target).map(([id]) => id);
  return h.div(
    [h.Class("tally")],
    v.counts.map((c) =>
      h.div([h.Class(`bar ${c.target === v.chosen ? "chosen" : ""}`)], [
        h.span([h.Class("whom")], c.target === "skip" ? ["⏭️ Skip"] : [avatarOf(r, c.target), " ", nameOf(r, c.target)]),
        h.span([h.Class("votes")], voters(c.target).map((id) => h.span([h.Class("v"), h.AriaLabel(nameOf(r, id))], [avatarOf(r, id)]))),
        h.b([], [String(c.votes)]),
      ]),
    ),
  );
};

// ---------- PHONE ----------

const say = (h: H, big: string, small?: string, size: "h1" | "h2" = "h2"): Html =>
  h.div([h.Class("say")], [h[size]([], [big]), small ? h.p([], [small]) : null]);

/** Big tap targets, one per player you may pick. */
const picker = (h: H, r: P.RoomView, ids: ReadonlyArray<string>, chosen: string | null, toMsg: (id: string) => Message, badge: (id: string) => Html = () => null): Html =>
  h.div(
    [h.Class("picks"), h.Role("radiogroup")],
    ids.map((id) =>
      h.button(
        [h.Type("button"), h.Class(`pick ${chosen === id ? "on" : ""}`), h.Role("radio"), h.AriaChecked(chosen === id), h.OnClick(toMsg(id))],
        [h.span([h.Class("av")], [avatarOf(r, id)]), h.span([h.Class("nm")], [nameOf(r, id)]), badge(id)],
      ),
    ),
  );

const nightAsk: Record<Role, string> = {
  fox: "Pick someone to catch",
  owl: "Pick someone to peek at",
  dog: "Pick a house to guard",
  villager: "Who do you think is sneaky?",
};

const phoneNight = (h: H, r: P.RoomView, g: MoonlightView, me: NonNullable<MoonlightView["me"]>, pid: string | null, now: number): [Html[], Html[]] => {
  const peek = me.role === "owl" ? me.peeks.find((p) => p.round === g.round) : undefined;
  const top = h.div([h.Class("night-bar")], [clock(h, g, now), say(h, `Night ${g.round}`, "Keep your screen secret!")]);
  if (peek)
    return [
      [top, h.div([h.Class("panel night-card")], [
        h.div([h.Class("big-pic")], [avatarOf(r, peek.target)]),
        say(h, peek.fox ? `${nameOf(r, peek.target)} is a fox!` : `${nameOf(r, peek.target)} is not a fox`, "Remember it. Don't tell anyone how you know!"),
      ])],
      [],
    ];
  const mates = me.foxMates.length ? h.p([h.Class("count-note")], [`Other foxes: ${me.foxMates.map((id) => nameOf(r, id)).join(", ")}`]) : null;
  const last = me.lastGuarded && seatOf(g, me.lastGuarded)?.out === null ? me.lastGuarded : null;
  const rest = last ? h.p([h.Class("count-note")], [`You guarded ${last === pid ? "yourself" : nameOf(r, last)} last night. Pick someone new!`]) : null;
  const foxBadge = (id: string) => {
    const by = Object.entries(me.foxPicks).filter(([, t]) => t === id).map(([fox]) => fox);
    return by.length ? h.span([h.Class("badge")], by.map((fox) => avatarOf(r, fox))) : null;
  };
  return [
    [top, h.div([h.Class("panel night-card")], [say(h, nightAsk[me.role]), mates, rest, picker(h, r, me.targets, me.myPick, (id) => M({ a: "moonPick", target: id }), foxBadge)])],
    [peekCard(h, me.role)],
  ];
};

export const phoneMoonlight = (now: number, h: H, s: P.State, g: MoonlightView): [Html[], Html[]] => {
  const [main, foot] = phoneScreen(now, h, s, g);
  return [[h.i([h.Class("moon-mark"), h.AriaHidden(true)], []), ...main], foot];
};

const phoneScreen = (now: number, h: H, s: P.State, g: MoonlightView): [Html[], Html[]] => {
  const r = s.room;
  const me = g.me;
  const t = story(r, g);
  if (!me) return [[h.div([h.Class("big-pic in")], ["🌙"]), say(h, "You're watching", "You'll get a card in the next game. Look at the big screen!")], []];
  const outNote = (x: string) => [h.div([h.Class("big-pic")], ["💤"]), say(h, "You're out", x)];
  switch (g.phase) {
    case "deal":
      return me.ready
        ? [[say(h, "Shh!", "Waiting for everyone to see their card…", "h1"), peekCard(h, me.role, "Tap to see it again")], []]
        : [[say(h, "Your secret card", "Don't let anyone see!"), peekCard(h, me.role)], [btn(h, "go xl block", M({ a: "moonReady" }), "I've seen it", "check")]];
    case "night":
      if (!me.in) return [outNote("Close your eyes and shh… just listen."), []];
      return phoneNight(h, r, g, me, s.me?.id ?? null, now);
    case "morning":
    case "verdict":
      return [[say(h, t.head, t.line, "h1"), me.in ? null : say(h, "You're out", "You can still watch!")], me.in ? [peekCard(h, me.role)] : []];
    case "day":
      if (!me.in) return [outNote("No talking now. Just watch!"), []];
      return [[clock(h, g, now, "watch-pie"), say(h, "Talk it over!", "Who do you think is a fox?", "h1")], [peekCard(h, me.role)]];
    case "vote": {
      if (!me.in) return [outNote("The others are voting."), []];
      const chosen = me.myBallot;
      return [
        [
          h.div([h.Class("night-bar")], [clock(h, g, now), say(h, "Vote!", chosen ? `You picked ${chosen === "skip" ? "skip" : nameOf(r, chosen)}. You can change it.` : "Who should be out?")]),
          picker(h, r, me.targets, chosen, (id) => M({ a: "moonVote", target: id })),
        ],
        [btn(h, `plain block ${chosen === "skip" ? "picked" : ""}`, M({ a: "moonVote", target: "skip" }), "Skip, I'm not sure", "skip")],
      ];
    }
    case "over": {
      const won = CARDS[me.role].side === g.won;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : "Good game!", t.head, "h1"), card(h, me.role, "small")], []];
    }
  }
};

/** The helper's buttons on their phone. Same buttons whatever their card. */
export const helperMoonlight = (h: H, g: MoonlightView, armed: string | null): Html[] => {
  if (g.phase === "over")
    return [
      nextBtn(h, g, "go sm"),
      h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), armed === "endGame" ? "Tap again" : "Lobby"]),
    ];
  return [nextBtn(h, g, "go sm")];
};

/** Lobby options for the host screen. */
export const moonOptions = (
  h: H,
  o: P.Opts,
  seg: (label: string, values: ReadonlyArray<P.Opts[string]>, current: unknown, key: string, fmt?: (v: P.Opts[string]) => string) => Html,
): Html[] => {
  const yesNo = (v: P.Opts[string]) => (v ? "Yes" : "No");
  const mins = (v: P.Opts[string]) => `${Number(v) / 60} min`;
  return [
    seg("Foxes", [0, 1, 2, 3, 4], o.foxes, "foxes", (v) => (v === 0 ? "Auto" : String(v))),
    seg("Owl", [true, false], o.owl, "owl", yesNo),
    seg("Guard dog", [true, false], o.dog, "dog", yesNo),
    seg("Talk time", [120, 180, 300], o.daySeconds, "daySeconds", mins),
    seg("Show cards when out", [true, false], o.reveal, "reveal", yesNo),
    seg("Narrator voice", [true, false], o.narrator, "narrator", yesNo),
  ];
};
