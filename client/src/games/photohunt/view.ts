// Photo Hunt screens. TV: the challenge card and the spinner while everyone hunts, then a gallery
// of the photos one at a time (no names), a numbered wall to vote on, and the results with a ribbon
// on the best shot. Phone: the camera button, then tap your favorite photo. The TV (host) can hide
// any photo with two taps; hidden photos are gone from every screen and from the room's storage.
import type { Html } from "foldkit/html";
import type * as P from "../../../../src/protocol";
import { photoUrl, type PhotoCard, type PhotoHuntView } from "../../../../src/games/photohunt/protocol";
import { G, Message, confirm, roomAct, type Model } from "../../main";
import { avatarOf, btn, icon, nameOf, ordinal, pie, plural, say, seg, teamOf, yesNo } from "../../ui";
import type { Cue, GameUi, H, SetOpt } from "../types";
import { PHOTO_BUSY } from "./camera";

type V = PhotoHuntView;

export const PH_LINES = {
  show: "Time's up! Let's see your photos.",
  vote: "Vote for your favorite photo!",
  none: "Uh oh, nobody found one! Let's try another.",
} as const;

const clock = (g: V) => ({ turnMs: g.turnMs, deadline: g.deadline, pausedLeft: null });

/** A player, or a team ("team:<n>"), as an emoji, a name and a color. */
const who = (room: P.RoomView, key: string | null): { emoji: string; name: string; color: string } => {
  if (key?.startsWith("team:")) {
    const t = teamOf(room, Number(key.slice(5)));
    return { emoji: t.emoji, name: t.name, color: t.color };
  }
  const p = room.players.find((x) => x.id === key);
  return { emoji: avatarOf(room, key), name: nameOf(room, key), color: p ? teamOf(room, p.team).color : "var(--teal)" };
};

const img = (h: H, s: P.State, id: string, cls = "", eager = false): Html =>
  h.img([h.Class(`ph-img ${cls}`), h.Src(photoUrl(s.room.code, id)), h.Alt("A photo"), h.Loading(eager ? "eager" : "lazy"), h.Attribute("decoding", "async"), h.Attribute("draggable", "false")]);

const challengeCard = (h: H, g: V, cls = ""): Html =>
  h.div([h.Class(`panel ph-challenge ${cls}`)], [h.span([h.Class("pic")], [(g.challenge.emoji ?? "📸")]), h.span([h.Class("txt")], [g.challenge.text])]);

/** Two taps to hide a photo (the first arms it). */
const hideBtn = (h: H, armed: string | null, id: string, cls = "", label = "Hide"): Html => {
  const key = `ph:hide:${id}`;
  return h.button(
    [h.Class(`btn plain sm ph-hide ${armed === key ? "armed" : ""} ${cls}`), h.Type("button"), h.AriaLabel(label === "Hide" ? "Hide this photo" : label), h.OnClick(confirm(key, { t: "act", scope: "game", a: "phHide", photo: id }))],
    [icon(h, "x"), h.span([h.Class("lbl")], [armed === key ? "Tap again to hide" : label])],
  );
};

/** A photo in a white instant-camera frame, with an optional caption under it. */
const polaroid = (h: H, s: P.State, c: PhotoCard, caption: Html[], extra: Html[] = [], cls = "", tilt = 0): Html =>
  h.figure([h.Class(`ph-pol ${c.best ? "best" : ""} ${cls}`), h.Style({ "--tilt": `${tilt}deg` })], [
    img(h, s, c.id),
    h.figcaption([], caption),
    c.best ? h.span([h.Class("ph-ribbon")], ["Best shot!"]) : null,
    ...extra,
  ]);

const tilt = (k: number) => [-2.5, 1.5, -1, 2.5, -1.8, 1][k % 6];

/** Entrants handing in: avatars (or team badges), ticked when their photo is in. */
const huntProgress = (h: H, s: P.State, g: V): Html =>
  h.div(
    [h.Class("progress")],
    g.seated.map((k) => {
      const w = who(s.room, k);
      const p = s.room.players.find((x) => x.id === k);
      const ok = g.done.includes(k);
      return h.div([h.Class(`p ${p && !p.connected ? "asleep" : ""}`), h.Style({ "--team": w.color })], [
        h.span([h.Class("av")], [w.emoji, ok ? h.span([h.Class("done")], [icon(h, "check")]) : null]),
        w.name,
      ]);
    }),
  );

