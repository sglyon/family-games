// Views: landing, join, TV host screen, phone controller.
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import qrcode from "qrcode-generator";
import { AVATARS } from "../../src/deck";
import type * as P from "../../src/protocol";
import { uiFor, uiForId } from "./games";
import { Message, R, confirm, roomAct, type Model } from "./main";
import { albumOverlay, drawingsPage } from "./drawings";
import { albumBtn } from "./games/doodle/view";
import { rulesBtn, rulesOverlay, rulesPage, teachView, type HelperTv } from "./howto";
import { backButton, btn, hat, icon, plural, say, seg, tag, teamOf } from "./ui";
import type { GameUi } from "./games/types";
import { isNative } from "./native";

/** The iOS app (no browser chrome) gets its own way out of a room. */
const leaveBtn = (h: H): Html => (isNative() ? backButton(h, "Leave the room", { msg: Message.ClickedLeave() }, true) : null);
/** The system share sheet, where there is one (the iOS app, phones, Safari). */
const inviteBtn = (h: H, cls: string): Html =>
  isNative() || (typeof navigator !== "undefined" && "share" in navigator) ? btn(h, cls, Message.ClickedInvite(), "Invite", "share") : null;
import { guestPanel, seatBar, seatNudge } from "./guests";

type H = HtmlBuilder<Message>;

export const view = (m: Model, h: H): Document => {
  const body = (() => {
    if (m.conn._tag === "Fatal") return fatalView(h, m.conn.msg);
    switch (m.route._tag) {
      case "Landing": return m.tvApp ? tvLandingView(m, h) : landingView(m, h);
      case "Rules": return rulesPage(h, m.route.id);
      case "Drawings": return drawingsPage(m, h, m.route.id);
      case "Host": return m.server ? tvView(m, h, m.server) : waitingView(h);
      case "Player":
        if (m.server?.me) return phoneView(m, h, m.server, m.server.me);
        return m.conn._tag === "Idle" ? joinView(m, h, m.route.code) : waitingView(h);
    }
  })();
  const offline = m.server !== null && (m.conn._tag === "Waiting" || m.conn._tag === "Connecting");
  return {
    title: m.route._tag === "Landing" ? "Game Night" : m.route._tag === "Rules" ? "How to play · Game Night" : m.route._tag === "Drawings" ? "Old drawings · Game Night" : `Game Night · ${m.route.code}`,
    body: h.div(
      [h.Class("root")],
      [
        body,
        offline ? h.div([h.Class("conn"), h.Role("status")], [icon(h, "moon"), "Reconnecting…"]) : null,
        m.pwa.update && !offline
          ? h.button([h.Class("update-pill"), h.Type("button"), h.OnClick(Message.ClickedUpdate())], [icon(h, "star"), "New version! Tap to refresh"])
          : null,
        albumOverlay(m, h),
        m.teach ? teachView(h, m.teach) : rulesOverlay(h, m.rules, helperTv(m, h)),
        m.toast ? h.div([h.Key(`toast-${m.toastId}`), h.Class("toast in"), h.Role("status")], [m.toast]) : null,
      ],
    ),
  };
};

/** On the helper's phone, a rules sheet can play its walkthrough (or itself) on the TV. */
const helperTv = (m: Model, h: H): HelperTv | null =>
  m.route._tag === "Player" && m.server?.controller && m.server.role === "player"
    ? { teach: (id) => Message.SentToTv({ cmd: "teach", id }), show: (id) => Message.SentToTv({ cmd: "rules", id }), note: tvSoundNote(h, m.server) }
    : null;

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

