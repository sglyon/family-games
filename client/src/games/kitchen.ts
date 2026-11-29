// The Royal Kitchen screens. TV: the two dish boards (yummy and yucky), the kitchen-chaos pot, the
// table with the Head Chef and Sous Chef hats, and the votes once they're in. Phone: your secret
// card face down until tapped, the Sous Chef picker, Yes / No, the cards you hold while cooking
// (behind their own cover, so a shared phone can be handed over), powers and your secret notes.
// Everything here renders a view the server already filtered for this screen.
import type { Html } from "foldkit/html";
import type * as P from "../../../src/protocol";
import type { KitchenView, RkCard, RkNote, RkPower, RkRole } from "../../../src/games/kitchen/protocol";
import { G, confirm, gameAct, roomAct, type Message, type Model } from "../main";
import { seatsOf } from "../guests";
import { andList, btn, icon, nameOf, playerOf, say, seg, yesNo } from "../ui";
import type { Cue, GameUi, H, SetOpt } from "./types";

type V = KitchenView;

// ---------- words ----------

export const ROLE: Record<RkRole, { emoji: string; name: string; job: string }> = {
  cook: { emoji: "👩‍🍳", name: "Good Cook", job: "Help serve 5 yummy dishes. Find the sneaky goblins!" },
  goblin: { emoji: "🧌", name: "Sneaky Goblin", job: "Slip yucky dishes in, and pretend you're a good cook." },
  king: { emoji: "👑", name: "Goblin King", job: "Act like a good cook. Get picked as Sous Chef once 3 yucky dishes are served!" },
};

export const CARD: Record<RkCard, { emoji: string; name: string }> = {
  yummy: { emoji: "🍓", name: "Yummy" },
  yucky: { emoji: "🪱", name: "Yucky" },
};

export const POWER: Record<RkPower, { emoji: string; name: string; what: string }> = {
  peek: { emoji: "🔍", name: "Pantry peek", what: "The Head Chef peeks at the next 3 cards." },
  taste: { emoji: "🥄", name: "Taste test", what: "The Head Chef secretly checks if one player is a cook or a goblin." },
  pick: { emoji: "👉", name: "Next chef", what: "The Head Chef picks who is Head Chef next." },
  kick: { emoji: "🚪", name: "Kick out", what: "The Head Chef sends one player out of the kitchen." },
};

/** Lines the TV reads aloud that never change, so `npm run voices:warm` can say them ahead. */
export const RK_LINES = {
  deal: "Welcome to the Royal Kitchen! Look at your secret card, and keep it hidden.",
  vote: "Everybody vote! Should these two cook together?",
  passed: "Yes wins! The chefs go into the kitchen. Shh, no talking!",
  failed: "No wins! The pot bubbles.",
  chaos: "Kitchen chaos! The top card gets served all by itself.",
  yummy: "Mmm! A yummy dish!",
  yucky: "Eww! A yucky dish!",
  peek: "Pantry peek! The Head Chef looks at the next three cards.",
  taste: "Taste test! The Head Chef secretly checks one player.",
  pick: "The Head Chef picks the next Head Chef.",
  kick: "Uh oh! The Head Chef must kick someone out of the kitchen.",
  cooksWin: "Five yummy dishes! The good cooks win!",
  goblinsWin: "Six yucky dishes! The goblins win!",
  crowned: "Oh no! The Goblin King is the Sous Chef. The goblins win!",
  kingKicked: "Hooray! You kicked out the Goblin King! The good cooks win!",
  kingLeft: "The Goblin King ran away! The good cooks win!",
  danger: "Careful! Three yucky dishes. If the Goblin King becomes Sous Chef now, the goblins win!",
} as const;

export const headLine = (name: string) => `${name} is the Head Chef. Pick your Sous Chef!`;
export const notKingLine = (name: string) => `${name} is not the Goblin King.`;
export const kickedLine = (name: string) => `${name} is out of the kitchen.`;