const scoreboard = (h: H, s: P.State, g: V, limit: number): Html =>
  h.div(
    [h.Class("panel ph-scores")],
    g.standings.slice(0, limit).map((r) => {
      const w = who(s.room, r.pid);
      const d = g.deltas[r.pid] ?? 0;
      return h.div([h.Class("row")], [
        h.span([h.Class("rk")], [String(r.place)]),
        h.span([h.Class("av")], [w.emoji]),
        h.span([h.Class("nm")], [w.name]),
        h.span([h.Class(d ? "plus" : "")], [d ? `+${d}` : ""]),
        h.span([h.Class("pts")], [String(r.score)]),
      ]);
    }),
  );

/** Which gallery photo is up at server time `now`. */
const showing = (g: V, now: number): number =>
  g.showAt === null || g.showMs <= 0 ? 0 : Math.max(0, Math.min(g.photos.length - 1, Math.floor((now - g.showAt) / g.showMs)));

// ---------- TV ----------

const tvHunt = (m: Model, h: H, s: P.State, g: V): Html =>
  h.div([h.Class("ph-tv")], [
    h.div([h.Class("ph-call")], [challengeCard(h, g, "in"), pie(h, clock(g), m.now, "ph-spin")]),
    h.p([h.Class("subline")], [
      `${g.done.length} of ${plural(g.seated.length, g.teams ? "team" : "photo")} in. `,
      g.teams ? "One photo per team!" : "Find it, then snap it on your phone!",
    ]),
    huntProgress(h, s, g),
  ]);

const tvShow = (m: Model, h: H, s: P.State, g: V): Html => {
  const k = showing(g, m.now);
  return h.div([h.Class("ph-tv")], [
    h.div([h.Class("ph-mini")], [h.span([], [(g.challenge.emoji ?? "📸")]), g.challenge.text]),
    h.div(
      [h.Class("ph-stage")],
      // every photo is in the stack (so the next one is already loaded); only the current one shows
      g.photos.map((c, i) =>
        h.figure([h.Class(`ph-pol big ${i === k ? "on" : i < k ? "gone" : ""}`), h.Style({ "--tilt": `${tilt(i)}deg` })], [
          img(h, s, c.id, "", true),
          h.figcaption([], [`Photo ${i + 1} of ${g.photos.length}`]),
          i === k ? hideBtn(h, m.armed, c.id) : null,
        ]),
      ),
    ),
  ]);
};

/** A wall of n photos laid out to fit the screen: columns and rows as CSS variables. */
const wall = (h: H, n: number, room: "vote" | "results" | "over") => {
  const cols = n <= 4 ? Math.max(1, n) : n <= 10 ? Math.ceil(n / 2) : n <= 21 ? Math.ceil(n / 3) : Math.ceil(n / 4);
  return [h.Class(`ph-wall ${room} ${n > 10 ? "small" : ""}`), h.Style({ "--cols": String(cols), "--rows": String(Math.ceil(n / cols)) })];
};

const tvVote = (m: Model, h: H, s: P.State, g: V): Html =>
  h.div([h.Class("ph-tv")], [
    h.div([h.Class("ph-head")], [
      h.div([h.Class("ph-mini")], [h.span([], [(g.challenge.emoji ?? "📸")]), g.challenge.text]),
      pie(h, clock(g), m.now, "ph-spin sm"),
      h.p([h.Class("subline")], [`${g.done.length} of ${g.seated.length} voted. Tap your favorite on your phone!`]),
    ]),
    h.div(
      wall(h, g.photos.length, "vote"),
      g.photos.map((c, i) => polaroid(h, s, c, [h.b([h.Class("ph-num")], [String(i + 1)])], [hideBtn(h, m.armed, c.id)], "", tilt(i))),
    ),
  ]);

const ranked = (g: V): PhotoCard[] => [...g.photos].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0));