/** The Apple TV app's first screen: everything reachable with the remote, nothing that needs a phone. */
const tvLandingView = (m: Model, h: H): Html =>
  h.div([h.Class("landing tv-landing")], [
    h.div([h.Class("landing-in")], [
      h.div([h.Class("brand-mark")], [hat(h, null, "190px", "bob"), h.h1([], ["Game Night"])]),
      m.lastRoom ? btn(h, "go block", Message.ClickedLastRoom(), `Back to room ${m.lastRoom}`, "play") : null,
      btn(h, `${m.lastRoom ? "plain" : "go"} block`, Message.ClickedHost(), "Start a new room", "tv"),
      h.a([h.Class("btn plain sm block"), h.Href("/rules")], [icon(h, "book"), "How to play"]),
      h.form([h.Class("panel joinbox"), h.OnSubmit(Message.ClickedJoinAsTv())], [
        h.label([h.For("code")], ["Watching another house's game?"]),
        h.input([
          h.Id("code"), h.Class("field code-field"), h.Value(m.codeInput), h.OnInput((value) => Message.ChangedCode({ value })),
          h.Placeholder("CODE"), h.Maxlength(4), h.Autocomplete("off"), h.Spellcheck(false), h.AriaLabel("Room code"),
        ]),
        btn(h, "plain sm block", Message.ClickedJoinAsTv(), "Join as a second TV", "tv"),
      ]),
    ]),
  ]);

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
              h.label([h.For("code")], ["Join a game 🎲"]),
              h.input([
                h.Id("code"), h.Class("field code-field"), h.Value(m.codeInput), h.OnInput((value) => Message.ChangedCode({ value })),
                h.Placeholder("CODE"), h.Maxlength(4), h.Autocomplete("off"), h.Autocapitalize("characters"), h.Spellcheck(false), h.EnterKeyHint("go"),
              ]),
              h.button([h.Class("btn go block"), h.Type("submit")], [icon(h, "play"), "Join"]),
              h.button([h.Class("btn ghost-ink sm block"), h.Type("button"), h.OnClick(Message.ClickedJoinAsTv())], [icon(h, "tv"), "Join as a second TV"]),
            ],
          ),
          btn(h, "plain block in2", Message.ClickedHost(), "Host on this screen", "tv"),
          installHint(m, h),
          h.a([h.Class("btn ghost-ink sm block in2"), h.Href("/rules")], [icon(h, "book"), "How to play"]),
          h.a([h.Class("btn ghost-ink sm block in2"), h.Href("/drawings")], [icon(h, "pencil"), "Old drawings"]),
        ],
      ),
    ],
  );

const avatarPicker = (h: H, picked: string, pick: (avatar: string) => Message, label: string): Html =>
  h.div(
    [h.Class("avatars"), h.Role("radiogroup"), h.AriaLabel(label)],
    AVATARS.map((a) =>
      h.button([h.Type("button"), h.Class(a === picked ? "on" : ""), h.Role("radio"), h.AriaChecked(a === picked), h.OnClick(pick(a))], [a]),
    ),
  );