const winLine = (w: NonNullable<V["winner"]>): string =>
  w.how === "yummy" ? RK_LINES.cooksWin
  : w.how === "yucky" ? RK_LINES.goblinsWin
  : w.how === "kingCrowned" ? RK_LINES.crowned
  : w.how === "kingKicked" ? RK_LINES.kingKicked
  : RK_LINES.kingLeft;

/** Why the game ended, under the big "who won" on the TV. */
const WHY: Record<NonNullable<V["winner"]>["how"], string> = {
  yummy: "Five yummy dishes were served!",
  yucky: "Six yucky dishes were served!",
  kingCrowned: "The Goblin King became Sous Chef!",
  kingKicked: "The Goblin King was kicked out of the kitchen!",
  kingLeft: "The Goblin King ran away!",
};

const byId = (s: P.State, id: string | null | undefined) => playerOf(s.room, id);
const nm = (s: P.State, id: string | null | undefined) => nameOf(s.room, id);
const alive = (g: V) => g.seated.filter((p) => !(p in g.out));
/** No votes in a row, counting the one on screen: the server only adds a failed vote to the pot
 *  once the result has been shown, so while it's up the pot is one bubble behind. */
const chaosNow = (g: V): number => (g.phase === "voteResult" && g.lastVote && !g.lastVote.passed ? g.chaos + 1 : g.chaos);
/** What a failed vote means for the pot. */
const failedLine = (g: V): string =>
  chaosNow(g) >= 3 ? "That's three No votes in a row: kitchen chaos!" : chaosNow(g) === 2 ? "One more No and it's kitchen chaos!" : "The pot bubbles. Next Head Chef!";

// ---------- pieces ----------

const av = (h: H, p: P.PlayerView | undefined, cls = ""): Html =>
  h.span([h.Class(`rk-av ${cls} ${p && !p.connected ? "asleep" : ""}`)], [p?.avatar ?? "?"]);

const ingredient = (h: H, c: RkCard, cls = ""): Html =>
  h.span([h.Class(`rk-ing ${c} ${cls}`)], [h.span([h.Class("e")], [CARD[c].emoji]), h.span([h.Class("nm")], [CARD[c].name])]);

/** One board: plates in a row, filled as dishes are served. Yucky plates show their power. */
const track = (h: H, g: V, kind: RkCard): Html => {
  const n = kind === "yummy" ? 5 : 6;
  const filled = kind === "yummy" ? g.yummy : g.yucky;
  return h.div([h.Class(`rk-track ${kind}`)], [
    h.div([h.Class("lbl")], [kind === "yummy" ? "🍓 Yummy dishes" : "🪱 Yucky dishes", h.small([], [`${filled} of ${n}`])]),
    h.div(
      [h.Class("plates")],
      Array.from({ length: n }, (_, i) => {
        const pw = kind === "yucky" ? g.board[i] : null;
        const last = i === n - 1;
        const done = i < filled;
        return h.div([h.Key(String(i)), h.Class(`plate ${done ? "full in" : ""} ${kind === "yucky" && i >= 2 ? "danger" : ""}`)], [
          done ? h.span([h.Class("e")], [CARD[kind].emoji]) : last ? h.span([h.Class("goal")], ["🏆"]) : pw ? h.span([h.Class("pw")], [POWER[pw].emoji]) : null,
        ]);
      }),
    ),
  ]);
};

/** Kitchen chaos: three bubbles, one per "no" vote in a row. */
const pot = (h: H, g: V): Html =>
  h.div([h.Class(`rk-pot ${chaosNow(g) >= 2 ? "hot" : ""}`), h.AriaLabel(`${chaosNow(g)} no votes in a row`)], [
    h.span([h.Class("e")], ["🍲"]),
    h.div([h.Class("bubbles")], [0, 1, 2].map((i) => h.span([h.Key(String(i)), h.Class(i < chaosNow(g) ? "on" : "")], []))),
    h.small([], ["Chaos"]),
  ]);

