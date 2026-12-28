// Game Night client: Model, Messages, update, Commands, socket resource, Subscriptions.
// One program renders both the TV host screen and the phone controller.
import { Duration, Effect, Option, Queue, Schema, Stream } from "effect";
import { Command, ManagedResource, Runtime, Subscription, Update } from "foldkit";
import { defineMessageUnion } from "foldkit/message";
import { defineTaggedUnion } from "foldkit/schema";
import { modifyFields } from "foldkit/struct";
import * as P from "../../src/protocol";
import { uiForId } from "./games";
import { beep, buzz, speak } from "./sound";
import * as Cap from "./games/thinkingcap/update";
import * as Pad from "./games/doodle/pad";
import * as Doodle from "./games/doodle/state";
import { motionAnswers, tilts } from "./games/thinkingcap/tilt";
import { speakScript } from "./speech";
import * as Music from "./music";
import { playPhoneCue, setPhoneSound, type PhoneCue } from "./phone-sound";
import { audio as audioCtx, setEffectsMuted } from "./sound";
import * as Clock from "./clock";
import * as Floor from "./music/floor";
import { stampAct } from "../../src/kit/timesync";
import { hush, narrator } from "./narrator";
import { rulesFor } from "../../src/games/howto";
import { teachScript } from "../../src/kit/howto";
import * as Pwa from "./pwa";
import * as FoldkitFile from "foldkit/file";
import { PHOTO_BUSY, shrinkPhoto } from "./games/photohunt/camera";
import { nativePlugin, serverUrl } from "./native";
import * as Albums from "./albums";
import { Album, AlbumRef, Shelf } from "../../src/albums/protocol";

// ---------- MODEL ----------

export const Route = defineTaggedUnion({
  Landing: {},
  Host: { code: Schema.String, screen: Schema.Boolean }, // screen: a second TV that only watches (/tv/CODE)
  Player: { code: Schema.String },
  Rules: { id: Schema.String }, // "" = the list of games
  Drawings: { id: Schema.String }, // one saved album; "" = the ones this device remembers
});
export type Route = typeof Route.Type;

export const Conn = defineTaggedUnion({
  Idle: {}, // not connected on purpose (landing, join form)
  Connecting: { url: Schema.String },
  Open: { url: Schema.String },
  Waiting: {}, // lost the socket, retry scheduled
  Fatal: { msg: Schema.String },
});
export type Conn = typeof Conn.Type;

const PushState = Schema.Literals(["unsupported", "install", "off", "on", "blocked"]);
const PushSub = Schema.Union([Schema.Struct({ endpoint: Schema.String, keys: Schema.Struct({ p256dh: Schema.String, auth: Schema.String }) }), Schema.Struct({ apns: Schema.String })]);

export const Model = Schema.Struct({
  route: Route,
  wsBase: Schema.String,
  origin: Schema.String,
  host: Schema.String,
  conn: Conn,
  connectUrl: Schema.String, // where the next (re)connect goes; switches to the token once welcomed
  retry: Schema.Number,
  server: Schema.NullOr(P.State),
  offset: Schema.Number, // server clock minus client clock
  now: Schema.Number, // server-clock "now", advanced by Ticked
  lastSec: Schema.Number,
  toast: Schema.NullOr(Schema.String),
  toastId: Schema.Number,
  codeInput: Schema.String,
  joinName: Schema.String,
  joinAvatar: Schema.String,
  inputs: Schema.Record(Schema.String, Schema.String), // text fields in game screens, by key
  // a phone carrying guests keeps each seat's half-typed fields apart: switching seats stashes
  // the current seat's inputs here and brings back the new seat's
  stash: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String)),
  doodles: Schema.Record(Schema.String, Doodle.Model), // the same for Doodle Relay's pad and guess
  doodle: Doodle.Model, // Doodle Relay's phone-side Submodel: drawing pad, guess, starter
  menuPid: Schema.NullOr(Schema.String),
  helperOpen: Schema.Boolean, // the helper's in-game controls: folded into one slim bar until they open them
  people: Schema.Boolean, // the "Players" panel over a game (the TV and the helper): someone has to go home
  gamesOpen: Schema.Boolean, // every game, over the lobby (the TV and the helper): picking one shuts it
  tvApp: Schema.Boolean, // inside the Apple TV app (client/src/remote.ts)
  lastRoom: Schema.NullOr(Schema.String), // Apple TV app: the room this TV hosted last, offered on the landing page
  // changing a name or animal after joining (yours, or a guest's on this phone); `sent` once saved,
  // so the editor stays open until the room shows the change (or refuses it)
  editing: Schema.NullOr(Schema.Struct({ pid: Schema.String, name: Schema.String, avatar: Schema.String, sent: Schema.Boolean })),
  teach: Schema.NullOr(Schema.Struct({ id: Schema.String, line: Schema.Number })), // "Teach me to play": game and spoken line
  rules: Schema.NullOr(Schema.String), // how-to-play overlay: a game id, "*" for the list, null when shut
  armed: Schema.NullOr(Schema.String), // button waiting for its confirming second tap
  arms: Schema.Number, // counts arming taps, so an older tap's timer can't disarm a newer one
  motion: Schema.Literals(["unknown", "ask", "granted", "denied", "none"]), // tilt sensor access (Thinking Cap)
  music: Schema.Struct({ level: Schema.Number, muted: Schema.Boolean }), // TV background music, remembered per screen
  audioOn: Schema.Boolean, // the browser has let sound out (Safari waits for a tap)
  pwa: Schema.Struct({
    update: Schema.Boolean, // a new version is installed and waiting for "Refresh"
    push: PushState, // turn alerts on this phone
    sub: Schema.NullOr(PushSub), // this phone's push subscription, sent to every room it joins
    installHint: Schema.Boolean, // iPhone Safari: "Add to Home Screen" card
  }),
  // a "live" act (a dial being dragged) waiting to go out; sends are spaced LIVE_MS apart
  live: Schema.NullOr(P.GameAct),
  liveBusy: Schema.Boolean,
  // saved drawings (client/src/albums.ts)
  kept: Schema.Array(AlbumRef), // the albums this device remembers
  shelf: Schema.Struct({ load: Schema.Literals(["loading", "ready", "failed"]), albums: Shelf.fields.albums }), // the same, with dates and covers, for the list
  album: Schema.NullOr(Schema.Struct({ id: Schema.String, load: Schema.Literals(["loading", "ready", "gone", "failed"]), album: Schema.NullOr(Album) })), // the one being looked at
});
export type Model = typeof Model.Type;

export const Flags = Schema.Struct({
  path: Schema.String,
  wsBase: Schema.String,
  origin: Schema.String,
  host: Schema.String,
  hostToken: Schema.NullOr(Schema.String),
  playerToken: Schema.NullOr(Schema.String),
  avatar: Schema.String,
  motion: Schema.Literals(["unknown", "ask", "granted", "denied", "none"]),
  music: Schema.Struct({ level: Schema.Number, muted: Schema.Boolean }),
  push: PushState,
  installHint: Schema.Boolean,
  albums: Schema.Array(AlbumRef),
  tvApp: Schema.Boolean,
  lastRoom: Schema.NullOr(Schema.String),
});
export type Flags = typeof Flags.Type;

// ---------- MESSAGE ----------