const tvResults = (m: Model, h: H, s: P.State, g: V): Html => {
  const rows = ranked(g);
  const best = rows.filter((c) => c.best);
  const verdict = !rows.length
    ? PH_LINES.none
    : best.length === 1
      ? `Best shot: ${who(s.room, best[0].by).name}!`
      : best.length > 1
        ? "A tie for best shot!"
        : "Nobody voted!";
  return h.div([h.Class("ph-tv results")], [
    h.div([h.Class("ph-mini")], [h.span([], [(g.challenge.emoji ?? "📸")]), g.challenge.text]),
    h.h1([h.Class("headline ph-verdict")], [verdict]),
    h.div([h.Class("ph-split")], [
      h.div(
        wall(h, rows.length, "results"),
        rows.map((c, i) => {
          const w = who(s.room, c.by);
          return polaroid(
            h, s, c,
            [h.span([h.Class("ph-by"), h.Style({ "--team": w.color })], [w.emoji, " ", w.name]), h.span([h.Class("ph-votes"), h.AriaLabel(plural(c.votes ?? 0, "vote"))], [`${c.votes ?? 0} ★`])],
            [hideBtn(h, m.armed, c.id)],
            "dropped", tilt(i),
          );
        }),
      ),
      scoreboard(h, s, g, 8),
    ]),
    g.hiddenCount ? h.p([h.Class("count-note")], [`${plural(g.hiddenCount, "photo")} hidden`]) : null,
  ]);
};

const tvOver = (m: Model, h: H, s: P.State, g: V): Html => {
  const top = g.standings.filter((r) => r.place === 1);
  const w = who(s.room, top[0]?.pid ?? null);
  return h.div([h.Class("ph-tv over")], [
    h.div([h.Class("ph-split")], [
      h.div([h.Class("panel winner in"), h.Style({ "--team": w.color })], [
        h.div([h.Class("big")], top.slice(0, 4).map((r) => who(s.room, r.pid).emoji)),
        h.h1([], [top.length > 1 ? "It's a tie!" : `${w.name} wins!`]),
        h.p([], ["Best photo hunter"]),
      ]),
      scoreboard(h, s, g, 5),
    ]),
    g.best.length ? h.h2([h.Class("ph-wall-title")], ["Best shots of the night"]) : null,
    h.div(
      wall(h, g.best.length, "over"),
      g.best.map((b, i) =>
        polaroid(h, s, { id: b.id, by: b.by, mine: false, votes: b.votes, best: false }, [
          h.span([h.Class("ph-cap")], [(b.challenge.emoji ?? ""), " ", b.challenge.text]),
          h.span([h.Class("ph-by"), h.Style({ "--team": who(s.room, b.by).color })], [who(s.room, b.by).emoji, " ", who(s.room, b.by).name]),
        ], [hideBtn(h, m.armed, b.id)], "", tilt(i)),
      ),
    ),
  ]);
};

const quit = (m: Model, h: H): Html =>
  h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]);

export const tv = (m: Model, h: H, s: P.State, g: V): [Html, Html[], string] => {
  const round = `Round ${g.round} of ${g.rounds}`;
  switch (g.phase) {
    case "hunt":
      return [tvHunt(m, h, s, g), [btn(h, "go", G({ a: "phStop" }), "Done hunting", "check"), btn(h, "plain", G({ a: "phNewChallenge" }), "New challenge", "shuffle")], round];
    case "show":
      return [tvShow(m, h, s, g), [btn(h, "go", G({ a: "phVoteNow" }), "Vote now", "play")], round];
    case "vote":
      return [tvVote(m, h, s, g), [btn(h, "go", G({ a: "phReveal" }), "Show the votes", "check")], round];
    case "results":
      return [tvResults(m, h, s, g), [btn(h, "go", G({ a: "phNext" }), g.round >= g.rounds ? "See who won" : "Next challenge", "play")], round];
    case "over":
      return [tvOver(m, h, s, g), [btn(h, "go", G({ a: "phAgain" }), "Play again", "undo")], ""];
  }
};

// ---------- PHONE ----------

/** The camera button: the phone's own camera opens; the photo comes back as PickedPhoto. */
const cameraBtn = (h: H, label: string, cls: string): Html =>
  h.label([h.Class(`btn ${cls} ph-cam`)], [
    h.span([h.Class("ph-cam-ic"), h.AriaHidden(true)], ["📸"]),
    label,
    h.input([
      h.Type("file"),
      h.Accept("image/*"),
      h.Attribute("capture", "environment"),
      h.AriaLabel(label),
      h.OnFileChange((files) => Message.PickedPhoto({ files })),
    ]),
  ]);