const joinView = (m: Model, h: H, code: string): Html =>
  h.div(
    [h.Class("phone-ground")],
    [
      h.form(
        [h.Class("phone"), h.OnSubmit(Message.SubmittedJoin())],
        [
          h.div([h.Class("phone-top")], [isNative() ? backButton(h, "Back to Game Night", { href: "/" }, true) : null, h.span([h.Class("teamchip")], ["Room"]), codeLetters(h, code)]),
          h.div(
            [h.Class("phone-main")],
            [
              h.div([h.Class("big-pic in")], [m.joinAvatar]),
              h.input([
                h.Id("name"), h.Class("field"), h.Value(m.joinName), h.OnInput((value) => Message.ChangedName({ value })),
                h.Placeholder("Your name"), h.Maxlength(16), h.Autocomplete("nickname"), h.EnterKeyHint("go"), h.AriaLabel("Your name"),
              ]),
              avatarPicker(h, m.joinAvatar, (avatar) => Message.PickedAvatar({ avatar }), "Pick your animal"),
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
  return h.div([h.Key("qr"), h.Class("qr"), h.InnerHTML(q.createSvgTag({ cellSize: 6, margin: 0, scalable: true })), h.AriaLabel(`QR code for ${url}`)], []);
};

const tvView = (m: Model, h: H, s: P.State): Html => {
  if (m.route._tag === "Host" && m.route.screen) return screenView(m, h, s);
  const r = s.room;
  const g = s.game;
  const inGame = r.gameId !== null && g !== null;
  const [main, controls, hint] = inGame ? uiFor(g).tv(m, h, s, g) : [tvLobby(m, h, s), [...lobbyHowTo(m, h, s), startBtn(m, h, s)], "Tap a player to move or remove them."];
  return h.div(
    [h.Class("tv-screen")],
    [
      h.div(
        [h.Class("tv-top")],
        [
          leaveBtn(h),
          h.div([h.Class("tv-brand")], [hat(h, null, "56px"), "Game Night"]),
          secondTvChip(m, h, r, inGame),
          inGame ? h.div([h.Class("tv-join")], [h.span([], ["Join at ", h.b([], [m.host])]), codeLetters(h, r.code)]) : musicPanel(m, h),
        ],
      ),
      h.div([h.Class("tv-main")], [main]),
      h.div(
        [h.Class("tv-foot")],
        [
          h.span([h.Class("hint")], [hint]),
          h.span([h.Class("spacer")], []),
          ...controls,
          // the lobby shows every player already; the Apple TV app also leaves the room from here
          inGame || m.tvApp ? peopleBtn(h, m.tvApp && !inGame ? "Menu" : "Players", "ghost sm") : null,
          inGame && r.gameId ? rulesBtn(h, r.gameId, "ghost sm", "Rules") : null,
          inGame ? musicToggle(m, h, "btn ghost sm tv-mute") : null,
          inGame
            ? h.button(
                [h.Class("btn ghost sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))],
                [icon(h, "door"), m.armed === "endGame" ? "Tap again to quit" : "Quit game"],
              )
            : null,
        ],
      ),
      peopleView(m, h, s),
      menuView(m, h, s),
      shelfView(m, h, s),
    ],
  );
};

/** The TV's top bar: in the lobby, where another house's TV joins; then how many are watching. */
const secondTvChip = (m: Model, h: H, r: P.RoomView, inGame: boolean): Html =>
  r.screens || !inGame
    ? h.span([h.Class("tv-screens")], [
        icon(h, "tv"),
        r.screens ? h.b([], [`+${r.screens}`]) : null,
        inGame ? null : h.span([], [r.screens ? "watching · another TV joins at " : "Another house? Their TV joins at ", h.b([], [`${m.host}/tv/${r.code}`])]),
      ])
    : null;

/** A second TV, in another house on a video call: the TV's own picture, with nothing to press but
 *  its own sound. The ⭐ helper's phone (in either house) runs the game. */
const screenView = (m: Model, h: H, s: P.State): Html => {
  const r = s.room;
  const g = s.game;
  const inGame = r.gameId !== null && g !== null;
  const main = inGame ? uiFor(g).tv(m, h, s, g)[0] : tvLobby(m, h, s);
  return h.div(
    [h.Class("tv-screen tv-second")],
    [
      h.div(
        [h.Class("tv-top")],
        [
          leaveBtn(h),
          h.div([h.Class("tv-brand")], [hat(h, null, "56px"), "Game Night"]),
          inGame ? h.div([h.Class("tv-join")], [h.span([], ["Join at ", h.b([], [m.host])]), codeLetters(h, r.code)]) : musicPanel(m, h),
        ],
      ),
      // the TV's buttons show (so both houses see the same screen) but do nothing here
      h.div([h.Class("tv-main"), h.Inert(true)], [main]),
      h.div(
        [h.Class("tv-foot")],
        [
          h.span([h.Class("hint")], [
            r.hostConnected ? "Second screen. The ⭐ helper's phone runs the game." : "Second screen. Waiting for the main TV to come back…",
          ]),
          h.span([h.Class("spacer")], []),
          inGame ? musicToggle(m, h, "btn ghost sm tv-mute") : null,
        ],
      ),
    ],
  );
};

// ---------- TV music controls ----------

const musicToggle = (m: Model, h: H, cls: string): Html => {
  const off = m.music.muted || m.music.level === 0;
  return h.button(
    [h.Class(`${cls} ${off ? "off" : ""}`), h.Type("button"), h.AriaPressed(String(!off)), h.AriaLabel(off ? "Turn sound on" : "Turn sound off"), h.OnClick(Message.ClickedMusicToggle())],
    [icon(h, off ? "mute" : "note"), cls.includes("tv-mute") ? (off ? "Sound off" : "Sound on") : null],
  );
};

/** Lobby: mute and volume. Until Safari lets sound out, a nudge to tap. */
const musicPanel = (m: Model, h: H): Html =>
  h.div(
    [h.Class("tv-music")],
    [
      !m.audioOn && !m.music.muted ? h.span([h.Class("tv-music-hint")], ["Tap anywhere for music"]) : null,
      // one switch for the TV's music and sound effects (the narrator keeps talking)
      musicToggle(m, h, "tv-music-btn"),
      h.input([
        h.Class("tv-music-vol"), h.Type("range"), h.Min("0"), h.Max("100"), h.Step("5"), h.AriaLabel("Music volume"),
        h.Value(String(Math.round((m.music.muted ? 0 : m.music.level) * 100))),
        h.OnInput((v) => Message.ChangedMusicLevel({ level: Number(v) / 100 })),
      ]),
    ],
  );

/** The lobby's picked game (the room keeps it, so the TV and the helper agree) and its options. */
const picked = (s: P.State) => {
  const game = s.room.games.find((x) => x.id === s.room.pick.game) ?? s.room.games[0];
  return { game, opts: { ...game.defaultOpts, ...(game.id === s.room.pick.game ? s.room.pick.opts : {}) } };
};

/** How to play the picked game: the sheet, or the narrated lesson. */
const lobbyHowTo = (_m: Model, h: H, s: P.State): Html[] => {
  const { game } = picked(s);
  return [rulesBtn(h, game.id, "plain sm"), btn(h, "plain sm", Message.ClickedTeach({ id: game.id }), "Teach me", "play")];
};

const startBtn = (_m: Model, h: H, s: P.State, cls = "go xl"): Html => {
  const { game } = picked(s);
  const few = s.room.players.length < game.minPlayers;
  return btn(h, cls, Message.ClickedStart(), few ? `Need ${game.minPlayers} players` : `Start ${game.title}`, "play", few);
};

/** The picked game, as the button that opens the shelf. The TV has room for the blurb in it. */
const pickBtn = (h: H, s: P.State, blurb = false): Html => {
  const { game } = picked(s);
  return h.button([h.Class("pick-btn"), h.Type("button"), h.AriaHasPopup("dialog"), h.OnClick(Message.OpenedGames())], [
    uiForId(game.id)?.piece(h, "46px") ?? null,
    h.span([h.Class("pick-t")], [h.b([], [game.title]), blurb ? h.span([], [game.blurb]) : null]),
    h.span([h.Class("pick-more")], ["Change game"]),
  ]);
};

/** Every game, over the lobby. It opens only to pick, so however many games there are they never
 *  crowd the players out. */
const shelfView = (m: Model, h: H, s: P.State): Html => {
  if (!m.gamesOpen || s.room.gameId) return null;
  const { game } = picked(s);
  return h.div([h.Class("scrim shelf-scrim")], [
    h.div([h.Class("scrim-bg"), h.OnClick(Message.ClosedGames())], []),
    h.div([h.Class("panel shelf in"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel("Games")], [
      h.div([h.Class("shelf-head")], [
        h.h2([], ["Pick a game"]),
        h.button([h.Class("x"), h.Type("button"), h.AriaLabel("Close the game list"), h.OnClick(Message.ClosedGames())], [icon(h, "x")]),
      ]),
      h.div(
        [h.Class("game-cards"), h.Role("radiogroup"), h.AriaLabel("Pick a game")],
        s.room.games.map((x) => {
          const on = x.id === game.id;
          return h.button(
            [h.Type("button"), h.Class(`panel game-card ${on ? "on" : ""}`), h.Role("radio"), h.AriaChecked(on), h.OnClick(Message.PickedGame({ id: x.id }))],
            [uiForId(x.id)?.piece(h, "46px") ?? null, h.b([], [x.title])],
          );
        }),
      ),
    ]),
  ]);
};

/** The picked game's options. */
const optsPanel = (h: H, s: P.State, cls = ""): Html => {
  const { game, opts } = picked(s);
  const ui = uiForId(game.id);
  const opt = (key: string) => (v: P.Opts[string]) => Message.SetOpt({ key, value: v });
  const n = s.room.players.length;
  const note = n >= game.minPlayers ? ui?.lobbyNote?.(opts, n) : null;
  return h.div([h.Class(`opts ${cls}`)], ui ? [...ui.lobbyOpts(h, opts, opt), note ? h.p([h.Class("opt-note"), h.Role("status")], [note]) : null] : []);
};

/** Does everyone play alone, with these options? */
const playsAlone = (ui: Pick<GameUi<P.GameView>, "teamless"> | undefined, opts: P.Opts): boolean =>
  typeof ui?.teamless === "function" ? ui.teamless(opts) : ui?.teamless === true;

/** Everyone here shows at once: columns by how wide a sheet is, then the CSS sizes the names so
 *  this many rows fill it. */
export const rosterGrid = (sheets: number, most: number): { cols: number; rows: number } => {
  const [few, lots] = sheets === 1 ? [4, 5] : sheets === 2 ? [2, 3] : sheets === 3 ? [1, 2] : [1, 1];
  const cols = most > few * 4 ? lots : few;
  return { cols, rows: Math.max(1, Math.ceil(most / cols)) };
};

const tvLobby = (m: Model, h: H, s: P.State): Html => {
  const r = s.room;
  const { game, opts } = picked(s);
  const teamless = playsAlone(uiForId(game.id), opts);
  const sheets: ReadonlyArray<{ color: string | null; emoji: string; name: string; players: ReadonlyArray<P.PlayerView> }> = teamless
    ? [{ color: null, emoji: game.emoji, name: "Everyone plays alone", players: r.players }]
    : r.teams.map((t, i) => ({ ...t, players: r.players.filter((p) => p.team === i) }));
  const { cols, rows } = rosterGrid(sheets.length, Math.max(...sheets.map((t) => t.players.length)));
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
          inviteBtn(h, "plain sm"),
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
          h.div(
            // a long single column splits in two on a short screen
            [h.Class(`teams ${cols === 1 && rows > 4 ? "long" : ""}`), h.Style({ "--n": String(sheets.length), "--cols": String(cols), "--rows": String(rows), "--half": String(Math.ceil(rows / 2)) })],
            sheets.map((t) =>
              h.div([h.Class(`panel team-sheet ${teamless ? "moon-sheet" : ""}`), h.Style(t.color ? { "--team": t.color } : {})], [
                h.h3([], [h.span([h.Class("badge")], [t.emoji]), t.name, h.small([], [String(t.players.length)])]),
                h.div([h.Class("roster")], [
                  t.players.length
                    ? h.div([h.Class("tags")], t.players.map((p) => tag(h, p, r, [h.OnClick(Message.OpenedPlayerMenu({ pid: p.id }))], "button")))
                    : h.p([h.Class("empty")], ["Nobody yet"]),
                ]),
              ]),
            ),
          ),
          h.div([h.Class("panel game-pick")], [pickBtn(h, s, true), optsPanel(h, s)]),
        ],
      ),
    ],
  );
};

const peopleBtn = (h: H, label: string, cls: string): Html => btn(h, `${cls} tv-people`, Message.OpenedPeople(), label, "person");

/** "Players", over a running game: tap whoever has to go home (or switch teams). The Apple TV app
 *  opens it with the remote's back button, so there it also holds the way out of the room. */
const peopleView = (m: Model, h: H, s: P.State): Html =>
  !m.people
    ? null
    : h.div([h.Class("scrim")], [
        h.div([h.Class("scrim-bg"), h.OnClick(Message.ClosedPeople())], []),
        h.div([h.Class("panel sheet-menu people in"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel("Players")], [
          h.h2([], [`Players in ${s.room.code}`]),
          h.p([h.Class("helper-note")], [s.room.players.length ? "Pick anyone who has to leave, or to switch teams." : "Nobody's here yet."]),
          h.div([h.Class("tags")], s.room.players.map((p) => tag(h, p, s.room, [h.OnClick(Message.OpenedPlayerMenu({ pid: p.id }))], "button"))),
          btn(h, "go sm block", Message.ClosedPeople(), s.game ? "Back to the game" : "Back", "play"),
          m.tvApp ? btn(h, "ghost-ink sm block", Message.ClickedHome(), "Leave this room", "door") : null,
        ]),
      ]);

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
          p.vip || p.guestOf ? null : btn(h, "plain sm block", R({ a: "setVip", pid: p.id }), "Make helper", "star"),
          // mid-game a slip would cost someone their place, so it takes a second tap
          s.game
            ? btn(h, "stop sm block", confirm(`kick:${p.id}`, roomAct({ a: "kick", pid: p.id })), m.armed === `kick:${p.id}` ? "Tap again to remove" : "Remove", "x")
            : btn(h, "stop sm block", R({ a: "kick", pid: p.id }), "Remove", "x"),
          btn(h, "ghost-ink sm block", Message.ClosedPlayerMenu(), "Close"),
        ],
      ),
    ],
  );
};