export const Message = defineMessageUnion({
  ChangedCode: { value: Schema.String },
  SubmittedCode: {},
  ClickedJoinAsTv: {}, // the landing's code, opened as a second TV
  ClickedHost: {},
  CreatedRoom: {},
  FailedCreateRoom: {},
  ChangedName: { value: Schema.String },
  PickedAvatar: { avatar: Schema.String },
  OpenedEdit: { pid: Schema.String },
  ChangedEditName: { value: Schema.String },
  PickedEditAvatar: { avatar: Schema.String },
  SubmittedEdit: {},
  ClosedEdit: {},
  SubmittedJoin: {},
  OpenedSocket: {},
  ReleasedSocket: {},
  FailedOpenSocket: {},
  ClosedSocket: { code: Schema.Number, reason: Schema.String },
  ReceivedServerMsg: { msg: P.ServerMsg, at: Schema.Number },
  ElapsedRetry: {},
  BecameVisible: {},
  BecameHidden: {},
  ReadiedUpdate: {},
  ClickedUpdate: {},
  ClickedTurnAlerts: {},
  ClickedTurnAlertsOff: {},
  GotPush: { state: PushState, sub: Schema.NullOr(PushSub) },
  AnsweredPush: { state: PushState, sub: Schema.NullOr(PushSub) },
  DismissedInstallHint: {},
  DuePing: {},
  Ticked: { at: Schema.Number },
  ClickedRoomAct: { act: P.RoomAct },
  ClickedGameAct: { act: P.GameAct },
  Tilted: { dir: Schema.Literals(["down", "up"]) },
  AnsweredMotion: { motion: Schema.Literals(["unknown", "ask", "granted", "denied", "none"]) },
  ClickedConfirm: { key: Schema.String, act: P.ClientMsg },
  ElapsedConfirm: { key: Schema.String, n: Schema.Number },
  PickedGame: { id: Schema.String },
  SetOpt: { key: Schema.String, value: P.OptValue },
  OpenedPlayerMenu: { pid: Schema.String },
  ClosedPlayerMenu: {},
  OpenedHelper: {},
  ClosedHelper: {},
  OpenedPeople: {},
  ClosedPeople: {},
  OpenedGames: {},
  ClosedGames: {},
  ClickedLastRoom: {},
  OpenedRules: { id: Schema.String },
  ClosedRules: {},
  // the helper's phone: play a rules sheet's walkthrough (or show the sheet) on the TV, and close it here
  SentToTv: { cmd: Schema.Literals(["rules", "teach"]), id: Schema.String },
  ClickedTeach: { id: Schema.String },
  ClickedTeachLine: { line: Schema.Number }, // back / next
  HeardTeachLine: { id: Schema.String, line: Schema.Number },
  StoppedTeach: {},
  ClickedStart: {},
  ChangedText: { key: Schema.String, value: Schema.String, max: Schema.Number },
  // the view builds the act from the current text; update sends it and clears the field
  SubmittedText: { key: Schema.String, act: P.ClientMsg, clear: Schema.optional(Schema.Array(Schema.String)) },
  // a continuous control (a dial being dragged): keeps `value` under inputs[key] for this screen
  // and sends `act` at most every LIVE_MS, always ending on the latest value, with no buzz
  MovedLive: { key: Schema.String, value: Schema.String, act: P.GameAct },
  FlushedLive: {},
  ClickedSpeak: { text: Schema.String }, // read something aloud on this device now
  GotDoodleMessage: { message: Doodle.Message },
  // Photo Hunt: the camera handed back a photo; it is shrunk on the phone, then sent as a game act
  PickedPhoto: { files: Schema.Array(FoldkitFile.File) },
  ShrankPhoto: { jpeg: Schema.String },
  FailedPhoto: { why: Schema.String },
  ChangedMusicLevel: { level: Schema.Number },
  ClickedMusicToggle: {},
  UnlockedAudio: {},
  ClickedHome: {},
  ClickedLeave: {},
  ClickedInvite: {},
  FailedSend: {},
  OpenedAlbum: { id: Schema.String },
  ClosedAlbum: {},
  GotAlbum: { id: Schema.String, load: Schema.Literals(["ready", "gone", "failed"]), album: Schema.NullOr(Album) },
  GotShelf: { shelf: Schema.NullOr(Shelf) },
  ClickedReloadShelf: {},
  ClickedShareAlbum: { id: Schema.String },
  SharedAlbum: { how: Schema.Literals(["shared", "copied", "failed"]) },
  ClickedDeleteAlbum: { id: Schema.String },
  DeletedAlbum: { id: Schema.String, ok: Schema.Boolean },
  Completed: {},
  HidToast: { id: Schema.Number },
});
export type Message = typeof Message.Type;

// Builders so views can write R({ a: "shuffleTeams" }) instead of the full wire shape.
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export const R = (x: DistOmit<P.RoomAct, "t" | "scope">) =>
  Message.ClickedRoomAct({ act: { t: "act", scope: "room", ...x } as P.RoomAct });
export const G = (x: DistOmit<P.GameAct, "t" | "scope">) =>
  Message.ClickedGameAct({ act: { t: "act", scope: "game", ...x } as P.GameAct });
export const confirm = (key: string, act: P.ClientMsg) => Message.ClickedConfirm({ key, act });
export const gameAct = (x: DistOmit<P.GameAct, "t" | "scope">) => ({ t: "act", scope: "game", ...x }) as P.GameAct;
export const roomAct = (x: DistOmit<P.RoomAct, "t" | "scope">) => ({ t: "act", scope: "room", ...x }) as P.RoomAct;

// ---------- SOCKET RESOURCE ----------

type SocketEvent = { kind: "msg"; msg: P.ServerMsg; at: number } | { kind: "close"; code: number; reason: string };

/** Buffers socket events from the moment it opens, so the welcome sent on connect
 *  isn't lost before the Subscription attaches. */
class Pipe {
  private sink: ((e: SocketEvent) => void) | null = null;
  private backlog: SocketEvent[] = [];
  constructor(readonly ws: WebSocket) {
    let stopSync = () => {};
    let closed = false;
    const close = (code: number, reason: string) => {
      if (closed) return;
      closed = true;
      stopSync();
      window.removeEventListener("online", stale);
      document.removeEventListener("visibilitychange", stale);
      this.emit({ kind: "close", code, reason });
    };
    // A phone that slept can wake holding a socket stuck closing, whose close event never comes.
    // On waking, a socket that isn't open any more counts as lost, so we reconnect.
    const stale = () => {
      if (ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) close(1006, "stale");
    };
    window.addEventListener("online", stale);
    document.addEventListener("visibilitychange", stale);
    ws.addEventListener("open", () => { stopSync = Clock.startSync(ws); });
    ws.addEventListener("message", (e) => {
      if (Clock.serverClock.take(String(e.data), Date.now())) return; // a clock sync reply
      const m = P.decodeServerMsg(String(e.data));
      if (Option.isSome(m)) {
        this.emit({ kind: "msg", msg: m.value, at: Date.now() });
        // a pong comes from the runtime while the room sleeps: answering it would wake the room
        if (m.value.t !== "pong") Clock.resync(ws);
      }
    });
    ws.addEventListener("close", (e) => close(e.code, e.reason));
  }
  private emit(e: SocketEvent) {
    if (this.sink) this.sink(e);
    else this.backlog.push(e);
  }
  attach(sink: (e: SocketEvent) => void) {
    this.sink = sink;
    for (const e of this.backlog.splice(0)) sink(e);
  }
  detach() {
    this.sink = null;
  }
}

const Socket = ManagedResource.tag<Pipe>()("Socket");
type SocketService = ManagedResource.ServiceOf<typeof Socket>;

export const managedResources = ManagedResource.make<Model, Message>()((entry) => ({
  socket: entry(Schema.Option(Schema.String), {
    resource: Socket,
    modelToMaybeRequirements: (m) =>
      m.conn._tag === "Connecting" || m.conn._tag === "Open" ? Option.some(m.conn.url) : Option.none(),
    acquire: (url) =>
      Effect.callback<Pipe, Error>((resume) => {
        const ws = new WebSocket(url);
        const pipe = new Pipe(ws);
        const ok = () => resume(Effect.succeed(pipe));
        const bad = () => resume(Effect.fail(new Error("socket failed")));
        ws.addEventListener("open", ok, { once: true });
        ws.addEventListener("error", bad, { once: true });
        return Effect.sync(() => {
          ws.removeEventListener("open", ok);
          ws.removeEventListener("error", bad);
        });
      }).pipe(
        Effect.timeout(Duration.seconds(8)),
        Effect.catchTag("TimeoutError", () => Effect.fail(new Error("timeout"))),
      ),
    release: (pipe) => Effect.sync(() => pipe.ws.close()),
    onAcquired: () => Message.OpenedSocket(),
    onReleased: () => Message.ReleasedSocket(),
    onAcquireError: () => Message.FailedOpenSocket(),
  }),
}));

// ---------- COMMANDS ----------

const SendJson = Command.define("SendJson", {
  args: { json: Schema.String },
  messages: [Message.Completed, Message.FailedSend],
  execute: ({ json }) =>
    Socket.get.pipe(
      Effect.flatMap((pipe) =>
        Effect.sync(() => {
          if (pipe.ws.readyState !== WebSocket.OPEN) return Message.FailedSend();
          pipe.ws.send(stampAct(json, Clock.serverNow()));
          return Message.Completed();
        }),
      ),
      Effect.catchTag("ResourceNotAvailable", () => Effect.succeed(Message.FailedSend())),
    ),
});
export const send = (m: P.ClientMsg) => SendJson({ json: JSON.stringify(m) });