const phoneHunt = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): Html[] => {
  if (!g.me.seated) return [h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in next round!", "Watch the big screen.", "h1")];
  const busy = (m.inputs[PHOTO_BUSY] ?? "") !== "";
  const timer = pie(h, clock(g), m.now);
  const team = g.teams && g.me.entrant ? who(s.room, g.me.entrant) : null;
  const head = [h.div([h.Class("turn-bar")], [timer, challengeCard(h, g, "phone")])];
  if (busy) return [...head, h.div([h.Class("ph-busy")], ["📸"]), say(h, "Sending your photo…")];
  if (!g.me.photo)
    return [
      ...head,
      team ? h.p([h.Class("ph-step"), h.Style({ "--team": team.color })], [`${team.emoji} One photo for the ${team.name}!`]) : null,
      cameraBtn(h, "Take a photo", "go xxl block"),
    ];
  const by = g.me.snapper && g.me.snapper !== me.id ? nameOf(s.room, g.me.snapper) : null;
  return [
    ...head,
    h.figure([h.Class("ph-pol mine")], [img(h, s, g.me.photo, "", true), h.figcaption([], [team ? `${team.emoji} ${by ?? "You"} got it for the ${team.name}!` : "Got it!"])]),
    cameraBtn(h, "Take another", "plain block"),
  ];
};

const phoneVote = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): Html[] => {
  if (!g.me.seated) return [h.div([h.Class("big-pic in")], ["👀"]), say(h, "Look at the big screen!", "Everyone is voting.", "h1")];
  return [
    h.div([h.Class("turn-bar")], [pie(h, clock(g), m.now), say(h, g.me.vote ? "Voted! Tap to change." : "Tap your favorite!", g.me.vote ? undefined : "Not your own photo.")]),
    h.div(
      [h.Class(`ph-pick ${g.photos.length > 8 ? "many" : ""}`)],
      g.photos.map((c, i) =>
        h.button(
          [
            h.Type("button"),
            h.Class(`ph-opt ${g.me.vote === c.id ? "on" : ""} ${c.mine ? "mine" : ""}`),
            h.AriaPressed(g.me.vote === c.id ? "true" : "false"),
            h.AriaLabel(c.mine ? `Photo ${i + 1}, yours` : `Photo ${i + 1}`),
            h.Disabled(c.mine),
            h.OnClick(G({ a: "phVote", photo: c.id })),
          ],
          [img(h, s, c.id), h.b([h.Class("ph-num")], [String(i + 1)]), c.mine ? h.span([h.Class("ph-yours")], [g.teams ? "Your team's" : "Yours"]) : null, g.me.vote === c.id ? h.span([h.Class("tick")], [icon(h, "check")]) : null],
        ),
      ),
    ),
  ];
};

const phoneResults = (h: H, s: P.State, me: P.PlayerView, g: V): Html[] => {
  const mine = g.photos.find((c) => c.mine);
  const d = g.me.entrant ? (g.deltas[g.me.entrant] ?? 0) : 0;
  const big = mine?.best ? "Best shot!" : mine ? `+${d}!` : "No photo this time";
  const small = mine ? `${plural(mine.votes ?? 0, "vote")} for ${g.teams ? "your team's" : "your"} photo.` : "Get the next one!";
  const row = g.standings.find((r) => r.pid === g.me.entrant);
  return [
    mine ? h.figure([h.Class(`ph-pol mine ${mine.best ? "best" : ""}`)], [img(h, s, mine.id, "", true), mine.best ? h.span([h.Class("ph-ribbon")], ["Best shot!"]) : null]) : h.div([h.Class("big-pic in")], ["🙈"]),
    say(h, big, small, "h1"),
    h.p([h.Class("count-note")], [`${g.teams ? "Your team has" : "You have"} ${plural(row?.score ?? 0, "point")}`]),
  ];
};