// ---------- PHONE ----------

const phoneView = (m: Model, h: H, s: P.State, me: P.PlayerView): Html => {
  const t = teamOf(s.room, me.team);
  const g = s.game;
  const inGame = !!s.room.gameId && !!g;
  const editing = m.editing && s.device?.seats.includes(m.editing.pid) ? m.editing : null;
  const [main, foot] = editing ? editView(h, s, editing) : !inGame ? phoneLobby(m, h, s, me) : uiFor(g).phone(m, h, s, me, g);
  const helps = s.controller && s.role === "player" && !editing;
  return h.div(
    // room under the TV remote bar while the TV teaches, so it never hides this phone's buttons
    [h.Class(`phone-ground ${s.controller && s.role === "player" && s.room.tv.show === "teach" ? "tv-remote-on" : ""}`), h.Style({ "--team": t.color })],
    [
      h.div(
        [h.Class("phone")],
        [
          h.div([h.Class("phone-top")], [
            leaveBtn(h),
            // tap your name to change it (or your animal), mid-game too
            tag(h, me, s.room, [h.OnClick(Message.OpenedEdit({ pid: me.id }))], "button"),
            g && playsAlone(uiFor(g), "opts" in g ? (g.opts as P.Opts) : {}) ? null : h.span([h.Class("teamchip")], [h.span([], [t.emoji]), t.name]),
            musicToggle(m, h, "phone-sound"),
            inGame && s.room.gameId ? h.button([h.Class("btn plain sm rules-q"), h.Type("button"), h.OnClick(Message.OpenedRules({ id: s.room.gameId })), h.AriaLabel("How to play")], ["?"]) : null,
          ]),
          seatBar(h, s),
          seatNudge(h, s),
          h.div([h.Class("phone-main")], [...main, helps && !inGame ? helperLobby(m, h, s) : null]),
          // in a game the helper gets one slim row at the bottom; the lobby's long game list scrolls with the page
          h.div([h.Class("phone-foot")], [...foot, helps && inGame ? helperBar(m, h, s, g) : null]),
        ],
      ),
      helps && inGame && m.helperOpen ? helperSheet(m, h, s, g) : null,
      // the helper's player menu (move, make helper, remove), the same one the TV has
      s.controller ? peopleView(m, h, s) : null,
      s.controller ? menuView(m, h, s) : null,
      s.controller ? shelfView(m, h, s) : null,
      tvRemote(h, s),
    ],
  );
};