const storage = {
  set: (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};

const SaveToken = Command.define("SaveToken", {
  args: { key: Schema.String, value: Schema.Unknown },
  messages: [Message.Completed],
  execute: ({ key, value }) => Effect.sync(() => (storage.set(key, value), Message.Completed())),
});
const DropToken = Command.define("DropToken", {
  args: { key: Schema.String },
  messages: [Message.Completed],
  execute: ({ key }) => Effect.sync(() => (storage.del(key), Message.Completed())),
});
const Navigate = Command.define("Navigate", {
  args: { path: Schema.String },
  messages: [Message.Completed],
  execute: ({ path }) => Effect.sync(() => (location.assign(path), Message.Completed())),
});
/** Leaving is just going home (the seat stays, so the same code gets you back in); iOS shows the confirm natively. */
const LeaveRoom = Command.define("LeaveRoom", {
  messages: [Message.Completed],
  execute: Effect.sync(() => (window.confirm("Leave this room? You can come back with the same code.") && location.assign("/"), Message.Completed())),
});
/** The system share sheet (Messages, AirDrop…) with the room's join link. */
const Invite = Command.define("Invite", {
  args: { code: Schema.String, origin: Schema.String },
  messages: [Message.Completed],
  execute: ({ code, origin }) =>
    Effect.promise(() => {
      const o = { title: "Game Night", text: `Join our Game Night! Room ${code}`, url: `${origin}/${code}` };
      // the app uses the native sheet: WKWebView's navigator.share needs a tap still in progress
      return (nativePlugin("Share")?.share(o) ?? navigator.share(o)).catch(() => {});
    }).pipe(
      Effect.as(Message.Completed()),
    ),
});
const CreateRoom = Command.define("CreateRoom", {
  messages: [Message.CreatedRoom, Message.FailedCreateRoom],
  execute: Effect.tryPromise(async () => {
    const r = await fetch(serverUrl("/api/rooms"), { method: "POST" });
    if (!r.ok) throw new Error(String(r.status));
    const { code, hostToken } = (await r.json()) as { code: string; hostToken: string };
    storage.set(`fg:host:${code}`, { hostToken });
    storage.set("fg:lastRoom", { code, at: Date.now() });
    location.assign(`/host/${code}`);
    return Message.CreatedRoom();
  }).pipe(Effect.catch(() => Effect.succeed(Message.FailedCreateRoom()))),
});
const After = (name: string) => <M>(ms: number, msg: M) => Effect.sleep(Duration.millis(ms)).pipe(Effect.as(msg));
const LIVE_MS = 90;
const FlushLive = Command.define("FlushLive", {
  messages: [Message.FlushedLive],
  execute: After("live")(LIVE_MS, Message.FlushedLive()),
});
const ScheduleRetry = Command.define("ScheduleRetry", {
  args: { ms: Schema.Number },
  messages: [Message.ElapsedRetry],
  execute: ({ ms }) => After("retry")(ms, Message.ElapsedRetry()),
});
const HideToast = Command.define("HideToast", {
  args: { id: Schema.Number },
  messages: [Message.HidToast],
  execute: ({ id }) => After("toast")(2600, Message.HidToast({ id })),
});
const Disarm = Command.define("Disarm", {
  args: { key: Schema.String, n: Schema.Number },
  messages: [Message.ElapsedConfirm],
  execute: ({ key, n }) => After("confirm")(2500, Message.ElapsedConfirm({ key, n })),
});
export const Beep = Command.define("Beep", {
  args: { freq: Schema.Number, dur: Schema.Number, wave: Schema.String, vol: Schema.Number },
  messages: [Message.Completed],
  execute: ({ freq, dur, wave, vol }) => Effect.sync(() => (beep(freq, dur, wave as OscillatorType, vol), Message.Completed())),
});
export const Buzz = Command.define("Buzz", {
  args: { pattern: Schema.Array(Schema.Number) },
  messages: [Message.Completed],
  execute: ({ pattern }) => Effect.sync(() => (buzz([...pattern]), Message.Completed())),
});
const SpeakScript = Command.define("SpeakScript", {
  args: { lines: Schema.Array(Schema.Struct({ text: Schema.String, at: Schema.Number })), offset: Schema.Number },
  messages: [Message.Completed],
  execute: ({ lines, offset }) => speakScript(lines, offset).pipe(Effect.as(Message.Completed())),
});
const ShrinkPhoto = Command.define("ShrinkPhoto", {
  args: { file: FoldkitFile.File },
  messages: [Message.ShrankPhoto, Message.FailedPhoto],
  execute: ({ file }) =>
    Effect.tryPromise(() => shrinkPhoto(file)).pipe(
      Effect.map((jpeg) => Message.ShrankPhoto({ jpeg })),
      Effect.catch(() => Effect.succeed(Message.FailedPhoto({ why: "That photo didn't work. Try again!" }))),
    ),
});
const Speak = Command.define("Speak", {
  args: { text: Schema.String, voice: Schema.optional(Schema.Literals(["host", "moonlight"])) },
  messages: [Message.Completed],
  execute: ({ text, voice }) => Effect.sync(() => (speak(text, voice), Message.Completed())),
});
const DanceFloor = Command.define("DanceFloor", {
  args: {
    song: Schema.NullOr(Schema.Struct({ key: Schema.String, track: Schema.Number, tempo: Schema.Number, startAt: Schema.Number, stopAt: Schema.Number })),
    warm: Schema.Boolean, // with no song: render the dance songs ahead of time too
    offset: Schema.Number,
  },
  messages: [Message.Completed],
  execute: ({ song, warm, offset }) =>
    Effect.sync(() => {
      if (song) void Floor.dance({ ...song, startAt: song.startAt - offset, stopAt: song.stopAt - offset });
      else {
        Floor.silence();
        if (warm) Floor.warmFloor();
      }
      return Message.Completed();
    }),
});
const PlaySting = Command.define("PlaySting", {
  args: { sting: Schema.Literals(["reveal", "fanfare"]) },
  messages: [Message.Completed],
  execute: ({ sting }) => Effect.sync(() => (Music.playSting(sting), Message.Completed())),
});
export const PhoneSound = Command.define("PhoneSound", {
  args: { cue: Schema.String, quiet: Schema.Boolean },
  messages: [Message.Completed],
  execute: ({ cue, quiet }) => Effect.sync(() => (playPhoneCue(cue as PhoneCue, quiet), Message.Completed())),
});
/** A phone moment, silenced in games that keep phones quiet. Nothing on the TV. */
const phoneCue = (m: Model, cue: PhoneCue) => {
  if (m.route._tag !== "Player") return [];
  const g = m.server?.game;
  return [PhoneSound({ cue, quiet: !!(g && uiForId(g.kind)?.quietPhone) })];
};
const SaveMusic = Command.define("SaveMusic", {
  args: { level: Schema.Number, muted: Schema.Boolean },
  messages: [Message.Completed],
  execute: (music) => Effect.sync(() => (storage.set("fg:music", music), Message.Completed())),
});
const Hush = Command.define("Hush", {
  args: {},
  messages: [Message.Completed],
  execute: () => Effect.sync(() => (hush(), Message.Completed())),
});
const NarrateLine = Command.define("NarrateLine", {
  args: { id: Schema.String, line: Schema.Number },
  messages: [Message.HeardTeachLine],
  execute: ({ id, line }) => {
    const r = rulesFor(id);
    const l = r ? teachScript(r)[line] : undefined;
    return (l ? narrator.say(id, l) : Effect.void).pipe(Effect.as(Message.HeardTeachLine({ id, line })));
  },
});
const teachLines = (id: string) => {
  const r = rulesFor(id);
  return r ? teachScript(r).length : 0;
};
/** Show line `line` of the lesson and speak it; past the end, the lesson closes. */
const teachAt = (m: Model, id: string, line: number): Ret =>
  line < 0 || line >= teachLines(id)
    ? { model: modifyFields(m, { teach: () => null }), commands: [Hush({})] }
    : { model: modifyFields(m, { teach: () => ({ id, line }), menuPid: () => null }), commands: [NarrateLine({ id, line })] };

let wakeLock: { release(): Promise<void> } | null = null;
const KeepAwake = Command.define("KeepAwake", {
  messages: [Message.Completed],
  execute: Effect.promise(async () => {
    try {
      const native = nativePlugin("KeepAwake");
      if (native) return (await native.keepAwake(), Message.Completed());
      const nav = navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<any> } };
      if (nav.wakeLock && !wakeLock && document.visibilityState === "visible") {
        wakeLock = await nav.wakeLock.request("screen");
        (wakeLock as any).addEventListener?.("release", () => (wakeLock = null));
      }
    } catch { /* not supported or denied */ }
    return Message.Completed();
  }),
});

