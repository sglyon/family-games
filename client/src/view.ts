// Views: landing, join, TV host screen, phone controller.
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import qrcode from "qrcode-generator";
import { AVATARS } from "../../src/deck";
import type * as P from "../../src/protocol";
import { G, Message, R, confirm, gameAct, roomAct, type Model } from "./main";
import * as Family from "./games/familygame";
import { btn, hat, icon, pie, pile, rule, tag, teamOf } from "./ui";
import { helperCap, phoneCap, tvCap, tvCapOptions } from "./games/thinkingcap/view";
import { phoneTrivia, triviaHelper, triviaOptions, tvTrivia } from "./games/trivia/view";
import { helperMoonlight, moonOptions, phoneMoonlight, tvMoonlight } from "./games/moonlight";

type H = HtmlBuilder<Message>;
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const view = (m: Model, h: H): Document => {
  const body = (() => {
    if (m.conn._tag === "Fatal") return fatalView(h, m.conn.msg);
    switch (m.route._tag) {
      case "Landing": return landingView(m, h);
      case "Host": return m.server ? tvView(m, h, m.server) : waitingView(h);
      case "Player":
        if (m.server?.me) return phoneView(m, h, m.server, m.server.me);
        return m.conn._tag === "Idle" ? joinView(m, h, m.route.code) : waitingView(h);
    }
  })();
  const offline = m.server !== null && (m.conn._tag === "Waiting" || m.conn._tag === "Connecting");
  return {
    title: m.route._tag === "Landing" ? "Game Night" : `Game Night · ${m.route.code}`,
    body: h.div(
      [h.Class("root")],
      [
        body,
        offline ? h.div([h.Class("conn"), h.Role("status")], [icon(h, "moon"), "Reconnecting…"]) : null,
        m.toast ? h.div([h.Key(`toast-${m.toastId}`), h.Class("toast in"), h.Role("status")], [m.toast]) : null,
      ],
    ),
  };
};

// ---------- little screens ----------

const waitingView = (h: H): Html =>
  h.div([h.Class("center-screen")], [hat(h, null, "200px", "bob"), h.p([h.Class("say-p")], ["Connecting…"])]);

const fatalView = (h: H, msg: string): Html =>
  h.div(
    [h.Class("center-screen")],
    [hat(h, null, "180px"), h.h2([h.Class("say-h")], [msg]), btn(h, "plain", Message.ClickedHome(), "Start over", "home")],
  );

const codeLetters = (h: H, code: string): Html =>
  h.div([h.Class("code"), h.AriaLabel(`Room code ${code.split("").join(" ")}`)], code.split("").map((c) => h.span([], [c])));

const landingView = (m: Model, h: H): Html =>
  h.div(
    [h.Class("landing")],
    [
      h.div(
        [h.Class("landing-in")],
        [
          h.div([h.Class("brand-mark")], [hat(h, null, "190px", "bob"), h.h1([], ["Game Night"])]),
          h.form(
            [h.Class("panel joinbox in"), h.OnSubmit(Message.SubmittedCode())],
            [
              h.label([h.For("code")], ["Join a game"]),
              h.input([
                h.Id("code"), h.Class("field code-field"), h.Value(m.codeInput), h.OnInput((value) => Message.ChangedCode({ value })),
                h.Placeholder("CODE"), h.Maxlength(4), h.Autocomplete("off"), h.Autocapitalize("characters"), h.Spellcheck(false), h.EnterKeyHint("go"),
              ]),
              h.button([h.Class("btn go block"), h.Type("submit")], [icon(h, "play"), "Join"]),
            ],
          ),
          btn(h, "plain block in2", Message.ClickedHost(), "Host on this screen", "tv"),
        ],
      ),
    ],
  );