const tags = (g: V, id: string): string[] => {
  const t: string[] = [];
  if (g.out[id]) t.push(g.out[id] === "kicked" ? "🚪 Out" : "👋 Left");
  if (id === g.head && g.phase !== "deal" && g.phase !== "over") t.push("Head Chef");
  if (id === g.sous && g.phase !== "over") t.push("Sous Chef");
  if (g.notKing.includes(id) && !g.out[id]) t.push("✓ not the King");
  // the last Head Chef may cook again at a table of 5 or fewer (the server's sousChoices rule)
  if (g.phase === "nominate" && (id === g.lastSous || (id === g.lastHead && alive(g).length > 5)) && id !== g.head) t.push("just cooked");
  return t;
};

/** The table on the TV: everyone, with their hats and the vote marks. */
const table = (h: H, s: P.State, g: V, mark: (id: string) => Html = () => null): Html =>
  h.div(
    [h.Class(`rk-table ${g.seated.length > 8 ? "many" : ""}`)],
    g.seated.map((id) => {
      const p = byId(s, id);
      const hat = id === g.head && g.phase !== "deal" && g.phase !== "over" ? "👨‍🍳" : id === g.sous && g.phase !== "over" ? "🧑‍🍳" : null;
      return h.div([h.Key(id), h.Class(`rk-seat ${g.out[id] ? "out" : ""} ${hat ? "chef" : ""}`)], [
        h.span([h.Class("avw")], [av(h, p, "lg"), hat ? h.span([h.Class("hat")], [hat]) : null, mark(id)]),
        h.b([], [p?.name ?? "?"]),
        ...tags(g, id).map((t) => h.small([h.Key(t)], [t])),
      ]);
    }),
  );

const boards = (h: H, g: V): Html =>
  h.div([h.Class("rk-boards")], [
    track(h, g, "yummy"),
    track(h, g, "yucky"),
    h.div([h.Class("rk-side")], [pot(h, g), h.div([h.Class("rk-pile")], [h.span([], ["🥫"]), h.small([], [`${g.pantry} in the pantry`])])]),
  ]);

const voteMark = (h: H, g: V, id: string): Html => {
  const v = g.lastVote?.ballots[id];
  return v === undefined ? null : h.span([h.Class(`rk-mark ${v ? "yes" : "no"}`)], [v ? "👍" : "👎"]);
};

// ---------- TV ----------

const tvHead = (s: P.State, g: V): [string, string] => {
  const head = nm(s, g.head);
  const sous = nm(s, g.sous);
  switch (g.phase) {
    case "deal": return ["Welcome to the Royal Kitchen!", `Look at your secret card. There ${g.goblins === 1 ? "is 1 goblin" : `are ${g.goblins} goblins`} hiding in the kitchen, and one is the Goblin King.`];
    case "nominate": return [`${head} is the Head Chef`, `${head}, pick a Sous Chef on your phone. Everyone else: talk it over!`];
    case "vote": return [`${head} picked ${sous}`, "Should these two cook together? Vote on your phone."];
    case "voteResult": {
      const v = g.lastVote!;
      const yes = Object.values(v.ballots).filter(Boolean).length;
      const no = Object.values(v.ballots).length - yes;
      return v.passed
        ? [`Yes wins, ${yes} to ${no}!`, `${nm(s, v.head)} and ${nm(s, v.sous)} go into the kitchen.`]
        : [`No wins, ${no} to ${yes}`, failedLine(g)];
    }
    case "chefDraw": return ["Shh! Cooking time", `${head} is looking at 3 cards. No talking!`];
    case "sousPick": return ["Shh! Cooking time", `${sous} is picking which card to serve. No talking!`];
    case "served": {
      const sv = g.served!;
      const by = sv.by === "chaos" ? "Kitchen chaos! The top card was served by itself." : "";
      return [sv.card === "yummy" ? "Mmm! A yummy dish!" : "Eww! A yucky dish!", by || (sv.power ? `${POWER[sv.power].emoji} ${POWER[sv.power].name}: ${POWER[sv.power].what}` : "Talk it over: who did that?")];
    }
    case "power": {
      const p = g.power!;
      const t = p.target;
      if (!t) return [`${POWER[p.kind].emoji} ${POWER[p.kind].name}`, POWER[p.kind].what];
      switch (p.kind) {
        case "taste": return ["🥄 Taste test", `${head} secretly checked ${nm(s, t)}. Only ${head} knows the answer!`];
        case "pick": return ["👉 Next chef", `${nm(s, t)} will be the next Head Chef.`];
        case "kick": return ["🚪 Kicked out!", `${nm(s, t)} is out of the kitchen. Nobody finds out what they were!`];
        default: return [`${POWER[p.kind].emoji} ${POWER[p.kind].name}`, POWER[p.kind].what];
      }
    }
    case "over": return [g.winner?.side === "cooks" ? "The good cooks win!" : "The goblins win!", g.winner ? WHY[g.winner.how] : ""];
  }
};