/** For background chatter (presence): a dropped socket is not worth a toast. */
const SendQuiet = Command.define("SendQuiet", {
  args: { json: Schema.String },
  messages: [Message.Completed],
  execute: ({ json }) =>
    Socket.get.pipe(
      Effect.map((pipe) => {
        if (pipe.ws.readyState === WebSocket.OPEN) pipe.ws.send(json);
        return Message.Completed();
      }),
      Effect.catchTag("ResourceNotAvailable", () => Effect.succeed(Message.Completed())),
    ),
});
const sendQuiet = (m: P.ClientMsg) => SendQuiet({ json: JSON.stringify(m) });
const ApplyUpdate = Command.define("ApplyUpdate", {
  messages: [Message.Completed],
  execute: Effect.sync(() => (Pwa.applyUpdate(), Message.Completed())),
});
const CheckPush = Command.define("CheckPush", {
  messages: [Message.GotPush],
  execute: Effect.promise(() => Pwa.checkPush()).pipe(Effect.map((r) => Message.GotPush(r))),
});
const EnablePush = Command.define("EnablePush", {
  messages: [Message.AnsweredPush],
  execute: Effect.promise(() => Pwa.enablePush()).pipe(Effect.map((r) => Message.AnsweredPush(r))),
});
const DisablePush = Command.define("DisablePush", {
  messages: [Message.Completed],
  execute: Effect.promise(() => Pwa.disablePush()).pipe(Effect.as(Message.Completed())),
});
const HideInstallHint = Command.define("HideInstallHint", {
  messages: [Message.Completed],
  execute: Effect.sync(() => (Pwa.dismissInstallHint(), Message.Completed())),
});

const FetchAlbum = Command.define("FetchAlbum", {
  args: { id: Schema.String },
  messages: [Message.GotAlbum],
  execute: ({ id }) =>
    Effect.promise(() => Albums.fetchAlbum(id)).pipe(
      Effect.map((a) => Message.GotAlbum(a === "gone" ? { id, load: "gone", album: null } : a ? { id, load: "ready", album: a } : { id, load: "failed", album: null })),
    ),
});
const SyncShelf = Command.define("SyncShelf", {
  args: { add: Schema.Array(AlbumRef) },
  messages: [Message.GotShelf],
  execute: ({ add }) => Effect.promise(() => Albums.syncShelf(add)).pipe(Effect.map((shelf) => Message.GotShelf({ shelf }))),
});
const ShareAlbum = Command.define("ShareAlbum", {
  args: { url: Schema.String },
  messages: [Message.SharedAlbum],
  execute: ({ url }) => Effect.promise(() => Albums.shareAlbum(url)).pipe(Effect.map((how) => Message.SharedAlbum({ how }))),
});
const DeleteAlbum = Command.define("DeleteAlbum", {
  args: { id: Schema.String, key: Schema.String },
  messages: [Message.DeletedAlbum],
  execute: ({ id, key }) => Effect.promise(() => Albums.deleteAlbum(id, key)).pipe(Effect.map((ok) => Message.DeletedAlbum({ id, ok }))),
});

/** Remember albums this device hasn't got yet (or has without the key it now knows). */
const keepAlbums = (m: Model, refs: ReadonlyArray<AlbumRef>): Ret => {
  const add = refs.filter((r) => !m.kept.some((k) => k.id === r.id && (k.key !== null || r.key === null)));
  if (!add.length) return { model: m };
  const ids = new Set(add.map((r) => r.id));
  return {
    model: modifyFields(m, { kept: (k) => [...add.map(({ id, key }) => ({ id, key })), ...k.filter((x) => !ids.has(x.id))] }),
    commands: [SyncShelf({ add: add.map(({ id, key }) => ({ id, key })) })],
  };
};
const openAlbum = (m: Model, id: string): Ret => ({
  model: modifyFields(m, { album: () => ({ id, load: "loading" as const, album: null }) }),
  commands: [FetchAlbum({ id })],
});

/** Tell the room this phone's push subscription, if it has one and the socket is up. */
const shareSub = (m: Model): Ret["commands"] =>
  m.route._tag === "Player" && m.conn._tag === "Open" && m.pwa.sub ? [sendQuiet(roomAct({ a: "pushSub", sub: m.pwa.sub }))] : [];

// ---------- INIT ----------

const parseRoute = (path: string): Route => {
  const p = path.replace(/\/+$/, "");
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^\/rules(?:\/([a-z0-9-]+))?$/))) return Route.Rules({ id: m[1] ?? "" });
  if ((m = p.match(/^\/drawings(?:\/([0-9a-f]{32}))?$/))) return Route.Drawings({ id: m[1] ?? "" });
  if ((m = p.match(/^\/host\/([A-Za-z]{4})$/))) return Route.Host({ code: m[1].toUpperCase(), screen: false });
  if ((m = p.match(/^\/tv\/([A-Za-z]{4})$/))) return Route.Host({ code: m[1].toUpperCase(), screen: true });
  if ((m = p.match(/^\/(?:join\/)?([A-Za-z]{4})$/))) return Route.Player({ code: m[1].toUpperCase() });
  return Route.Landing();
};

const wsUrl = (m: Pick<Model, "wsBase">, code: string, q: Record<string, string>) =>
  `${m.wsBase}/ws/${code}?${new URLSearchParams(q)}`;

export type Ret = Update.Return<Model, Message, SocketService>;

const foldDoodle = Update.foldChild({
  update: Doodle.update,
  read: (m: Model) => Option.some(m.doodle),
  write: (m: Model, doodle: Doodle.Model) => modifyFields(m, { doodle: () => doodle }),
  toParentMessage: (message: Doodle.Message) => Message.GotDoodleMessage({ message }),
  foldOutMessage: (out: Doodle.OutMessage) => (m: Model) =>
    Doodle.OutMessage.match<Ret>(out, {
      Send: ({ act }) => ({ model: m, commands: [send(act), Buzz({ pattern: [20] })] }),
      SendQuiet: ({ act }) => ({ model: m, commands: m.conn._tag === "Open" ? [sendQuiet(act)] : [] }),
    }),
});

/** Run `f` on the model `r` left, keeping both sets of commands. */
const andThen = (r: Ret, f: (m: Model) => Ret): Ret => {
  const n = f(r.model);
  return { model: n.model, commands: [...(r.commands ?? []), ...(n.commands ?? [])] };
};

/** The page this phone is drawing right now in Doodle Relay, if any. */
const doodleSketchTask = (m: Model) => {
  const g = m.server?.game;
  if (m.route._tag !== "Player" || g?.kind !== "doodle" || g.phase !== "play" || g.task?.kind !== "sketch") return null;
  return g.task;
};

/** Doodle Relay: keep the room up to date with the drawing (see Doodle.DRAFT_EVERY_MS). `now`
 *  skips the wait: the phone is going to sleep, or passing to a guest. */
const doodleDraft = (m: Model, now: boolean): Ret => {
  const t = doodleSketchTask(m);
  return t ? foldDoodle(m, Doodle.Message.DueDraft({ book: t.book, page: t.page, at: m.now, now })) : { model: m };
};

/** Doodle Relay: a phone whose step clock ran out hands in what it has (the server waits a short grace). */
const doodleDeadline = (m: Model): Ret => {
  const g = m.server?.game;
  if (m.route._tag !== "Player" || g?.kind !== "doodle" || g.phase !== "play" || !g.task || g.deadline === null || m.now < g.deadline) return { model: m };
  return foldDoodle(m, Doodle.Message.ReachedDeadline({ book: g.task.book, page: g.task.page, kind: g.task.kind }));
};

const connect = (m: Model, url: string): Model =>
  modifyFields(m, { conn: () => Conn.Connecting({ url }), connectUrl: () => url, retry: () => 0 });

export const init: Runtime.ApplicationInit<Model, Message, Flags, never, SocketService> = (f) => {
  const route = parseRoute(f.path);
  let model: Model = {
    route, wsBase: f.wsBase, origin: f.origin, host: f.host,
    conn: Conn.Idle(), connectUrl: "", retry: 0, server: null, offset: 0, now: 0, lastSec: -1,
    toast: null, toastId: 0, codeInput: "", joinName: "", joinAvatar: f.avatar, inputs: {}, stash: {}, doodles: {}, doodle: Doodle.init,
    menuPid: null, helperOpen: false, people: false, gamesOpen: false, tvApp: f.tvApp, lastRoom: f.lastRoom, editing: null, rules: null, teach: null, armed: null, arms: 0, motion: f.motion,
    music: f.music, audioOn: false, live: null, liveBusy: false,
    pwa: { update: false, push: f.push, sub: null, installHint: f.installHint },
    kept: f.albums, shelf: { load: "loading", albums: [] }, album: null,
  };
  // the list, or one album (GotAlbum then puts it on this device's shelf)
  if (route._tag === "Drawings") return route.id ? openAlbum(model, route.id) : { model, commands: [SyncShelf({ add: [] })] };
  // only phones get turn alerts; look up whether this one already said yes
  const pushCheck = route._tag === "Player" && f.push === "off" ? [CheckPush()] : [];
  if (route._tag === "Host" && route.screen) {
    model = connect(model, wsUrl(model, route.code, { role: "screen" }));
    return { model, commands: [KeepAwake()] };
  }
  if (route._tag === "Host") {
    if (!f.hostToken) return { model: modifyFields(model, { conn: () => Conn.Fatal({ msg: "This screen isn't the host for that room." }) }) };
    model = connect(model, wsUrl(model, route.code, { role: "host", token: f.hostToken }));
    return { model, commands: [KeepAwake()] };
  }
  if (route._tag === "Player" && f.playerToken) {
    model = connect(model, wsUrl(model, route.code, { role: "player", token: f.playerToken }));
    return { model, commands: [KeepAwake(), ...pushCheck] };
  }
  return { model, commands: pushCheck };
};

