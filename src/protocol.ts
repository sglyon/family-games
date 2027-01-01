// The socket protocol between the room Durable Object and the client, as Effect Schemas.
// Both sides import this file: the server decodes every incoming action with it, the
// client decodes every server message with it and keeps the decoded state in its Model.
import { Schema } from "effect";
import { RoomAlbum } from "./albums/protocol";
import { DoodleAct, DoodleView } from "./games/doodle/protocol";
import { MoonlightAct, MoonlightView } from "./games/moonlight/protocol";
import { ThinkingCapAct, ThinkingCapView } from "./games/thinkingcap/protocol";
import { FamilyGameAct, FamilyGameView } from "./games/familygame/schema";
import { TriviaAct, TriviaView } from "./games/trivia/schema";
import { OddOneOutAct, OddOneOutView } from "./games/oddoneout/protocol";
import { WouldYouAct, WouldYouView } from "./games/wouldyou/protocol";
import { RankItAct, RankItView } from "./games/rankit/protocol";
import { HotColdAct, HotColdView } from "./games/hotcold/protocol";
import { WordChainAct, WordChainView } from "./games/wordchain/protocol";
import { SimonAct, SimonView } from "./games/simon/protocol";
import { HotPotatoAct, HotPotatoView } from "./games/hotpotato/protocol";
import { NameGameAct, NameGameView } from "./games/namegame/protocol";
import { CharadesAct, CharadesView } from "./games/charades/protocol";
import { TwentyQAct, TwentyQView } from "./games/twentyq/protocol";
import { TwoTruthsAct, TwoTruthsView } from "./games/twotruths/protocol";
import { CategoriesAct, CategoriesView } from "./games/categories/protocol";
import { FictionaryAct, FictionaryView } from "./games/fictionary/protocol";
import { EmojiAct, EmojiView } from "./games/emoji/protocol";
import { SecretLocAct, SecretLocView } from "./games/secretloc/protocol";
import { KitchenAct, KitchenView } from "./games/kitchen/protocol";
import { StoryChainAct, StoryChainView } from "./games/storychain/protocol";
import { FreezeAct, FreezeView } from "./games/freeze/protocol";
import { MindDialAct, MindDialView } from "./games/minddial/protocol";
import { AgentGridAct, AgentGridView } from "./games/agentgrid/protocol";
import { PhotoHuntAct, PhotoHuntView } from "./games/photohunt/protocol";
import { PinDropAct, PinDropView } from "./games/pindrop/protocol";
import { NameFlagAct, NameFlagView } from "./games/nameflag/protocol";
import { BingoAct, BingoView } from "./games/bingo/protocol";

// ---------- server -> client ----------

export const Team = Schema.Struct({ name: Schema.String, emoji: Schema.String, color: Schema.String });
export type Team = typeof Team.Type;

export const PlayerView = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  avatar: Schema.String,
  team: Schema.NullOr(Schema.Number),
  connected: Schema.Boolean,
  vip: Schema.Boolean,
  /** Set for a guest (a player without a phone): the id of the player whose phone carries them. */
  guestOf: Schema.NullOr(Schema.String),
});
export type PlayerView = typeof PlayerView.Type;

export const OptValue = Schema.Union([Schema.Number, Schema.Boolean, Schema.String]);
export const Opts = Schema.Record(Schema.String, OptValue);
export type Opts = typeof Opts.Type;

export const GameInfo = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  emoji: Schema.String,
  blurb: Schema.String,
  minPlayers: Schema.Number,
  defaultOpts: Opts,
});

/** What the TV was last told to do (`seq` counts commands), and what it is showing now. */
/** audioOn / audioOff: the TV itself saying whether its browser lets sound out yet (only the TV sends them). */
export const TvCmd = Schema.Literals(["rules", "teach", "close", "next", "back", "mute", "unmute", "audioOn", "audioOff"]);
export type TvCmd = typeof TvCmd.Type;
export const TvView = Schema.Struct({
  seq: Schema.Number,
  cmd: Schema.NullOr(TvCmd),
  from: Schema.Literals(["tv", "phone"]), // the TV's own reports aren't played back to it
  game: Schema.NullOr(Schema.String),
  show: Schema.NullOr(Schema.Literals(["rules", "teach"])),
  showGame: Schema.NullOr(Schema.String),
  muted: Schema.Boolean,
  /** The TV's browser lets sound out (Safari and Chrome wait for a click on the TV, or a site setting). */
  audio: Schema.Boolean,
});
export type TvView = typeof TvView.Type;