const tv = (_m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const [head, line] = tvHead(s, g);
  const top = h.div([h.Class("rk-head")], [h.h1([h.Class("headline")], [head]), h.p([h.Class("subline")], [line])]);
  const next = (label: string, ic: Parameters<typeof btn>[4] = "play") => btn(h, "go", G({ a: "rkNext" }), label, ic);
  switch (g.phase) {
    case "deal":
      return [
        h.div([h.Class("rk-stage")], [
          top,
          h.p([h.Class("subline rk-pass")], [icon(h, "phone"), "Sharing a phone? Peek, tap I've seen it, then pass it on."]),
          table(h, s, g, (id) => (g.seen.includes(id) ? h.span([h.Class("rk-mark ok")], [icon(h, "check")]) : null)),
          h.p([h.Class("subline")], [`${g.seen.length} of ${g.seated.length} have seen their card`]),
        ]),
        [next("Start cooking")],
        "Don't show anyone your card!",
      ];
    case "over":
      return [
        h.div([h.Class("rk-stage")], [
          h.div([h.Class(`panel winner in rk-win ${g.winner?.side ?? ""}`)], [h.div([h.Class("big")], [g.winner?.side === "cooks" ? "👩‍🍳🍓" : "🧌🪱"]), h.h1([], [head]), h.p([], [line])]),
          h.div(
            [h.Class("rk-reveal")],
            g.seated.map((id) => {
              const r = g.reveal?.[id] ?? "cook";
              return h.div([h.Key(id), h.Class(`rk-who ${r}`)], [av(h, byId(s, id)), h.b([], [nm(s, id)]), h.span([], [ROLE[r].emoji, " ", ROLE[r].name])]);
            }),
          ),
          boards(h, g),
        ]),
        [btn(h, "go", G({ a: "rkAgain" }), "Play again", "undo")],
        "",
      ];
    default: {
      const mark =
        g.phase === "vote" ? (id: string) => (g.voted.includes(id) ? h.span([h.Class("rk-mark ok")], [icon(h, "check")]) : null)
        : g.phase === "voteResult" ? (id: string) => voteMark(h, g, id)
        : undefined;
      const served = g.phase === "served" && g.served ? h.div([h.Class("rk-served in")], [ingredient(h, g.served.card, "big")]) : null;
      const headRow = served ? h.div([h.Class("rk-headrow")], [served, top]) : top;
      const foot: Html[] =
        g.phase === "vote" ? [btn(h, "plain", G({ a: "rkNext" }), "Count the votes", "check")]
        : g.phase === "voteResult" || g.phase === "served" ? [next("Keep going")]
        : g.phase === "power" && g.power && (g.power.kind === "peek" || g.power.target) ? [next("Keep going")]
        : [];
      const hint =
        g.phase === "vote" ? `${g.voted.length} of ${alive(g).length} voted`
        : g.yucky >= 3 ? "3 yucky dishes: if the Goblin King becomes Sous Chef, the goblins win!"
        : "";
      return [h.div([h.Class("rk-stage")], [headRow, boards(h, g), table(h, s, g, mark)]), foot, hint];
    }
  }
};

// ---------- PHONE ----------