// ---------- UPDATE ----------

const withToast = (m: Model, text: string, extra: Ret["commands"] = []): Ret => {
  const id = m.toastId + 1;
  return { model: modifyFields(m, { toast: () => text, toastId: () => id }), commands: [...(extra ?? []), HideToast({ id })] };
};

const codeOf = (r: Route) => (r._tag === "Host" || r._tag === "Player" ? r.code : "");

const lostSocket = (m: Model): Ret => {
  if (m.conn._tag !== "Connecting" && m.conn._tag !== "Open") return { model: m };
  const ms = Math.min(8000, 400 * 2 ** m.retry);
  return { model: modifyFields(m, { conn: () => Conn.Waiting(), retry: (r) => r + 1 }), commands: [ScheduleRetry({ ms })] };
};

const fatal = (m: Model, code: number, msg: string): Ret => {
  const key = `fg:player:${codeOf(m.route)}`;
  const commands = code === 4010 || code === 4003 ? [DropToken({ key })] : [];
  if (code === 4010 && m.route._tag === "Player")
    return { model: modifyFields(m, { conn: () => Conn.Idle(), server: () => null }), commands }; // back to the join form
  const text = code === 4003 ? "You were removed from the room." : msg || "Disconnected";
  return { model: modifyFields(m, { conn: () => Conn.Fatal({ msg: text }) }), commands };
};

/** Sounds, buzzes and speech for what changed between two server states, as declared by the game.
 *  offset converts server-clock times to this device's clock. */
const cues = (m: Model, prev: P.State | null, next: P.State, offset: number): Ret["commands"] => {
  const g = next.game, pg = prev?.game;
  if (!g) return pg && m.route._tag === "Host" ? [DanceFloor({ song: null, warm: false, offset: 0 })] : []; // game over: stop any dance floor
  // a phone carrying guests buzzes when one of them is newly up (the game buzzes for the seat itself)
  const d = next.device;
  const was = new Set(prev?.device?.waiting ?? []);
  const guestUp = d !== null && d.waiting.some((id) => id !== d.seat && !was.has(id)) && g.kind === pg?.kind;
  if (guestUp) return [...phoneCue(m, "turn"), ...(gameCues(m, prev, next, offset) ?? [])];
  return gameCues(m, prev, next, offset);
};

const gameCues = (m: Model, prev: P.State | null, next: P.State, offset: number): Ret["commands"] => {
  const g = next.game!, pg = prev?.game;
  const onTv = m.route._tag === "Host";
  if (g.kind === "thinkingcap") return pg?.kind === "thinkingcap" ? Cap.cues(onTv, next.me?.id ?? null, pg, g) : [];
  const before = pg && pg.kind === g.kind ? pg : null;
  const ui = uiForId(g.kind);
  const list = ui?.cues?.(before, g, { onTv, me: next.me, state: next }) ?? [];
  const custom = onTv && ui?.sting ? ui.sting(before, g) : undefined;
  const sting = !onTv ? null : custom === undefined ? Music.stingFor(before, g as { phase: string }) : custom;
  type Cmd = NonNullable<Ret["commands"]>[number];
  const commands = list.flatMap((c): Cmd[] => {
    switch (c.kind) {
      case "beep": return [Beep({ freq: c.freq, dur: c.dur, wave: c.wave, vol: c.vol })];
      case "buzz": return [Buzz({ pattern: c.pattern })];
      case "say": return [Speak({ text: c.text, voice: c.voice })];
      case "speak": return [SpeakScript({ lines: c.lines, offset })];
      case "sting": return onTv ? [PlaySting({ sting: c.sting })] : [];
      case "phone": return onTv ? [] : [PhoneSound({ cue: c.cue, quiet: ui?.quietPhone === true })];
      case "floor": return onTv ? [DanceFloor({ song: c.song, warm: !c.song, offset })] : [];
    }
  });
  return sting ? [...commands, PlaySting({ sting })] : commands;
};

const onServerMsg = (m: Model, msg: P.ServerMsg, at: number): Ret => {
  const r = applyServerMsg(m, msg, at);
  return msg.t === "state" ? andThen(r, (x) => keepAlbums(x, msg.albums)) : r;
};

/** Someone reading old drawings when a game gets going again needs their phone back. */
const gameMovedOn = (prev: P.State | null, next: P.State) =>
  next.game !== null && next.game.phase !== "over" && (prev?.game?.kind !== next.game.kind || prev.game.phase !== next.game.phase);

const applyServerMsg = (m: Model, msg: P.ServerMsg, at: number): Ret => {
  switch (msg.t) {
    case "welcome": {
      const code = codeOf(m.route);
      return {
        model: modifyFields(m, { connectUrl: () => wsUrl(m, code, { role: "player", token: msg.token }) }),
        commands: [SaveToken({ key: `fg:player:${code}`, value: { pid: msg.pid, token: msg.token } }), ...(shareSub(m) ?? [])],
      };
    }
    case "state": {
      const menuGone = m.menuPid !== null && !msg.room.players.some((p) => p.id === m.menuPid);
      const was = m.server?.device?.seat, seat = msg.device?.seat;
      const swapped = was !== undefined && seat !== undefined && was !== seat;
      const model = modifyFields(m, {
        inputs: (i) => (swapped ? { ...(m.stash[seat] ?? {}) } : i),
        stash: (st) => (swapped ? { ...st, [was]: { ...m.inputs } } : st),
        doodle: (d) => (swapped ? (m.doodles[seat] ?? Doodle.init) : d),
        doodles: (st) => (swapped ? { ...st, [was]: m.doodle } : st),
        server: () => msg,
        offset: () => Clock.offsetOr(msg.now - at),
        now: () => msg.now,
        menuPid: (x) => (menuGone ? null : x),
        // fold away with the game, the star, or when the TV starts teaching (its remote takes over)
        gamesOpen: (x) => x && !msg.room.gameId && (msg.role === "host" || msg.controller),
        helperOpen: (x) => x && msg.controller && !!msg.room.gameId && msg.room.gameId === m.server?.room.gameId && !(msg.room.tv.show === "teach" && m.server.room.tv.show !== "teach"),
        album: (a) => (gameMovedOn(m.server, msg) ? null : a),
        editing: (e) => {
          if (!e) return e;
          const p = msg.room.players.find((x) => x.id === e.pid);
          if (!p) return null; // they left the room
          return e.sent && p.name === e.name.trim() && p.avatar === e.avatar ? null : e; // saved
        },
      });
      const cueCmds = cues(m, m.server, msg, Clock.offsetOr(msg.now - at));
      if (m.route._tag !== "Host") {
        const t = doodleSketchTask(model);
        const ret: Ret = { model, commands: cueCmds };
        return t ? andThen(ret, (x) => foldDoodle(x, Doodle.Message.GotSketchTask({ book: t.book, page: t.page }))) : ret;
      }
      if (m.route.screen) {
        const r = followTv(model, m.server?.room.tv ?? null, msg.room.tv);
        return { model: r.model, commands: [...(cueCmds ?? []), ...(r.commands ?? [])] };
      }
      // the TV: play a new command from the helper's phone; on (re)connect, tell the room what
      // this screen is really showing instead of replaying an old one
      const prevTv = m.server?.room.tv;
      if (!prevTv) {
        const report = tvReport(msg.room.tv, model);
        return { model, commands: [...(cueCmds ?? []), ...report] };
      }
      if (msg.room.tv.seq <= prevTv.seq || msg.room.tv.from !== "phone") return { model, commands: cueCmds };
      const r = applyTv(model, msg.room.tv);
      return { model: r.model, commands: [...(cueCmds ?? []), ...(r.commands ?? [])] };
    }
    case "error":
      // a refused rename keeps the editor open to try another name
      return withToast(m.editing?.sent ? modifyFields(m, { editing: (e) => (e ? { ...e, sent: false } : e) }) : m, msg.msg, [Buzz({ pattern: [80] })]);
    case "fatal":
      return fatal(m, msg.code, msg.msg);
    case "pong":
      return { model: m };
  }
};

/** A second TV follows what the TV shows: every new command, the TV's own included. On connect it
 *  opens what the TV has open. Sound is each screen's own (each house has its own volume knob). */
export const followTv = (m: Model, prev: P.TvView | null, tv: P.TvView): Ret => {
  if (!prev) {
    if (!tv.show || !tv.showGame) return { model: m };
    return applyTv(m, { ...tv, cmd: tv.show, game: tv.showGame });
  }
  if (tv.seq <= prev.seq || tv.cmd === "mute" || tv.cmd === "unmute") return { model: m };
  return applyTv(m, tv);
};