export const phone = (m: Model, h: H, s: P.State, me: P.PlayerView, g: V): [Html[], Html[]] => {
  switch (g.phase) {
    case "hunt": return [phoneHunt(m, h, s, me, g), []];
    case "show": return [[h.div([h.Class("big-pic in")], ["👀"]), say(h, "Look at the big screen!", "Here come the photos.", "h1")], []];
    case "vote": return [phoneVote(m, h, s, me, g), []];
    case "results": return [phoneResults(h, s, me, g), []];
    case "over": {
      const row = g.standings.find((r) => r.pid === g.me.entrant);
      const won = row?.place === 1;
      const us = g.teams ? "Your team" : "You";
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "📸"]), say(h, won ? `${us} won!` : `${us} came ${ordinal(row?.place ?? g.standings.length)}!`, plural(row?.score ?? 0, "point"), "h1")], []];
    }
  }
};

/** Buttons for the ⭐ helper's phone. */
export const helper = (m: Model, h: H, g: V): Html[] => {
  switch (g.phase) {
    case "hunt": return [btn(h, "go sm", G({ a: "phStop" }), "Done hunting", "check"), btn(h, "plain sm", G({ a: "phNewChallenge" }), "New challenge", "shuffle")];
    case "show": {
      // the photo on the TV right now can come off every screen, as from the TV
      const cur = g.photos[showing(g, m.now)];
      return [btn(h, "go sm", G({ a: "phVoteNow" }), "Vote now", "play"), cur ? hideBtn(h, m.armed, cur.id, "", "Hide this photo") : null];
    }
    case "vote":
      return [btn(h, "go sm", G({ a: "phReveal" }), "Show votes", "check"), ...g.photos.map((c, i) => hideBtn(h, m.armed, c.id, "", `Hide #${i + 1}`))];
    case "results": return [btn(h, "go sm", G({ a: "phNext" }), g.round >= g.rounds ? "See who won" : "Next", "play")];
    case "over": return [btn(h, "go sm", G({ a: "phAgain" }), "Play again", "undo"), quit(m, h)];
  }
};

const lobbyOpts = (h: H, o: P.Opts, set: SetOpt): Html[] => [
  seg(h, "Rounds", [3, 5, 8], o.rounds, set("rounds")),
  seg(h, "Seconds to hunt", [45, 60, 90, 120], o.seconds, set("seconds")),
  seg(h, "Challenges", ["mix", "look", "silly"], o.deck, set("deck"), (v) => (v === "look" ? "Colors & shapes" : v === "silly" ? "Silly" : "Mix")),
  seg(h, "Team photos", [false, true], o.teams, set("teams"), yesNo),
];

/** TV reads each challenge and the gallery/vote calls; phones buzz when there's something to do. */
const cues = (prev: V | null, g: V, { onTv }: { onTv: boolean }): Cue[] => {
  const fresh = g.phase === "hunt" && (!prev || prev.phase !== "hunt" || prev.round !== g.round || prev.challenge.text !== g.challenge.text);
  const into = (ph: V["phase"]) => prev !== null && prev.phase !== ph && g.phase === ph;
  const out: Cue[] = [];
  if (onTv) {
    if (fresh) out.push({ kind: "say", text: g.challenge.text });
    if (into("show")) out.push({ kind: "say", text: PH_LINES.show });
    if (into("vote")) out.push({ kind: "say", text: PH_LINES.vote });
    if (into("results") && !g.photos.length) out.push({ kind: "say", text: PH_LINES.none });
  } else if (prev) {
    if (fresh || into("vote")) out.push({ kind: "phone", cue: "nudge" });
    else if (g.phase === "hunt" && g.me.photo !== null && g.me.photo !== prev.me.photo) out.push({ kind: "phone", cue: "lockIn" });
    else if (g.phase === "vote" && g.me.vote !== null && g.me.vote !== prev.me.vote) out.push({ kind: "phone", cue: "lockIn" });
    else if (into("results") && g.photos.some((c) => c.mine && c.best)) out.push({ kind: "phone", cue: "yay" });
  }
  return out;
};

export const PhotoHuntUi: GameUi<V> = {
  piece: (h) => h.span([h.Class("gem"), h.AriaHidden(true)], ["📸"]),
  lobbyOpts,
  tv,
  phone,
  helper: (m, h, _s, g) => helper(m, h, g),
  cues,
  // the gallery's clock is not a countdown: keep the calm bed until voting
  music: (g) => (g.phase === "show" || g.phase === "results" ? { bed: "think", intensity: 0 } : undefined),
  sting: (prev, next) => (prev && prev.phase !== next.phase && next.phase === "results" ? "reveal" : undefined),
};