export const RoomView = Schema.Struct({
  code: Schema.String,
  teamCount: Schema.Number,
  teams: Schema.Array(Team),
  players: Schema.Array(PlayerView),
  hostConnected: Schema.Boolean,
  /** Second TVs watching (another house on a video call). */
  screens: Schema.Number,
  vip: Schema.NullOr(Schema.String),
  gameId: Schema.NullOr(Schema.String),
  games: Schema.Array(GameInfo),
  /** The lobby's picked game and option changes on top of its `defaultOpts` (TV and helper share it). */
  pick: Schema.Struct({ game: Schema.String, opts: Opts }),
  tv: TvView,
  avatars: Schema.Array(Schema.String),
});
export type RoomView = typeof RoomView.Type;

/** Every game's per-viewer state, told apart by `kind` (the game id). */
export const GameView = Schema.Union([NameGameView, CharadesView, ThinkingCapView, MoonlightView, FamilyGameView, TriviaView, DoodleView, OddOneOutView, WouldYouView, CategoriesView, TwoTruthsView, HotColdView, FictionaryView, TwentyQView, RankItView, StoryChainView, WordChainView, SimonView, EmojiView, SecretLocView, AgentGridView, HotPotatoView, MindDialView, PhotoHuntView, BingoView, FreezeView, KitchenView, PinDropView, NameFlagView]);
export type GameView = typeof GameView.Type;
export type { NameGameView, CharadesView, MoonlightView, ThinkingCapView, FamilyGameView, TriviaView, DoodleView, OddOneOutView, WouldYouView, CategoriesView, TwoTruthsView, HotColdView, FictionaryView, TwentyQView, RankItView, StoryChainView, WordChainView, SimonView, EmojiView, SecretLocView, AgentGridView, HotPotatoView, MindDialView, PhotoHuntView, BingoView, FreezeView, KitchenView, PinDropView, NameFlagView };
export type { NameGamePhase } from "./games/namegame/protocol";
export type { CharadesCat, CharadesOpts, CharadesPhase } from "./games/charades/protocol";

export const Welcome = Schema.Struct({ t: Schema.Literal("welcome"), pid: Schema.String, token: Schema.String });
/** A phone and the players it carries: its owner plus any guests (players without a phone).
 *  `seat` is who the phone is playing as right now; `me` and the game view are for that seat. */
export const Device = Schema.Struct({
  owner: Schema.String,
  seat: Schema.String,
  seats: Schema.Array(Schema.String), // owner first, then guests in join order
  waiting: Schema.Array(Schema.String), // seats the game is waiting on right now
});
export type Device = typeof Device.Type;

export const State = Schema.Struct({
  t: Schema.Literal("state"),
  now: Schema.Number,
  role: Schema.Literals(["host", "player", "screen"]),
  me: Schema.NullOr(PlayerView),
  device: Schema.NullOr(Device),
  controller: Schema.Boolean,
  room: RoomView,
  game: Schema.NullOr(GameView),
  /** Albums saved from this room's games, for the phones that were there (keys for phones only). */
  albums: Schema.Array(RoomAlbum),
});
export type State = typeof State.Type;
export const ErrorMsg = Schema.Struct({ t: Schema.Literal("error"), msg: Schema.String });
export const Fatal = Schema.Struct({ t: Schema.Literal("fatal"), code: Schema.Number, msg: Schema.String });
export const Pong = Schema.Struct({ t: Schema.Literal("pong") });

export const ServerMsg = Schema.Union([Welcome, State, ErrorMsg, Fatal, Pong]);
export type ServerMsg = typeof ServerMsg.Type;

// ---------- client -> server ----------

const act = <S extends "room" | "game", A extends string, F extends Schema.Struct.Fields = {}>(scope: S, a: A, fields?: F) =>
  Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literal(scope), a: Schema.Literal(a), ...(fields ?? ({} as F)) });