/** The TV tells the room when its own buttons change what it shows (or its sound), so the
 *  helper's phone can offer the matching buttons. Commands the TV got from the room aren't echoed. */
export const update = (model: Model, message: Message): Ret => {
  const r = step(model, message);
  if (model.route._tag !== "Host" || model.route.screen || message._tag === "ReceivedServerMsg" || model.conn._tag !== "Open" || !model.server) return r;
  const report = tvReport(tvOf(model), r.model);
  return report.length ? { ...r, commands: [...(r.commands ?? []), ...report] } : r;
};

/** This TV's own state, in the room's terms (to report only what changed). */
const tvOf = (m: Model): Pick<P.TvView, "show" | "showGame" | "muted" | "audio"> => {
  const now = tvShowing(m);
  return { show: now.show, showGame: now.game, muted: m.music.muted || m.music.level === 0, audio: m.audioOn };
};

/** What this TV is showing, as the room's TvView describes it. */
const tvShowing = (m: Model): { show: "rules" | "teach" | null; game: string | null } =>
  m.teach ? { show: "teach", game: m.teach.id } : m.rules && m.rules !== "*" ? { show: "rules", game: m.rules } : { show: null, game: null };

/** Acts that bring the room's idea of this TV in line with what it is really doing. */
const tvReport = (tv: Pick<P.TvView, "show" | "showGame" | "muted" | "audio">, m: Model) => {
  const now = tvShowing(m);
  const out: ReturnType<typeof send>[] = [];
  if (now.show !== tv.show || (now.show && now.game !== tv.showGame)) out.push(send(roomAct(now.show ? { a: "tv", cmd: now.show, game: now.game! } : { a: "tv", cmd: "close" })));
  const muted = m.music.muted || m.music.level === 0;
  if (muted !== tv.muted) out.push(send(roomAct({ a: "tv", cmd: muted ? "mute" : "unmute" })));
  // so the helper's phone can say the TV is silent until someone clicks it (or allows auto-play)
  if (m.audioOn !== tv.audio) out.push(send(roomAct({ a: "tv", cmd: m.audioOn ? "audioOn" : "audioOff" })));
  return out;
};

/** The TV plays a command the helper's phone sent it (once: each has a new seq). */
const applyTv = (m: Model, tv: P.TvView): Ret => {
  switch (tv.cmd) {
    case null:
    case "audioOn":
    case "audioOff":
      return { model: m };
    case "rules":
      return tv.game ? { model: modifyFields(m, { rules: () => tv.game, teach: () => null, menuPid: () => null }), commands: m.teach ? [Hush({})] : [] } : { model: m };
    case "teach":
      return !tv.game || m.teach?.id === tv.game ? { model: m } : teachAt(modifyFields(m, { rules: () => null }), tv.game, 0);
    case "close":
      return { model: modifyFields(m, { rules: () => null, teach: () => null }), commands: m.teach ? [Hush({})] : [] };
    case "next":
    case "back":
      return m.teach ? teachAt(m, m.teach.id, Math.max(0, m.teach.line + (tv.cmd === "next" ? 1 : -1))) : { model: m };
    case "mute":
    case "unmute": {
      if ((m.music.muted || m.music.level === 0) === (tv.cmd === "mute")) return { model: m };
      const music = { level: m.music.level > 0 ? m.music.level : 0.6, muted: tv.cmd === "mute" };
      return { model: modifyFields(m, { music: () => music }), commands: [SaveMusic(music)] };
    }
  }
};