const joinView = (m: Model, h: H, code: string): Html =>
  h.div(
    [h.Class("phone-ground")],
    [
      h.form(
        [h.Class("phone"), h.OnSubmit(Message.SubmittedJoin())],
        [
          h.div([h.Class("phone-top")], [h.span([h.Class("teamchip")], ["Room"]), codeLetters(h, code)]),
          h.div(
            [h.Class("phone-main")],
            [
              h.div([h.Class("big-pic in")], [m.joinAvatar]),
              h.input([
                h.Id("name"), h.Class("field"), h.Value(m.joinName), h.OnInput((value) => Message.ChangedName({ value })),
                h.Placeholder("Your name"), h.Maxlength(16), h.Autocomplete("nickname"), h.EnterKeyHint("go"), h.AriaLabel("Your name"),
              ]),
              h.div(
                [h.Class("avatars"), h.Role("radiogroup"), h.AriaLabel("Pick your animal")],
                AVATARS.map((a) =>
                  h.button(
                    [h.Type("button"), h.Class(a === m.joinAvatar ? "on" : ""), h.Role("radio"), h.AriaChecked(a === m.joinAvatar), h.OnClick(Message.PickedAvatar({ avatar: a }))],
                    [a],
                  ),
                ),
              ),
            ],
          ),
          h.div([h.Class("phone-foot")], [h.button([h.Class("btn go xl block"), h.Type("submit")], [icon(h, "play"), "Join!"])]),
        ],
      ),
    ],
  );

// ---------- TV ----------

const qr = (h: H, url: string): Html => {
  const q = qrcode(0, "M");
  q.addData(url);
  q.make();
  return h.div([h.Class("qr"), h.InnerHTML(q.createSvgTag({ cellSize: 6, margin: 0, scalable: true })), h.AriaLabel(`QR code for ${url}`)], []);
};