/** My secret card, face up. */
const roleCard = (h: H, s: P.State, g: V, role: RkRole, cls = ""): Html => {
  const r = ROLE[role];
  const mates = g.me.mates;
  const king = mates.find((m) => m.role === "king");
  const goblins = mates.filter((m) => m.role === "goblin");
  const who =
    role === "goblin" ? [king ? `The Goblin King is ${nm(s, king.pid)}.` : "", goblins.length ? `Other goblins: ${andList(goblins.map((m) => nm(s, m.pid)))}.` : ""].filter(Boolean).join(" ")
    : role === "king" ? (g.kingKnows ? `Your goblins: ${andList(goblins.map((m) => nm(s, m.pid)))}.` : "You don't know who your goblins are, but they know you!")
    : "";
  return h.div([h.Class(`rk-card ${role} ${cls}`)], [
    h.div([h.Class("pic")], [r.emoji]),
    h.div([h.Class("word")], [r.name]),
    h.p([h.Class("job")], [r.job]),
    who ? h.p([h.Class("mates")], [who]) : null,
  ]);
};

/** The card face down: a fresh element for every seat, so a passed phone never opens on the last person's secret. */
const peekCard = (h: H, s: P.State, me: P.PlayerView, g: V, label = "Tap to peek"): Html =>
  g.me.role
    ? h.details([h.Key(`rk-card-${me.id}`), h.Class("rk-peek")], [
        h.summary([], [h.span([h.Class("back")], ["🥧"]), h.span([h.Class("lbl")], [label])]),
        roleCard(h, s, g, g.me.role, "small"),
      ])
    : null;

const noteLine = (s: P.State, n: RkNote): string =>
  n.kind === "peek"
    ? `Turn ${n.round}: the next 3 cards were ${n.cards.map((c) => CARD[c].emoji).join(" ")}`
    : `Turn ${n.round}: ${nm(s, n.target)} is ${n.side === "cooks" ? "a 👩‍🍳 good cook" : "a 🧌 goblin"}`;

const notes = (h: H, s: P.State, me: P.PlayerView, g: V): Html =>
  g.me.notes.length
    ? h.details([h.Key(`rk-notes-${me.id}`), h.Class("rk-notes")], [
        h.summary([], ["📓 My secret notes"]),
        h.ul([], g.me.notes.map((n, i) => h.li([h.Key(String(i))], [noteLine(s, n)]))),
      ])
    : null;

/** Big tap targets, one per player. Two taps when `twice` (kicking someone out can't be undone). */
const picker = (m: Model, h: H, s: P.State, ids: readonly string[], toAct: (id: string) => P.GameAct, opts: { twice?: boolean; on?: string | null } = {}): Html =>
  h.div(
    [h.Class(`rk-pick ${ids.length > 6 ? "many" : ""}`)],
    ids.map((id) => {
      const p = byId(s, id);
      const key = `rk-pick:${id}`;
      const armed = opts.twice && m.armed === key;
      const msg: Message = opts.twice ? confirm(key, toAct(id)) : G(toAct(id) as Parameters<typeof G>[0]);
      return h.button(
        [h.Key(id), h.Type("button"), h.Class(`${armed || opts.on === id ? "on" : ""}`), h.OnClick(msg)],
        [h.span([h.Class("e")], [p?.avatar ?? "?"]), h.span([h.Class("nm")], [armed ? "Tap again!" : (p?.name ?? "?")])],
      );
    }),
  );