const step = (model: Model, message: Message): Ret =>
  Message.match<Ret>(message, {
    ChangedCode: ({ value }) => ({ model: modifyFields(model, { codeInput: () => value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4) }) }),
    SubmittedCode: () =>
      /^[A-Z]{4}$/.test(model.codeInput)
        ? { model, commands: [Navigate({ path: `/${model.codeInput}` })] }
        : withToast(model, "Room codes are 4 letters"),
    ClickedJoinAsTv: () =>
      /^[A-Z]{4}$/.test(model.codeInput)
        ? { model, commands: [Navigate({ path: `/tv/${model.codeInput}` })] }
        : withToast(model, "Type the room code first"),
    ClickedHost: () => ({ model, commands: [CreateRoom()] }),
    CreatedRoom: () => ({ model }),
    FailedCreateRoom: () => withToast(model, "Couldn't make a room. Try again."),
    ChangedName: ({ value }) => ({ model: modifyFields(model, { joinName: () => value.slice(0, 16) }) }),
    PickedAvatar: ({ avatar }) => ({ model: modifyFields(model, { joinAvatar: () => avatar }) }),
    OpenedEdit: ({ pid }) => {
      const p = model.server?.room.players.find((x) => x.id === pid);
      return p ? { model: modifyFields(model, { editing: () => ({ pid, name: p.name, avatar: p.avatar, sent: false }) }) } : { model };
    },
    ChangedEditName: ({ value }) => ({ model: modifyFields(model, { editing: (e) => (e ? { ...e, name: value.slice(0, 16), sent: false } : e) }) }),
    PickedEditAvatar: ({ avatar }) => ({ model: modifyFields(model, { editing: (e) => (e ? { ...e, avatar, sent: false } : e) }) }),
    SubmittedEdit: () => {
      const e = model.editing;
      if (!e) return { model };
      const name = e.name.trim();
      if (!name) return withToast(model, "Type a name first");
      const p = model.server?.room.players.find((x) => x.id === e.pid);
      if (p && p.name === name && p.avatar === e.avatar) return { model: modifyFields(model, { editing: () => null }) }; // nothing changed
      return {
        model: modifyFields(model, { editing: () => ({ ...e, sent: true }) }),
        commands: [send(roomAct({ a: "rename", pid: e.pid, name, avatar: e.avatar })), ...phoneCue(model, "lockIn")],
      };
    },
    ClosedEdit: () => ({ model: modifyFields(model, { editing: () => null }) }),
    SubmittedJoin: () => {
      const name = model.joinName.trim();
      if (!name) return withToast(model, "Type your name first");
      const url = wsUrl(model, codeOf(model.route), { role: "player", name, avatar: model.joinAvatar });
      return { model: connect(model, url), commands: [KeepAwake()] };
    },
    OpenedSocket: () =>
      model.conn._tag === "Connecting"
        ? { model: modifyFields(model, { conn: () => Conn.Open({ url: model.conn._tag === "Connecting" ? model.conn.url : "" }), retry: () => 0 }) }
        : { model },
    ReleasedSocket: () => ({ model }),
    FailedOpenSocket: () => lostSocket(model),
    ClosedSocket: ({ code, reason }) =>
      code >= 4000 && code < 4100 ? fatal(model, code, reason) : lostSocket(model),
    ReceivedServerMsg: ({ msg, at }) => onServerMsg(model, msg, at),
    ElapsedRetry: () =>
      model.conn._tag === "Waiting" ? { model: modifyFields(model, { conn: () => Conn.Connecting({ url: model.connectUrl }) }) } : { model },
    BecameVisible: () => {
      const back = model.route._tag === "Player" && model.conn._tag === "Open" ? [sendQuiet(roomAct({ a: "presence", hidden: false }))] : [];
      const commands = model.route._tag === "Landing" || model.route._tag === "Drawings" ? back : [KeepAwake(), ...back];
      return model.conn._tag === "Waiting"
        ? { model: modifyFields(model, { conn: () => Conn.Connecting({ url: model.connectUrl }), retry: () => 0 }), commands }
        : { model, commands };
    },
    BecameHidden: () =>
      model.route._tag === "Player" && model.conn._tag === "Open"
        ? andThen(doodleDraft(model, true), (m) => ({ model: m, commands: [sendQuiet(roomAct({ a: "presence", hidden: true }))] }))
        : { model },
    ReadiedUpdate: () => ({ model: modifyFields(model, { pwa: (p) => ({ ...p, update: true }) }) }),
    ClickedUpdate: () => ({ model, commands: [ApplyUpdate()] }),
    ClickedTurnAlerts: () => ({ model, commands: [EnablePush()] }),
    ClickedTurnAlertsOff: () => {
      const next = modifyFields(model, { pwa: (p) => ({ ...p, push: "off" as const, sub: null }) });
      const off = model.conn._tag === "Open" ? [sendQuiet(roomAct({ a: "pushSub", sub: null }))] : [];
      return { model: next, commands: [DisablePush(), ...off] };
    },
    GotPush: ({ state, sub }) => {
      const next = modifyFields(model, { pwa: (p) => ({ ...p, push: state, sub }) });
      return { model: next, commands: shareSub(next) };
    },
    AnsweredPush: ({ state, sub }) => {
      const next = modifyFields(model, { pwa: (p) => ({ ...p, push: state, sub }) });
      const text = state === "on" ? "We'll buzz you on your turn!" : state === "blocked" ? "Turn alerts are blocked in this phone's settings" : "No turn alerts, then";
      return withToast(next, text, shareSub(next));
    },
    DismissedInstallHint: () => ({ model: modifyFields(model, { pwa: (p) => ({ ...p, installHint: false }) }), commands: [HideInstallHint()] }),
    DuePing: () => ({ model, commands: [SendJson({ json: '{"t":"ping"}' })] }),
    Ticked: ({ at }) => {
      const now = at + model.offset;
      const g = model.server?.game;
      const deadline = g && "deadline" in g ? g.deadline : null;
      const secs = deadline ? Math.ceil(Math.max(0, deadline - now) / 1000) : -1;
      const commands =
        model.route._tag === "Host" && (g?.phase === "turn" || g?.phase === "vote" || g?.phase === "night" || g?.phase === "question" || g?.phase === "play" || g?.phase === "clues") && secs !== model.lastSec && secs > 0 && secs <= 5
          ? [Beep({ freq: 520, dur: 0.08, wave: "square", vol: 0.15 })]
          : [];
      const next = andThen(doodleDeadline(modifyFields(model, { now: () => now, lastSec: () => secs })), (m) => doodleDraft(m, false));
      return { model: next.model, commands: [...commands, ...(next.commands ?? [])] };
    },
    Tilted: ({ dir }) => Cap.onTilt(model, dir),
    AnsweredMotion: ({ motion }) => ({ model: modifyFields(model, { motion: () => motion }) }),
    ClickedRoomAct: ({ act }) =>
      // handing the phone to another seat: the drawing so far goes to the room first
      andThen(act.a === "seat" ? doodleDraft(model, true) : { model }, (m) => ({ model: modifyFields(m, { menuPid: () => null }), commands: [send(act)] })),
    ClickedGameAct: ({ act }) => ({
      model,
      commands: [send(act), ...phoneCue(model, "lockIn")],
    }),
    ClickedConfirm: ({ key, act }) =>
      model.armed === key
        ? { model: modifyFields(model, { armed: () => null }), commands: [send(act)] }
        : { model: modifyFields(model, { armed: () => key, arms: (n) => n + 1 }), commands: [Disarm({ key, n: model.arms + 1 })] },
    ElapsedConfirm: ({ key, n }) => ({ model: modifyFields(model, { armed: (a) => (a === key && n === model.arms ? null : a) }) }),
    // the lobby's pick lives in the room, so the TV and the helper's phone show the same one
    PickedGame: ({ id }) => ({ model: modifyFields(model, { gamesOpen: () => false }), commands: [send(roomAct({ a: "pickGame", game: id }))] }),
    SetOpt: ({ key, value }) => ({ model, commands: [send(roomAct({ a: "setOpt", key, value }))] }),
    OpenedPlayerMenu: ({ pid }) => ({ model: modifyFields(model, { menuPid: () => pid }) }),
    ClosedPlayerMenu: () => ({ model: modifyFields(model, { menuPid: () => null }) }),
    OpenedHelper: () => ({ model: modifyFields(model, { helperOpen: () => true }) }),
    ClosedHelper: () => ({ model: modifyFields(model, { helperOpen: () => false }) }),
    OpenedPeople: () => ({ model: modifyFields(model, { people: () => true, menuPid: () => null, helperOpen: () => false }) }),
    ClosedPeople: () => ({ model: modifyFields(model, { people: () => false, menuPid: () => null }) }),
    ClickedLastRoom: () => (model.lastRoom ? { model, commands: [Navigate({ path: `/host/${model.lastRoom}` })] } : { model }),
    OpenedGames: () => ({ model: modifyFields(model, { gamesOpen: () => true, menuPid: () => null }) }),
    ClosedGames: () => ({ model: modifyFields(model, { gamesOpen: () => false }) }),
    OpenedRules: ({ id }) => ({ model: modifyFields(model, { rules: () => id, menuPid: () => null, people: () => false }) }),
    ClosedRules: () => ({ model: modifyFields(model, { rules: () => null }) }),
    SentToTv: ({ cmd, id }) => ({ model: modifyFields(model, { rules: () => null }), commands: [send(roomAct({ a: "tv", cmd, game: id }))] }),
    ClickedTeach: ({ id }) => teachAt(modifyFields(model, { rules: () => null }), id, 0),
    ClickedTeachLine: ({ line }) => (model.teach ? teachAt(model, model.teach.id, line) : { model }),
    // a line finished: move on, unless someone already jumped (then this is the old line's end)
    HeardTeachLine: ({ id, line }) =>
      model.teach && model.teach.id === id && model.teach.line === line ? teachAt(model, id, line + 1) : { model },
    StoppedTeach: () => ({ model: modifyFields(model, { teach: () => null }), commands: [Hush({})] }),
    // the picked game; the room adds the lobby's options (sent ahead of this on the same socket)
    ClickedStart: () => (model.server ? { model, commands: [send(roomAct({ a: "startGame", game: model.server.room.pick.game, opts: {} }))] } : { model }),
    ClickedSpeak: ({ text }) => ({ model, commands: [Speak({ text })] }),
    ChangedText: ({ key, value, max }) => ({ model: modifyFields(model, { inputs: (i) => ({ ...i, [key]: value.slice(0, max) }) }) }),
    SubmittedText: ({ key, act, clear }) =>
      (model.inputs[key] ?? "").trim()
        ? {
            model: modifyFields(model, { inputs: (i) => ({ ...i, [key]: "", ...Object.fromEntries((clear ?? []).map((k) => [k, ""])) }) }),
            commands: [send(act), ...phoneCue(model, "lockIn")],
          }
        : { model },
    MovedLive: ({ key, value, act }) => {
      const m = modifyFields(model, { inputs: (i) => ({ ...i, [key]: value }) });
      return model.liveBusy
        ? { model: modifyFields(m, { live: () => act }) }
        : { model: modifyFields(m, { live: () => null, liveBusy: () => true }), commands: [send(act), FlushLive()] };
    },
    FlushedLive: () =>
      model.live
        ? { model: modifyFields(model, { live: () => null }), commands: [send(model.live), FlushLive()] }
        : { model: modifyFields(model, { liveBusy: () => false }) },
    ClickedHome: () => ({ model, commands: [Navigate({ path: "/" })] }),
    ClickedLeave: () => ({ model, commands: [LeaveRoom()] }),
    ClickedInvite: () => (model.route._tag !== "Host" && model.route._tag !== "Player" ? { model } : { model, commands: [Invite({ code: model.route.code, origin: model.origin })] }),
    OpenedAlbum: ({ id }) => openAlbum(model, id),
    ClosedAlbum: () => ({ model: modifyFields(model, { album: () => null }) }),
    GotAlbum: ({ id, load, album }) => {
      if (model.album?.id !== id) return { model }; // closed, or another one opened since
      const m = modifyFields(model, { album: () => ({ id, load, album }) });
      if (load === "ready") {
        // a new phone gets an album back by opening its link. Always sync on the album's own page:
        // the server's cookie may know its key when this browser's storage was cleared
        const known = m.kept.find((k) => k.id === id);
        if (!known) return keepAlbums(m, [{ id, key: null }]);
        return m.route._tag === "Drawings" && known.key === null ? { model: m, commands: [SyncShelf({ add: [] })] } : { model: m };
      }
      return load === "gone" ? { model: modifyFields(m, { kept: (k) => k.filter((x) => x.id !== id) }) } : { model: m };
    },
    GotShelf: ({ shelf }) =>
      shelf
        ? { model: modifyFields(model, { kept: () => shelf.refs, shelf: () => ({ load: "ready" as const, albums: shelf.albums }) }) }
        : { model: modifyFields(model, { shelf: (x) => ({ ...x, load: "failed" as const }) }) },
    ClickedReloadShelf: () => ({ model: modifyFields(model, { shelf: (x) => ({ ...x, load: "loading" as const }) }), commands: [SyncShelf({ add: [] })] }),
    ClickedShareAlbum: ({ id }) => ({ model, commands: [ShareAlbum({ url: `${model.origin}/drawings/${id}` })] }),
    SharedAlbum: ({ how }) => (how === "copied" ? withToast(model, "Link copied") : how === "failed" ? withToast(model, "Couldn't share it. Try again.") : { model }),
    ClickedDeleteAlbum: ({ id }) => {
      const key = model.kept.find((k) => k.id === id)?.key;
      if (!key) return { model };
      const arm = `album:${id}`;
      return model.armed === arm
        ? { model: modifyFields(model, { armed: () => null }), commands: [DeleteAlbum({ id, key })] }
        : { model: modifyFields(model, { armed: () => arm, arms: (n) => n + 1 }), commands: [Disarm({ key: arm, n: model.arms + 1 })] };
    },
    DeletedAlbum: ({ id, ok }) => {
      if (!ok) return withToast(model, "Couldn't delete them. Try again.");
      const m = modifyFields(model, { kept: (k) => k.filter((x) => x.id !== id) });
      return m.route._tag === "Drawings" ? { model: m, commands: [Navigate({ path: "/drawings" })] } : withToast(modifyFields(m, { album: () => null }), "Drawings deleted");
    },
    FailedSend: () => withToast(model, "Reconnecting…"),
    Completed: () => ({ model }),
    HidToast: ({ id }) => ({ model: id === model.toastId ? modifyFields(model, { toast: () => null }) : model }),
    GotDoodleMessage: ({ message }) =>
      message._tag === "GotPadMessage" ? andThen(foldDoodle(model, message), (m) => doodleDraft(m, false)) : foldDoodle(model, message),
    PickedPhoto: ({ files }) =>
      files[0]
        ? { model: modifyFields(model, { inputs: (i) => ({ ...i, [PHOTO_BUSY]: "1" }) }), commands: [ShrinkPhoto({ file: files[0] })] }
        : { model },
    ShrankPhoto: ({ jpeg }) => ({
      model: modifyFields(model, { inputs: (i) => ({ ...i, [PHOTO_BUSY]: "" }) }),
      commands: [send({ t: "act", scope: "game", a: "phSnap", jpeg })],
    }),
    FailedPhoto: ({ why }) => withToast(modifyFields(model, { inputs: (i) => ({ ...i, [PHOTO_BUSY]: "" }) }), why),
    ChangedMusicLevel: ({ level }) => {
      const music = { level: Math.max(0, Math.min(1, level)), muted: level <= 0 };
      return { model: modifyFields(model, { music: () => music }), commands: [SaveMusic(music)] };
    },
    ClickedMusicToggle: () => {
      const music = { level: model.music.level > 0 ? model.music.level : 0.6, muted: !model.music.muted };
      return { model: modifyFields(model, { music: () => music }), commands: [SaveMusic(music)] };
    },
    UnlockedAudio: () => ({ model: modifyFields(model, { audioOn: () => true }) }),
  });