/** Every in-game action any game understands. A game refuses the ones that aren't its own. */
export const GameAct = Schema.Union([NameGameAct, CharadesAct, ThinkingCapAct, MoonlightAct, FamilyGameAct, TriviaAct, DoodleAct, OddOneOutAct, WouldYouAct, CategoriesAct, TwoTruthsAct, HotColdAct, FictionaryAct, TwentyQAct, RankItAct, StoryChainAct, WordChainAct, SimonAct, EmojiAct, SecretLocAct, AgentGridAct, HotPotatoAct, MindDialAct, PhotoHuntAct, BingoAct, FreezeAct, KitchenAct, PinDropAct, NameFlagAct]);
export type GameAct = typeof GameAct.Type;
export type { NameGameAct, CharadesAct, MoonlightAct, ThinkingCapAct, FamilyGameAct, TriviaAct, DoodleAct, OddOneOutAct, WouldYouAct, CategoriesAct, TwoTruthsAct, HotColdAct, FictionaryAct, TwentyQAct, RankItAct, StoryChainAct, WordChainAct, SimonAct, EmojiAct, SecretLocAct, AgentGridAct, HotPotatoAct, MindDialAct, PhotoHuntAct, BingoAct, FreezeAct, KitchenAct, PinDropAct, NameFlagAct };

export const RoomAct = Schema.Union([
  act("room", "setTeams", { n: Schema.Number }),
  act("room", "shuffleTeams"),
  act("room", "movePlayer", { pid: Schema.String, team: Schema.Number }),
  act("room", "kick", { pid: Schema.String }),
  act("room", "setVip", { pid: Schema.String }),
  /** Change a name and animal after joining: your own (or the seat you're playing as), or a guest on your phone (`pid`). */
  act("room", "rename", { name: Schema.String, avatar: Schema.String, pid: Schema.optional(Schema.String) }),
  /** Start a game. The room adds the lobby's option changes for it under `opts`. */
  act("room", "startGame", { game: Schema.String, opts: Opts }),
  /** Lobby: pick the game (TV or helper). Option changes start over. */
  act("room", "pickGame", { game: Schema.String }),
  /** Lobby: change one of the picked game's options. */
  act("room", "setOpt", { key: Schema.String, value: OptValue }),
  /** Drive the TV from the helper's phone: how to play, Teach me (and its back / next), TV sound.
   *  The TV sends these too when its own buttons change what it shows, so the helper sees it. */
  act("room", "tv", { cmd: TvCmd, game: Schema.optional(Schema.String) }),
  act("room", "endGame"),
  // Players without a phone ("guests"), carried by the sending phone. `then` is an in-game act
  // to play as the new guest right away (e.g. their answer), so one tap adds and answers.
  act("room", "addGuest", { name: Schema.String, avatar: Schema.String, then: Schema.optional(GameAct) }),
  act("room", "removeGuest", { pid: Schema.String }),
  /** Play as this seat (the phone's owner or one of its guests) until switched back. */
  act("room", "seat", { pid: Schema.String }),
  /** This phone's Web Push subscription, or the iOS app's APNs token (null: stop). The server checks it before keeping it. */
  act("room", "pushSub", {
    sub: Schema.NullOr(Schema.Union([Schema.Struct({ endpoint: Schema.String, keys: Schema.Struct({ p256dh: Schema.String, auth: Schema.String }) }), Schema.Struct({ apns: Schema.String })])),
  }),
  /** The page went to the background (or came back): only then do turn pushes go out. */
  act("room", "presence", { hidden: Schema.Boolean }),
]);
export type RoomAct = typeof RoomAct.Type;

export const ClientMsg = Schema.Union([RoomAct, GameAct]);
export type ClientMsg = typeof ClientMsg.Type;

/** Server-side trust boundary, step 1: JSON with a known scope. Anything else is dropped. */
const Envelope = Schema.Struct({ t: Schema.Literal("act"), scope: Schema.Literals(["room", "game"]) });
export const decodeEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));
export const isEnvelope = Schema.is(Envelope);
/** Whole-union decode (tests and tools). The room itself uses the two steps here. */
export const decodeClientMsg = Schema.decodeUnknownOption(Schema.fromJsonString(ClientMsg));
/** Step 2a: room acts. Step 2b, game acts, is each game module's own `decodeAct`. */
export const decodeRoomAct = Schema.decodeUnknownOption(RoomAct);
export const decodeServerMsg = Schema.decodeUnknownOption(Schema.fromJsonString(ServerMsg));