/** The cards I hold while cooking, behind their own cover. Tap a card twice to throw it away. */
const hand = (m: Model, h: H, me: P.PlayerView, g: V, a: "rkChefToss" | "rkSousToss", shared: boolean): Html =>
  h.details([h.Key(`rk-hand-${me.id}-${g.round}-${g.phase}`), h.Class("rk-handcover")], [
    h.summary([], [h.span([h.Class("back")], ["🃏"]), h.span([h.Class("lbl")], [shared ? `Only ${me.name} looks! Tap to see your cards` : "Tap to see your cards"])]),
    h.p([h.Class("hint")], [a === "rkChefToss" ? "Tap a card twice to throw it away. The other 2 go to the Sous Chef." : "Tap a card twice to throw it away. The other one is served!"]),
    h.div(
      [h.Class("rk-hand")],
      g.me.hand.map((c, i) => {
        const key = `${a}:${i}`;
        return h.button(
          [h.Key(`${i}`), h.Type("button"), h.Class(`rk-ing ${c} ${m.armed === key ? "armed" : ""}`), h.OnClick(confirm(key, gameAct({ a, card: i })))],
          [h.span([h.Class("e")], [CARD[c].emoji]), h.span([h.Class("nm")], [m.armed === key ? "Throw away?" : CARD[c].name])],
        );
      }),
    ),
  ]);

const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  if (!g.me.seated) {
    if (g.phase === "over") return [[say(h, g.winner?.side === "cooks" ? "The good cooks win!" : "The goblins win!", "Look at the big screen!", "h1")], []];
    return [[h.div([h.Class("big-pic in")], ["🥧"]), say(h, "You're watching", "You'll get a card in the next game. Look at the big screen!", "h1")], []];
  }
  const shared = seatsOf(s).length > 0;
  const foot = [peekCard(h, s, me, g, "My secret card"), notes(h, s, me, g)];
  const out = !g.me.in;
  const head = nm(s, g.head);
  const sous = nm(s, g.sous);
  if (out && g.phase !== "over")
    return [[h.div([h.Class("big-pic in")], ["🚪"]), say(h, "You're out of the kitchen", "Shh! No talking. Just watch the big screen.", "h1")], [peekCard(h, s, me, g, "My secret card")]];
  switch (g.phase) {
    case "deal": {
      if (g.seen.includes(me.id))
        return [[say(h, "Shh, it's a secret!", shared ? "Hand the phone to whoever's next." : "Waiting for everyone…", "h1"), peekCard(h, s, me, g, "Peek again")], []];
      return [
        [say(h, `${me.name}, your secret card`, shared ? "Only you look! Tap to peek, then hand the phone back." : "Tap to peek. Don't let anyone see!"), peekCard(h, s, me, g)],
        [btn(h, "go xl block", G({ a: "rkSeen" }), "I've seen it", "check")],
      ];
    }
    case "nominate":
      if (g.head === me.id)
        return [
          [say(h, "You're the Head Chef!", "Pick your Sous Chef. Pick someone you trust!"), picker(m, h, s, g.me.choices, (id) => gameAct({ a: "rkNominate", pid: id }))],
          foot,
        ];
      return [[h.div([h.Class("big-pic in")], [byId(s, g.head)?.avatar ?? "👨‍🍳"]), say(h, `${head} is picking`, "Talk it over! Who would you trust in the kitchen?")], foot];
    case "vote": {
      const v = g.me.myVote;
      return [
        [
          h.div([h.Class("rk-pair")], [av(h, byId(s, g.head), "lg"), h.span([h.Class("plus")], ["+"]), av(h, byId(s, g.sous), "lg")]),
          say(h, `${head} + ${sous}?`, v === null ? "Should they cook together?" : "Tap the other one to change your mind."),
          h.div([h.Class("rk-yesno")], [
            h.button([h.Type("button"), h.Class(`yes ${v === true ? "on" : ""}`), h.OnClick(G({ a: "rkVote", yes: true }))], ["👍 Yes"]),
            h.button([h.Type("button"), h.Class(`no ${v === false ? "on" : ""}`), h.OnClick(G({ a: "rkVote", yes: false }))], ["👎 No"]),
          ]),
        ],
        foot,
      ];
    }
    case "voteResult": {
      const v = g.lastVote!;
      return [[say(h, v.passed ? "Yes wins!" : "No wins", v.passed ? `${nm(s, v.head)} and ${nm(s, v.sous)} are cooking.` : "Next Head Chef!", "h1")], foot];
    }
    case "chefDraw":
      if (g.head === me.id) return [[say(h, "Your 3 cards", "No talking! Throw one away and pass the other 2."), hand(m, h, me, g, "rkChefToss", shared)], foot];
      return [[h.div([h.Class("big-pic in")], ["🤫"]), say(h, "Shh! Cooking time", `${head} is looking at the cards.`)], foot];
    case "sousPick":
      if (g.sous === me.id) return [[say(h, "Your 2 cards", "No talking! Throw one away. The other is served."), hand(m, h, me, g, "rkSousToss", shared)], foot];
      return [[h.div([h.Class("big-pic in")], ["🤫"]), say(h, "Shh! Cooking time", `${sous} is picking which card to serve.`)], foot];
    case "served": {
      const sv = g.served!;
      return [[ingredient(h, sv.card, "big"), say(h, sv.card === "yummy" ? "A yummy dish!" : "A yucky dish!", sv.power ? `${POWER[sv.power].name}: ${POWER[sv.power].what}` : "Look at the big screen.")], foot];
    }
    case "power":
      return powerPhone(m, h, s, me, g, foot);
    case "over": {
      const r = g.me.role!;
      const won = (r === "cook" ? "cooks" : "goblins") === g.winner?.side;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "You won!" : "Good game!", g.winner ? winLine(g.winner) : "", "h1"), roleCard(h, s, g, r, "small")], []];
    }
  }
};