// ---------- MUSIC (TV only) ----------

/** What the TV should be playing for this model. */
export const musicOf = (m: Model): Music.Music => {
  const s = m.server;
  if (m.route._tag !== "Host" || !s) return { bed: "off", intensity: 0 };
  const g = s.game;
  if (!s.room.gameId || !g) return { bed: "lobby", intensity: 0 };
  const ui = uiForId(g.kind);
  const x = ui?.music?.(g, m.now) ?? Music.bedFor(g as { phase: string }, m.now);
  const own = x.bed === "off" ? undefined : ui?.tracks?.[x.bed];
  return x.track || !own ? x : { ...x, track: own };
};

// ---------- SUBSCRIPTIONS ----------

const socketEvents = (pipe: Pipe) =>
  Stream.callback<Message>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        pipe.attach((e) =>
          Queue.offerUnsafe(
            queue,
            e.kind === "msg" ? Message.ReceivedServerMsg({ msg: e.msg, at: e.at }) : Message.ClosedSocket({ code: e.code, reason: e.reason }),
          ),
        ),
      ),
      () => Effect.sync(() => pipe.detach()),
    ).pipe(Effect.flatMap(() => Effect.never)),
  );

export const subscriptions = Subscription.make<Model, Message, SocketService>()((entry) => ({
  socket: entry(
    { open: Schema.Boolean },
    {
      modelToDependencies: (m) => ({ open: m.conn._tag === "Open" }),
      dependenciesToStream: ({ open }) =>
        open
          ? Stream.unwrap(Socket.get.pipe(Effect.map(socketEvents), Effect.catchTag("ResourceNotAvailable", () => Effect.succeed(Stream.empty))))
          : Stream.empty,
    },
  ),
  ping: entry(
    { open: Schema.Boolean },
    {
      modelToDependencies: (m) => ({ open: m.conn._tag === "Open" }),
      dependenciesToStream: ({ open }) =>
        open ? Stream.tick(Duration.seconds(20)).pipe(Stream.drop(1), Stream.map(() => Message.DuePing())) : Stream.empty,
    },
  ),
  clock: entry(
    { ticking: Schema.Boolean },
    {
      modelToDependencies: (m) => {
        const g = m.server?.game;
        return { ticking: g != null && "deadline" in g && g.deadline != null };
      },
      dependenciesToStream: ({ ticking }) =>
        ticking ? Stream.tick(Duration.millis(200)).pipe(Stream.map(() => Message.Ticked({ at: Date.now() }))) : Stream.empty,
    },
  ),
  tilt: entry(
    { on: Schema.Boolean },
    {
      modelToDependencies: (m) => ({ on: Cap.wantsTilt(m) }),
      dependenciesToStream: ({ on }) => (on ? tilts().pipe(Stream.map((dir) => Message.Tilted({ dir }))) : Stream.empty),
    },
  ),
  motionAnswers: entry(
    { on: Schema.Boolean },
    {
      modelToDependencies: (m) => ({ on: m.motion === "ask" }),
      dependenciesToStream: ({ on }) => (on ? motionAnswers().pipe(Stream.map((motion) => Message.AnsweredMotion({ motion }))) : Stream.empty),
    },
  ),
  // Doodle Relay: a finger that slides off the drawing pad and lets go still ends the stroke.
  penUp: entry(
    { down: Schema.Boolean },
    {
      modelToDependencies: (m) => ({ down: m.doodle.pad.live !== null }),
      dependenciesToStream: ({ down }) =>
        down
          ? Stream.merge(Stream.fromEventListener(window, "pointerup"), Stream.fromEventListener(window, "pointercancel")).pipe(
              Stream.map(() => Message.GotDoodleMessage({ message: Doodle.Message.GotPadMessage({ message: Pad.Message.LiftedPen() }) })),
            )
          : Stream.empty,
    },
  ),
  // TV music: the bed follows the model; a change here re-runs this effect, nothing comes back.
  music: entry(
    { tv: Schema.Boolean, bed: Schema.String, track: Schema.String, step: Schema.Number, level: Schema.Number, muted: Schema.Boolean },
    {
      modelToDependencies: (m) => {
        const x = musicOf(m);
        return { tv: m.route._tag === "Host", bed: x.bed, track: x.track ?? "", step: Math.round(x.intensity * 10), level: m.music.level, muted: m.music.muted };
      },
      dependenciesToStream: ({ tv, bed, track, step, level, muted }) =>
        !tv
          ? Stream.fromEffect(Effect.sync(() => (setPhoneSound(level, muted), setEffectsMuted(muted)))).pipe(Stream.drain)
          : Stream.fromEffect(
              Effect.sync(() => {
                Music.warmUp();
                setEffectsMuted(muted);
                Music.setVolume(level, muted);
                Music.setBed({ bed: bed as Music.Bed, intensity: step / 10, track: track || undefined });
              }),
            ).pipe(Stream.drain),
    },
  ),
  // Safari (and iPad) keep sound off until a tap; tell the TV when it's on so the hint goes away.
  audioUnlock: entry(
    { waiting: Schema.Boolean },
    {
      modelToDependencies: (m) => ({ waiting: m.route._tag === "Host" && !m.audioOn }),
      dependenciesToStream: ({ waiting }) =>
        waiting
          ? Stream.tick(Duration.millis(400)).pipe(
              // a browser set to allow auto-play (Safari: Settings for this website) starts without a click
              Stream.filter(() => (void audioCtx()?.resume().catch(() => {}), Music.audioUnlocked())),
              Stream.take(1),
              Stream.map(() => Message.UnlockedAudio()),
            )
          : Stream.empty,
    },
  ),
  wake: entry(
    { on: Schema.Boolean },
    {
      modelToDependencies: () => ({ on: true }),
      dependenciesToStream: () =>
        Stream.merge(
          Stream.fromEventListener(document, "visibilitychange").pipe(Stream.filter(() => document.visibilityState === "visible")),
          Stream.fromEventListener(window, "online"),
        ).pipe(Stream.map(() => Message.BecameVisible())),
    },
  ),
  sleep: entry(
    { on: Schema.Boolean },
    {
      modelToDependencies: () => ({ on: true }),
      dependenciesToStream: () =>
        Stream.fromEventListener(document, "visibilitychange").pipe(
          Stream.filter(() => document.visibilityState === "hidden"),
          Stream.map(() => Message.BecameHidden()),
        ),
    },
  ),
  // the service worker found a new deploy (client/src/pwa.ts raises fg:sw-update)
  update: entry(
    { on: Schema.Boolean },
    {
      modelToDependencies: () => ({ on: true }),
      dependenciesToStream: () => Stream.fromEventListener(window, "fg:sw-update").pipe(Stream.map(() => Message.ReadiedUpdate())),
    },
  ),
}));