const phoneLobby = (m: Model, h: H, s: P.State, me: P.PlayerView): [Html[], Html[]] => [
  [
    h.div([h.Class("big-pic in")], [me.avatar]),
    say(h, "You're in!", "Look at the big screen.", "h1"),
    btn(h, "plain sm edit-me", Message.OpenedEdit({ pid: me.id }), "Change name or animal", "pencil"),
    h.p([h.Class("count-note")], [`${plural(s.room.players.length, "player")} here`]),
    albumBtn(h, s.albums.at(-1), "Last game's drawings"),
    inviteBtn(h, "plain sm"),
    guestPanel(m, h, s),
    turnAlerts(m, h),
  ],
  [btn(h, "plain block", R({ a: "movePlayer", pid: me.id, team: ((me.team ?? 0) + 1) % s.room.teamCount }), "Switch team", "swap"), rulesBtn(h, "*", "ghost-ink sm block")],
];

/** Change a name and animal after joining: this phone's owner or one of its guests. */
const editView = (h: H, s: P.State, e: NonNullable<Model["editing"]>): [Html[], Html[]] => {
  const guest = e.pid !== s.device?.owner;
  const who = guest ? (s.room.players.find((p) => p.id === e.pid)?.name ?? "them") : "you";
  return [
    [
      h.form(
        [h.Class("edit-me-form"), h.OnSubmit(Message.SubmittedEdit())],
        [
          h.div([h.Class("big-pic sm in")], [e.avatar]),
          h.label([h.For("edit-name"), h.Class("lbl")], [guest ? `Change ${who}` : "Change your name or animal"]),
          h.input([
            h.Id("edit-name"), h.Class("field"), h.Value(e.name), h.OnInput((value) => Message.ChangedEditName({ value })),
            h.Placeholder(guest ? "Their name" : "Your name"), h.Maxlength(16), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Name"),
          ]),
          avatarPicker(h, e.avatar, (avatar) => Message.PickedEditAvatar({ avatar }), guest ? "Pick their animal" : "Pick your animal"),
        ],
      ),
    ],
    [
      btn(h, "go block", Message.SubmittedEdit(), e.sent ? "Saving…" : "Save", "check", !e.name.trim() || e.sent),
      btn(h, "plain block", Message.ClosedEdit(), "Never mind", "back"),
    ],
  ];
};