const powerPhone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V, foot: Html[]): [Html[], Html[]] => {
  const p = g.power!;
  const info = POWER[p.kind];
  if (g.head !== me.id) {
    const done = p.target ? tvHead(s, g)[1] : `${nm(s, g.head)} is using it.`;
    return [[h.div([h.Class("big-pic in")], [info.emoji]), say(h, info.name, done)], foot];
  }
  const doneBtn = btn(h, "go xl block", G({ a: "rkPowerDone" }), "Done", "check");
  if (p.kind === "peek") {
    const seen = [...g.me.notes].reverse().find((n) => n.kind === "peek");
    return [
      [
        say(h, "🔍 Pantry peek", "These are the next 3 cards. Keep it secret, or tell a fib!"),
        h.details([h.Key(`rk-peekcards-${me.id}-${g.round}`), h.Class("rk-handcover")], [
          h.summary([], [h.span([h.Class("back")], ["🥫"]), h.span([h.Class("lbl")], ["Tap to peek in the pantry"])]),
          h.div([h.Class("rk-hand")], seen && seen.kind === "peek" ? seen.cards.map((c, i) => h.span([h.Key(String(i))], [ingredient(h, c)])) : []),
        ]),
      ],
      [doneBtn, ...foot],
    ];
  }
  if (p.target) {
    if (p.kind === "taste") {
      const n = [...g.me.notes].reverse().find((x) => x.kind === "taste");
      return [
        [
          say(h, "🥄 Taste test", "Only you know this. Tell the truth, or don't!"),
          h.details([h.Key(`rk-taste-${me.id}-${g.round}`), h.Class("rk-handcover")], [
            h.summary([], [h.span([h.Class("back")], ["🥄"]), h.span([h.Class("lbl")], ["Tap to see"])]),
            n && n.kind === "taste" ? h.div([h.Class(`rk-taste ${n.side}`)], [av(h, byId(s, n.target), "lg"), h.b([], [noteLine(s, n).replace(/^Turn \d+: /, "")])]) : null,
          ]),
        ],
        [doneBtn, ...foot],
      ];
    }
    return [[say(h, info.name, tvHead(s, g)[1])], foot];
  }
  const ask: Record<RkPower, string> = {
    peek: "",
    taste: "Pick someone to taste test. You'll find out if they're a cook or a goblin.",
    pick: "Pick who will be the next Head Chef.",
    kick: "Pick someone to kick out of the kitchen. Tap twice!",
  };
  return [[say(h, `${info.emoji} ${info.name}`, ask[p.kind]), picker(m, h, s, g.me.choices, (id) => gameAct({ a: "rkPower", pid: id }), { twice: p.kind === "kick" || p.kind === "pick" })], foot];
};