const tvView = (m: Model, h: H, s: P.State): Html => {
  const r = s.room;
  const g = s.game;
  const inGame = r.gameId !== null && g !== null;
  const [main, controls, hint] = inGame
    ? g.kind === "thinkingcap" ? tvCap(m, h, s, g) : g.kind === "moonlight" ? tvMoonlight(m.now, h, s, g) : g.kind === "familygame" ? Family.tv(h, s, g, m.now, m.armed) : g.kind === "trivia" ? tvTrivia(m, h, s, g) : tvGame(m, h, s, g)
    : [tvLobby(m, h, s), [] as Html[], "Tap a player to move them, make them the helper, or remove them."];
  return h.div(
    [h.Class("tv-screen")],
    [
      h.div(
        [h.Class("tv-top")],
        [
          h.div([h.Class("tv-brand")], [hat(h, null, "56px"), "Game Night"]),
          inGame ? h.div([h.Class("tv-join")], [h.span([], ["Join at ", h.b([], [m.host])]), codeLetters(h, r.code)]) : null,
        ],
      ),
      h.div([h.Class("tv-main")], [main]),
      h.div(
        [h.Class("tv-foot")],
        [
          h.span([h.Class("hint")], [hint]),
          h.span([h.Class("spacer")], []),
          ...controls,
          inGame
            ? h.button(
                [h.Class("btn ghost sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))],
                [icon(h, "door"), m.armed === "endGame" ? "Tap again to quit" : "Quit game"],
              )
            : null,
        ],
      ),
      menuView(m, h, s),
    ],
  );
};

export const seg = (h: H, label: string, values: ReadonlyArray<P.Opts[string]>, current: unknown, toMsg: (v: P.Opts[string]) => Message, fmt = (v: P.Opts[string]) => String(v)): Html =>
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

const tvLobby = (m: Model, h: H, s: P.State): Html => {
  const r = s.room;
  const game = r.games.find((x) => x.id === m.pickedGame) ?? r.games[0];
  const o = { ...game.defaultOpts, ...m.opts };
  const opt = (key: string) => (v: P.Opts[string]) => Message.SetOpt({ key, value: v });
  const yesNo = (v: P.Opts[string]) => (v ? "Yes" : "No");
  const teamless = game.id === "moonlight"; // everyone plays alone
  return h.div(
    [h.Class("lobby")],
    [
      h.div(
        [h.Class("panel join-card in")],
        [
          h.h2([], ["Grab a phone!"]),
          qr(h, `${m.origin}/${r.code}`),
          h.p([h.Class("url")], ["or go to ", h.b([], [m.host])]),
          codeLetters(h, r.code),
        ],
      ),
      h.div(
        [h.Class("lobby-right")],
        [
          h.div(
            [h.Class("lobby-head")],
            [
              h.h2([], [r.players.length ? `${plural(r.players.length, "player")} here` : "Waiting for players…"]),
              teamless ? null : seg(h, "Teams", [2, 3, 4], r.teamCount, (n) => R({ a: "setTeams", n: Number(n) })),
              teamless ? null : btn(h, "plain sm", R({ a: "shuffleTeams" }), "Shuffle", "shuffle"),
            ],
          ),
          teamless
            ? h.div(
                [h.Class("teams"), h.Style({ "--n": "1" })],
                [
                  h.div(
                    [h.Class("panel team-sheet moon-sheet")],
                    [
                      h.h3([], [h.span([h.Class("badge")], [game.emoji]), "Everyone plays alone", h.small([], [String(r.players.length)])]),
                      r.players.length
                        ? h.div([h.Class("tags")], r.players.map((p) => tag(h, p, r, [h.OnClick(Message.OpenedPlayerMenu({ pid: p.id }))], "button")))
                        : h.p([h.Class("empty")], ["Nobody yet"]),
                    ],
                  ),
                ],
              )
            : h.div(
            [h.Class("teams"), h.Style({ "--n": String(r.teamCount) })],
            r.teams.map((t, i) => {
              const ps = r.players.filter((p) => p.team === i);
              return h.div(
                [h.Class("panel team-sheet"), h.Style({ "--team": t.color })],
                [
                  h.h3([], [h.span([h.Class("badge")], [t.emoji]), t.name, h.small([], [String(ps.length)])]),
                  ps.length
                    ? h.div([h.Class("tags")], ps.map((p) => tag(h, p, r, [h.OnClick(Message.OpenedPlayerMenu({ pid: p.id }))], "button")))
                    : h.p([h.Class("empty")], ["Nobody yet"]),
                ],
              );
            }),
          ),
          h.div(
            [h.Class("game-pick")],
            [
              h.div(
                [h.Class("game-cards"), h.Role("radiogroup"), h.AriaLabel("Pick a game")],
                r.games.map((x) =>
                  h.button(
                    [h.Type("button"), h.Class(`panel game-card ${x.id === game.id ? "on" : ""}`), h.Role("radio"), h.AriaChecked(x.id === game.id), h.OnClick(Message.PickedGame({ id: x.id }))],
                    [h.span([h.Class("gem")], [x.emoji]), h.b([], [x.title])],
                  ),
                ),
              ),
              h.p([h.Class("game-blurb")], [game.blurb]),
              game.id === "namegame"
                ? h.div(
                    [h.Class("panel opts")],
                    [
                      seg(h, "Names each", [1, 2, 3, 4, 5], o.namesPerPlayer, opt("namesPerPlayer")),
                      seg(h, "Seconds", [30, 45, 60, 90], o.turnSeconds, opt("turnSeconds")),
                      seg(h, "Skips", [true, false], o.skips, opt("skips"), yesNo),
                      seg(h, "Picture cards only", [false, true], o.pictureOnly, opt("pictureOnly"), yesNo),
                    ],
                  )
                : game.id === "thinkingcap"
                  ? tvCapOptions(h, o, opt)
                  : game.id === "moonlight"
                    ? h.div([h.Class("panel opts")], moonOptions(h, o, (label, values, current, key, fmt) => seg(h, label, values, current, opt(key), fmt)))
                    : game.id === "familygame"
                      ? h.div(
                          [h.Class("panel opts")],
                          [seg(h, "Read answers aloud", [true, false], o.readAloud, opt("readAloud"), yesNo), seg(h, "Picture answers", [true, false], o.pictures, opt("pictures"), yesNo)],
                        )
                      : game.id === "trivia"
                        ? triviaOptions(h, o, opt)
                        : null,
            ],
          ),
          h.div(
            [h.Class("lobby-go")],
            [
              h.span([], []),
              btn(h, "go xl", Message.ClickedStart(), r.players.length < minPlayers(game.id) ? `Need ${minPlayers(game.id)} players` : `Start ${game.title}`, "play", r.players.length < minPlayers(game.id)),
            ],
          ),
        ],
      ),
    ],
  );
};

const minPlayers = (id: string) => (id === "familygame" ? 3 : 2);

const menuView = (m: Model, h: H, s: P.State): Html => {
  const p = s.room.players.find((x) => x.id === m.menuPid);
  if (!p) return null;
  return h.div(
    [h.Class("scrim")],
    [
      h.div([h.Class("scrim-bg"), h.OnClick(Message.ClosedPlayerMenu())], []),
      h.div(
        [h.Class("panel sheet-menu in"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel(p.name)],
        [
          h.div([h.Class("who")], [h.span([h.Class("av"), h.Style({ "--team": teamOf(s.room, p.team).color })], [p.avatar]), h.h2([], [p.name])]),
          ...s.room.teams.map((t, i) =>
            i === p.team
              ? null
              : h.button(
                  [h.Class("btn sm block team-btn"), h.Type("button"), h.Style({ "--p": t.color, "--pd": `color-mix(in srgb, ${t.color} 70%, #000)` }), h.OnClick(R({ a: "movePlayer", pid: p.id, team: i }))],
                  [icon(h, "swap"), `Move to ${t.emoji} ${t.name}`],
                ),
          ),
          p.vip ? null : btn(h, "plain sm block", R({ a: "setVip", pid: p.id }), "Make helper", "star"),
          btn(h, "stop sm block", R({ a: "kick", pid: p.id }), "Remove", "x"),
          btn(h, "ghost-ink sm block", Message.ClosedPlayerMenu(), "Close"),
        ],
      ),
    ],
  );
};

const giverTag = (h: H, room: P.RoomView, g: P.NameGameView, cls = ""): Html => {
  const p = room.players.find((x) => x.id === g.giver);
  const t = teamOf(room, g.teamTurn);
  return h.div(
    [h.Class(`giver-tag ${cls}`), h.Style({ "--team": t.color })],
    [
      h.span([h.Class("av")], [p?.avatar ?? "?"]),
      h.div([], [h.b([], [p?.name ?? "Someone"]), h.small([], [`${t.emoji} ${t.name}`, p && !p.connected ? " · phone asleep" : ""])]),
    ],
  );
};

export const stage = (h: H, room: P.RoomView, g: { readonly totals: ReadonlyArray<number>; readonly teamTurn: number }, center: Html[], highlight: boolean): Html => {
  const ids = room.teams.map((_, i) => i).filter((i) => i < g.totals.length);
  const len = Math.max(20, Math.ceil((Math.max(...g.totals) + 1) / 20) * 20); // full rows of 20
  return h.div(
    [h.Class("stage")],
    [
      h.div([h.Class("board")], ids.map((i) => pile(h, room, g, i, highlight && g.teamTurn === i, len))),
      h.div([h.Class("stage-center")], center),
    ],
  );
};

const slips = (h: H, got: P.NameGameView["turnGot"]): Html =>
  got.length
    ? h.div(
        [h.Class("slips")],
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

const tvGame = (m: Model, h: H, s: P.State, g: P.NameGameView): [Html, Html[], string] => {
  const r = s.room;
  const giver = r.players.find((x) => x.id === g.giver);
  const leftover = g.turnMs < g.opts.turnSeconds * 1000;
  switch (g.phase) {
    case "submit": {
      const done = r.players.filter((p) => (g.submittedBy[p.id] ?? 0) >= g.opts.namesPerPlayer).length;
      return [
        h.div(
          [h.Class("fill")],
          [
            h.h1([h.Class("headline")], ["Fill the hat!"]),
            h.p([h.Class("subline")], [`Everyone: put ${plural(g.opts.namesPerPlayer, "name")} in the hat on your phone.`]),
            hat(h, g.totalCards, "min(30vh, 300px)", "big"),
            h.div(
              [h.Class("progress")],
              r.players.map((p) => {
                const n = g.submittedBy[p.id] ?? 0;
                const full = n >= g.opts.namesPerPlayer;
                return h.div(
                  [h.Class(`p ${p.connected ? "" : "asleep"}`), h.Style({ "--team": teamOf(r, p.team).color })],
                  [
                    h.span([h.Class("av")], [p.avatar, n ? h.span([h.Class(`done ${full ? "" : "part"}`)], [full ? icon(h, "check") : String(n)]) : null]),
                    p.name,
                  ],
                );
              }),
            ),
            h.p([h.Class("subline")], [`${done} of ${r.players.length} done`]),
          ],
        ),
        [btn(h, "plain", G({ a: "fillRandom" }), "Fill the rest with pictures", "dice"), btn(h, "go", G({ a: "beginPlay" }), "Start playing", "play")],
        "Little ones can tap Surprise me for a picture card.",
      ];
    }
    case "ready":
      return [
        stage(h, r, g, [
          giverTag(h, r, g, "big in"),
          h.div([h.Class("ready-row")], [hat(h, g.hatCount, "min(22vh, 210px)"), rule(h, g, g.round, "big")]),
          h.p([h.Class("subline")], [
            giver && !giver.connected ? "Their phone is asleep. Wake it up, or skip them." : "Press START on your phone when you're ready!",
            leftover ? ` ${Math.ceil(g.turnMs / 1000)} seconds left over.` : "",
          ]),
        ], true),
        [btn(h, "plain", G({ a: "skipGiver" }), "Skip player", "skip"), btn(h, "go", G({ a: "startTurn" }), "Start turn", "play")],
        "",
      ];
    case "turn":
      return [
        stage(h, r, g, [
          giverTag(h, r, g),
          h.div([h.Class("turn-row")], [pie(h, g, m.now, "big"), h.div([h.Class("turn-side")], [hat(h, g.hatCount, "min(20vh, 190px)"), rule(h, g, g.round, "big")])]),
        ], true),
        [
          btn(h, "plain", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
          btn(h, "stop", G({ a: "endTurn" }), "End turn", "stop"),
        ],
        "",
      ];
    case "turnEnd":
      return [
        stage(h, r, g, [
          h.h1([h.Class("headline")], [g.lastEnd === "host" ? "Turn over" : "Time's up!"]),
          h.p([h.Class("subline")], [`${giver?.name ?? "They"} got ${g.turnGot.length}`]),
          slips(h, g.turnGot),
          hat(h, g.hatCount, "min(18vh, 170px)"),
        ], false),
        [btn(h, "go", G({ a: "nextTurn" }), "Next player", "play")],
        "",
      ];
    case "roundEnd":
      return [
        stage(h, r, g, [
          h.h1([h.Class("headline")], [`Round ${g.round + 1} done!`]),
          slips(h, g.turnGot),
          h.p([h.Class("subline")], ["Same names, new rule:"]),
          rule(h, g, g.round + 1, "big in"),
        ], false),
        [btn(h, "go", G({ a: "nextRound" }), `Start round ${g.round + 2}`, "play")],
        "All the names go back in the hat.",
      ];
    case "gameOver": {
      const max = Math.max(...g.totals);
      const winners = g.totals.flatMap((v, i) => (v === max ? [i] : []));
      const w = teamOf(r, winners[0] ?? null);
      return [
        h.div([h.Class("over")], [
          confetti(h, r),
          stage(h, r, g, [
            h.div(
              [h.Class("panel winner in"), h.Style({ "--team": winners.length > 1 ? "#ff5fa2" : w.color })],
              [h.div([h.Class("big")], [winners.length > 1 ? "🤝" : w.emoji]), h.h1([], [winners.length > 1 ? "It's a tie!" : `${w.name} win!`])],
            ),
            h.p([h.Class("subline")], [g.scores.map((sc, i) => `Round ${i + 1}: ${sc.join("–")}`).join("  ·  ")]),
          ], false),
        ]),
        [btn(h, "go", G({ a: "playAgain" }), "Play again, same hat", "undo")],
        "",
      ];
    }
  }
};

// ---------- PHONE ----------

const phoneView = (m: Model, h: H, s: P.State, me: P.PlayerView): Html => {
  const t = teamOf(s.room, me.team);
  const g = s.game;
  const [main, foot] =
    !s.room.gameId || !g
      ? phoneLobby(m, h, s, me)
      : g.kind === "thinkingcap"
        ? phoneCap(m, h, s, me, g)
        : g.kind === "moonlight"
          ? phoneMoonlight(m.now, h, s, g)
          : g.kind === "familygame"
            ? Family.phone(h, s, me, g, m.slipInput, (value) => Message.ChangedSlip({ value }), Message.SubmittedSlip())
            : g.kind === "trivia"
              ? phoneTrivia(m, h, s, me, g)
              : phoneGame(m, h, s, me, g);
  return h.div(
    [h.Class("phone-ground"), h.Style({ "--team": t.color })],
    [
      h.div(
        [h.Class("phone")],
        [
          h.div([h.Class("phone-top")], [tag(h, me, s.room), g?.kind === "familygame" ? null : h.span([h.Class("teamchip")], [h.span([], [t.emoji]), t.name])]),
          h.div([h.Class("phone-main")], main),
          h.div([h.Class("phone-foot")], [...foot, s.controller && s.role === "player" ? helperBox(m, h, s, g) : null]),
        ],
      ),
    ],
  );
};

export const say = (h: H, big: string, small?: string, size: "h1" | "h2" = "h2"): Html =>
  h.div([h.Class("say")], [h[size]([], [big]), small ? h.p([], [small]) : null]);

const phoneLobby = (m: Model, h: H, s: P.State, me: P.PlayerView): [Html[], Html[]] => [
  [h.div([h.Class("big-pic in")], [me.avatar]), say(h, "You're in!", "Look at the big screen.", "h1"), h.p([h.Class("count-note")], [`${plural(s.room.players.length, "player")} here`])],
  [btn(h, "plain block", R({ a: "movePlayer", pid: me.id, team: ((me.team ?? 0) + 1) % s.room.teamCount }), "Switch team", "swap")],
];

const helperBox = (m: Model, h: H, s: P.State, g: P.GameView | null): Html => {
  const b: Html[] = [];
  if (g?.kind === "thinkingcap") b.push(...helperCap(m, h, g));
  else if (g?.kind === "moonlight") b.push(...helperMoonlight(h, g, m.armed));
  else if (g?.kind === "familygame") b.push(...Family.helper(h, g, m.armed));
  else if (g?.kind === "trivia") b.push(...triviaHelper(m, h, g));
  else if (!g) b.push(btn(h, "go sm", Message.ClickedStart(), "Start the game", "play", s.room.players.length < 2));
  else
    switch (g.phase) {
      case "submit": b.push(btn(h, "plain sm", G({ a: "fillRandom" }), "Fill rest", "dice"), btn(h, "go sm", G({ a: "beginPlay" }), "Start playing", "play")); break;
      case "ready": b.push(btn(h, "plain sm", G({ a: "skipGiver" }), "Skip player", "skip"), g.isGiver ? null : btn(h, "go sm", G({ a: "startTurn" }), "Start turn", "play")); break;
      case "turn":
        b.push(
          btn(h, "plain sm", G({ a: "pause" }), g.pausedLeft !== null ? "Resume" : "Pause", g.pausedLeft !== null ? "play" : "pause"),
          h.button([h.Class("btn stop sm"), h.Type("button"), h.OnClick(confirm("endTurn", gameAct({ a: "endTurn" })))], [icon(h, "stop"), m.armed === "endTurn" ? "Tap again" : "End turn"]),
        );
        break;
      case "turnEnd": if (!g.isGiver) b.push(btn(h, "go sm", G({ a: "nextTurn" }), "Next player", "play")); break;
      case "roundEnd": b.push(btn(h, "go sm", G({ a: "nextRound" }), "Next round", "play")); break;
      case "gameOver":
        b.push(
          btn(h, "go sm", G({ a: "playAgain" }), "Play again", "undo"),
          h.button([h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))], [icon(h, "door"), m.armed === "endGame" ? "Tap again" : "Lobby"]),
        );
        break;
    }
  const shown = b.filter((x) => x !== null);
  if (!shown.length) return null;
  return h.div([h.Class("helper")], [h.span([h.Class("lbl")], [icon(h, "star"), "You're the helper"]), ...shown]);
};

const phoneGame = (m: Model, h: H, s: P.State, me: P.PlayerView, g: P.NameGameView): [Html[], Html[]] => {
  const r = s.room;
  const giver = r.players.find((x) => x.id === g.giver);
  const turnTeam = teamOf(r, g.teamTurn);
  const guessing = me.team === g.teamTurn;
  const teamPill = h.span([h.Class("pill"), h.Style({ "--team": turnTeam.color })], [h.span([], [turnTeam.emoji]), turnTeam.name]);
  switch (g.phase) {
    case "submit": {
      const need = g.opts.namesPerPlayer - g.myCards.length;
      const mine = g.myCards.length
        ? h.div(
            [h.Class("myslips")],
            g.myCards.map((c) =>
              h.button([h.Class("slip"), h.Type("button"), h.OnClick(G({ a: "unsubmit", id: c.id })), h.AriaLabel(`Take back ${c.text}`)], [c.emoji ?? "", c.text, h.span([h.Class("x")], [icon(h, "x")])]),
            ),
          )
        : null;
      if (need <= 0) return [[hat(h, g.totalCards, "min(52vw, 230px)", "in"), say(h, "All done!", "Waiting for everyone else…"), mine], []];
      return [
        [hat(h, null, "min(34vw, 150px)"), say(h, `Put ${plural(need, "name")} in the hat`, "A person, an animal, a character… anything!")],
        [
          h.form(
            [h.Class("slip-form"), h.OnSubmit(Message.SubmittedSlip())],
            [
              h.input([
                h.Id("slip"), h.Class("field"), h.Value(m.slipInput), h.OnInput((value) => Message.ChangedSlip({ value })),
                h.Placeholder("Type a name"), h.Maxlength(40), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("A name for the hat"),
              ]),
              h.button([h.Class("btn go block"), h.Type("submit"), h.Disabled(!m.slipInput.trim())], [icon(h, "plus"), "Into the hat"]),
            ],
          ),
          btn(h, "plain block", G({ a: "submit", random: true }), "Surprise me", "dice"),
          mine,
        ],
      ];
    }
    case "ready":
      if (g.isGiver)
        return [
          [say(h, "Your turn!", `Your team guesses. You get ${Math.ceil(g.turnMs / 1000)} seconds.`, "h1"), rule(h, g)],
          [btn(h, "go xxl block", G({ a: "startTurn" }), "Start", "play")],
        ];
      return [[h.div([h.Class("big-pic"), h.Style({ "--team": turnTeam.color })], [giver?.avatar ?? "?"]), say(h, `${giver?.name ?? "Someone"} is up next`, guessing ? "Get ready to guess!" : "Get ready to watch."), h.div([h.Class("center-row")], [teamPill]), rule(h, g)], []];
    case "turn":
      if (g.isGiver) {
        const c = g.card;
        return [
          [
            h.div([h.Class("turn-bar")], [pie(h, g, m.now), rule(h, g)]),
            h.div(
              [h.Class("hat-lip")],
              [
                c
                  ? h.div([h.Key(c.id), h.Class("secret pulled")], [c.emoji ? h.div([h.Class("pic")], [c.emoji]) : null, h.div([h.Class("word")], [c.text])])
                  : h.div([h.Class("secret")], [h.div([h.Class("word")], ["…"])]),
              ],
            ),
            g.pausedLeft !== null ? h.p([h.Class("count-note")], ["Paused"]) : null,
          ],
          [
            btn(h, "go xxl block", G({ a: "got", card: c?.id ?? "" }), "Got it!", "check", !c || g.pausedLeft !== null),
            h.div([h.Class("row2")], [
              g.opts.skips ? btn(h, "plain", G({ a: "skip", card: c?.id ?? "" }), "Skip", "skip", !g.canSkip) : null,
              btn(h, "plain", G({ a: "undo" }), "Oops", "undo", g.turnGotCount === 0),
            ]),
          ],
        ];
      }
      if (guessing)
        return [[say(h, "Guess!", `Shout out what ${giver?.name ?? "they"} ${g.round === 2 ? "acts out" : "says"}!`, "h1"), pie(h, g, m.now, "watch-pie"), rule(h, g)], []];
      return [[say(h, "Shh… just watch", undefined, "h1"), h.div([h.Class("center-row")], [teamPill]), pie(h, g, m.now, "watch-pie")], []];
    case "turnEnd":
      return [
        [say(h, "Time's up!", `${giver?.name ?? "They"} got ${g.turnGot.length}`, "h1"), g.isGiver ? slips(h, g.turnGot) : h.p([h.Class("count-note")], ["Look at the big screen"])],
        g.isGiver ? [btn(h, "go xl block", G({ a: "nextTurn" }), "Done", "check")] : [],
      ];
    case "roundEnd":
      return [[say(h, `Round ${g.round + 1} done!`, "Same names, new rule:", "h1"), rule(h, g, g.round + 1)], []];
    case "gameOver": {
      const max = Math.max(...g.totals);
      const won = me.team !== null && g.totals[me.team] === max;
      return [[h.div([h.Class("big-pic in")], [won ? "🏆" : "👏"]), say(h, won ? "Your team won!" : "Good game!", `${teamOf(r, me.team).name}: ${me.team !== null ? (g.totals[me.team] ?? 0) : 0}`, "h1")], []];
    }
  }
};