/** In a game the helper's controls fold into one slim row, so the game keeps the screen: a button
 *  that opens them all, and beside it only the game's own "go" button (Next, Start turn…), which
 *  someone presses every round. The CSS hides the rest of the game's buttons here. */
const helperBar = (m: Model, h: H, s: P.State, g: P.GameView): Html => {
  const ui = uiFor(g);
  const needs = ui.helperNeeds?.(g) ?? null;
  return h.div([h.Class("helper-bar")], [
    h.button(
      [h.Class(`btn plain sm helper-open ${needs ? "needs" : ""}`), h.Type("button"), h.AriaExpanded(m.helperOpen), h.OnClick(Message.OpenedHelper()), h.AriaLabel(needs ? `Helper controls: ${needs}` : "Helper controls")],
      [icon(h, "star"), needs ?? "Helper"],
    ),
    ...ui.helper(m, h, s, g).filter((x) => x !== null),
  ]);
};

/** Everything the TV's own buttons do, in a sheet over the game. */
const helperSheet = (m: Model, h: H, s: P.State, g: P.GameView): Html => {
  const own = uiFor(g).helper(m, h, s, g).filter((x) => x !== null);
  return h.div([h.Class("scrim helper-scrim")], [
    h.div([h.Class("scrim-bg"), h.OnClick(Message.ClosedHelper())], []),
    h.div([h.Class("panel helper helper-sheet"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel("Helper controls")], [
      h.div([h.Class("helper-head")], [
        h.span([h.Class("lbl")], [icon(h, "star"), "You're the helper"]),
        h.button([h.Class("x"), h.Type("button"), h.AriaLabel("Close helper controls"), h.OnClick(Message.ClosedHelper())], [icon(h, "x")]),
      ]),
      ...own,
      h.div([h.Class("helper-tv")], [
        ...tvButtons(h, s, s.room.gameId ?? g.kind),
        peopleBtn(h, "Players", "plain sm"),
        h.button(
          [h.Class("btn plain sm"), h.Type("button"), h.OnClick(confirm("endGame", roomAct({ a: "endGame" })))],
          [icon(h, "door"), m.armed === "endGame" ? "Tap again to quit" : "Quit game"],
        ),
      ]),
    ]),
  ]);
};

/** Buttons that drive the TV: how to play, Teach me (with back / next / stop while it talks), sound. */
const tvButtons = (h: H, s: P.State, id: string): Html[] => {
  const tv = s.room.tv;
  const T = (cmd: P.TvCmd) => R(cmd === "rules" || cmd === "teach" ? { a: "tv", cmd, game: id } : { a: "tv", cmd });
  const teaching = tv.show === "teach";
  const sound = tv.muted ? btn(h, "plain sm", T("unmute"), "TV sound on", "note") : btn(h, "plain sm", T("mute"), "TV sound off", "mute");
  // while it teaches, Back / Next / Stop sit in the remote bar at the bottom of the phone
  if (teaching) return [h.span([h.Class("helper-sub")], [icon(h, "tv"), "Teaching on the TV (buttons at the bottom)"]), sound, tvSoundNote(h, s)];
  return [
    h.span([h.Class("helper-sub")], [icon(h, "tv"), "On the TV"]),
    tv.show === "rules" ? btn(h, "plain sm", T("close"), "Hide rules", "x") : btn(h, "plain sm", T("rules"), "Show rules", "book"),
    btn(h, "plain sm", T("teach"), "Teach me", "talk"),
    sound,
    tvSoundNote(h, s),
  ];
};

/** The TV is in another room: say when it can't be heard, and how to fix that for good. */
export const tvSoundNote = (h: H, s: P.State): Html => {
  const tv = s.room.tv;
  if (!s.room.hostConnected) return h.p([h.Class("tv-note"), h.Role("status")], [icon(h, "tv"), "The TV isn't connected right now."]);
  if (tv.audio || tv.muted) return null;
  return h.p([h.Class("tv-note"), h.Role("status")], [
    icon(h, "mute"),
    h.span([], [
      h.b([], ["The TV can't play sound yet"]),
      ", so the walkthrough plays without talking. Click once anywhere on the TV's screen. To never need that click: in Safari on that computer, choose ",
      h.b([], ["Safari › Settings for this website › Auto-Play › Allow All Auto-Play"]),
      ", then reload the TV page.",
    ]),
  ]);
};

/** While the TV teaches a game, the helper's remote for it, pinned to the bottom of the phone. */
const tvRemote = (h: H, s: P.State): Html => {
  const tv = s.room.tv;
  if (!s.controller || s.role !== "player" || tv.show !== "teach") return null;
  const title = s.room.games.find((x) => x.id === tv.showGame)?.title ?? "the game";
  const T = (cmd: "back" | "next" | "close") => R({ a: "tv", cmd });
  return h.div([h.Class("tv-remote in"), h.Role("region"), h.AriaLabel("TV walkthrough")], [
    h.span([h.Class("tv-remote-t")], [icon(h, "tv"), `Teaching ${title} on the TV`]),
    h.div([h.Class("tv-remote-btns")], [
      btn(h, "plain sm", T("back"), "Back", "back"),
      btn(h, "go sm", T("next"), "Next", "play"),
      btn(h, "stop sm", T("close"), "Stop", "stop"),
    ]),
    tvSoundNote(h, s),
  ]);
};

/** The lobby on the helper's phone: pick the game and its options, teach it on the TV, sort the
 *  teams, and start. The TV shows the same pick as it changes. */
const helperLobby = (m: Model, h: H, s: P.State): Html => {
  const r = s.room;
  const { game, opts } = picked(s);
  const teamless = playsAlone(uiForId(game.id), opts);
  return h.div([h.Class("helper helper-lobby")], [
    h.span([h.Class("lbl")], [icon(h, "star"), "You're the helper. Run the night from here!"]),
    pickBtn(h, s),
    h.p([h.Class("game-blurb")], [picked(s).game.blurb]),
    optsPanel(h, s, "helper-opts"),
    startBtn(m, h, s, "go block helper-start"),
    h.div([h.Class("helper-tv")], tvButtons(h, s, game.id)),
    h.h3([h.Class("helper-h")], ["Players"]),
    teamless
      ? null
      : h.div([h.Class("helper-teams")], [
          seg(h, "Teams", [2, 3, 4], r.teamCount, (n) => R({ a: "setTeams", n: Number(n) })),
          btn(h, "plain sm", R({ a: "shuffleTeams" }), "Shuffle", "shuffle"),
        ]),
    h.p([h.Class("helper-note")], ["Tap a player to move them, pass the helper star, or remove them."]),
    h.div([h.Class("tags helper-players")], r.players.map((p) => tag(h, p, r, [h.OnClick(Message.OpenedPlayerMenu({ pid: p.id }))], "button"))),
  ]);
};


// ---------- installed app ----------

/** iPhone Safari only: pushes need the Home Screen app, so say how to get it. */
const installHint = (m: Model, h: H): Html =>
  m.pwa.installHint
    ? h.div(
        [h.Class("panel install-hint in2"), h.Role("note")],
        [
          h.img([h.Src("/icons/apple-touch-icon.png"), h.Alt(""), h.Width("56"), h.Height("56")]),
          h.div([], [
            h.b([], ["Get a buzz on your turn"]),
            h.p([], ["Tap ", icon(h, "share"), " Share, then ", h.b([], ["Add to Home Screen"]), ". Open Game Night from there and join with the same name."]),
          ]),
          h.button([h.Class("x"), h.Type("button"), h.AriaLabel("Hide this tip"), h.OnClick(Message.DismissedInstallHint())], [icon(h, "x")]),
        ],
      )
    : null;

/** The lobby's turn-alert switch: only shown where pushes can work. */
const turnAlerts = (m: Model, h: H): Html => {
  switch (m.pwa.push) {
    case "off":
      return h.div([h.Class("alerts")], [
        btn(h, "plain sm block", Message.ClickedTurnAlerts(), "Buzz me on my turn", "bell"),
        h.small([], ["Only when your phone is asleep."]),
      ]);
    case "on":
      return h.div([h.Class("alerts on")], [
        h.span([], [icon(h, "bell"), "Turn alerts are on"]),
        h.button([h.Class("link"), h.Type("button"), h.OnClick(Message.ClickedTurnAlertsOff())], ["Turn off"]),
      ]);
    case "install":
      return installHint(m, h);
    default:
      return null;
  }
};