const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "deal": return [btn(h, "go sm", G({ a: "rkNext" }), "Start cooking", "play")];
    case "vote": return [btn(h, "go sm", G({ a: "rkNext" }), "Count votes", "check")];
    case "voteResult":
    case "served": return [btn(h, "go sm", G({ a: "rkNext" }), "Keep going", "play")];
    case "power": return g.power && (g.power.kind === "peek" || g.power.target) ? [btn(h, "go sm", G({ a: "rkNext" }), "Keep going", "play")] : [];
    case "over":
      return [
        btn(h, "go sm", G({ a: "rkAgain" }), "Play again", "undo"),
        h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
      ];
    default: return [];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [seg(h, "Chef powers", [true, false], o.powers, set("powers"), yesNo)];

/** What the TV says when it moves to a new moment. */
export const tvLines = (s: P.State, prev: V | null, g: V): string[] => {
  const entered = (ph: V["phase"]) => g.phase === ph && (prev?.phase !== ph || prev.round !== g.round);
  if (entered("deal")) return [RK_LINES.deal];
  if (entered("nominate")) return [headLine(nm(s, g.head))];
  if (entered("vote")) return [RK_LINES.vote];
  if (entered("voteResult") && g.lastVote) {
    const v = g.lastVote;
    if (!v.passed) return [chaosNow(g) === 2 ? `${RK_LINES.failed} One more No and it's kitchen chaos!` : RK_LINES.failed];
    return [RK_LINES.passed];
  }
  if (entered("chefDraw") && g.notKing.includes(g.sous ?? "") && !prev?.notKing.includes(g.sous ?? "")) return [notKingLine(nm(s, g.sous))];
  if (entered("served") && g.served) {
    const out: string[] = [];
    if (g.served.by === "chaos") out.push(RK_LINES.chaos);
    out.push(RK_LINES[g.served.card]);
    if (g.yucky === 3 && g.served.card === "yucky") out.push(RK_LINES.danger);
    return out;
  }
  if (entered("power") && g.power) return [RK_LINES[g.power.kind]];
  if (g.phase === "power" && g.power?.kind === "kick" && g.power.target && !prev?.power?.target) return [kickedLine(nm(s, g.power.target))];
  if (entered("over") && g.winner) return [winLine(g.winner)];
  return [];
};

const cues = (prev: V | null, g: V, { onTv, me, state }: { onTv: boolean; me: P.PlayerView | null; state: P.State }): Cue[] => {
  if (onTv) return tvLines(state, prev, g).map((text): Cue => ({ kind: "say", text }));
  if (!me) return [];
  const entered = (ph: V["phase"]) => g.phase === ph && (prev?.phase !== ph || prev.round !== g.round);
  // Every phone hears the same sounds whatever its card, so a sound never gives a goblin away.
  if (entered("deal")) return [{ kind: "phone", cue: "secret" }];
  if (!prev) return [];
  const out: Cue[] = [];
  if (entered("nominate") && g.head === me.id) out.push({ kind: "phone", cue: "turn" });
  if (entered("vote") && g.me.in) out.push({ kind: "phone", cue: "nudge" });
  if ((entered("chefDraw") && g.head === me.id) || (entered("sousPick") && g.sous === me.id) || (entered("power") && g.head === me.id)) out.push({ kind: "phone", cue: "turn" });
  if (entered("over") && g.me.role && g.winner) out.push({ kind: "phone", cue: (g.me.role === "cook") === (g.winner.side === "cooks") ? "yay" : "oops" });
  return out;
};

export const KitchenUi: GameUi<V> = {
  teamless: true,
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["🥧"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
  tracks: { think: "moodring" },
  music: (g) => (g.phase === "vote" ? { bed: "tense", intensity: 0.45 } : g.phase === "chefDraw" || g.phase === "sousPick" ? { bed: "tense", intensity: 0.75 } : undefined),
  sting: (prev, next) => (prev && prev.phase !== next.phase && next.phase === "served" ? "reveal" : undefined),
};
