// The socket protocol between the room Durable Object and the client, as Effect Schemas.
// Both sides import this file: the server decodes every incoming action with it, the
// client decodes every server message with it and keeps the decoded state in its Model.
import { Schema } from "effect";
import { MoonlightAct, MoonlightView } from "./games/moonlight/protocol";
import { ThinkingCapAct, ThinkingCapView } from "./games/thinkingcap/protocol";
import { TriviaAct, TriviaView } from "./games/trivia/schema";
import { FamilyGameAct, FamilyGameView } from "./games/familygame/schema";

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
  defaultOpts: Opts,
});

export const RoomView = Schema.Struct({
  code: Schema.String,
  teamCount: Schema.Number,
  teams: Schema.Array(Team),
  players: Schema.Array(PlayerView),
  hostConnected: Schema.Boolean,
  vip: Schema.NullOr(Schema.String),
  gameId: Schema.NullOr(Schema.String),
  games: Schema.Array(GameInfo),
  avatars: Schema.Array(Schema.String),
});
export type RoomView = typeof RoomView.Type;

const Slip = Schema.Struct({ text: Schema.String, emoji: Schema.optional(Schema.String) });
const SlipWithId = Schema.Struct({ id: Schema.String, text: Schema.String, emoji: Schema.optional(Schema.String) });

export const NameGamePhase = Schema.Literals(["submit", "ready", "turn", "turnEnd", "roundEnd", "gameOver"]);
export type NameGamePhase = typeof NameGamePhase.Type;

export const NameGameView = Schema.Struct({
  kind: Schema.Literal("namegame"),
  phase: NameGamePhase,
  opts: Schema.Struct({ namesPerPlayer: Schema.Number, turnSeconds: Schema.Number, skips: Schema.Boolean, pictureOnly: Schema.Boolean }),
  round: Schema.Number,
  rounds: Schema.Array(Schema.Struct({ name: Schema.String, emoji: Schema.String, rule: Schema.String })),
  scores: Schema.Array(Schema.Array(Schema.Number)),
  totals: Schema.Array(Schema.Number),
  teamTurn: Schema.Number,
  giver: Schema.NullOr(Schema.String),
  isGiver: Schema.Boolean,
  controller: Schema.Boolean,
  deadline: Schema.NullOr(Schema.Number),
  pausedLeft: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  hatCount: Schema.Number,
  totalCards: Schema.Number,
  submittedBy: Schema.Record(Schema.String, Schema.Number),
  myCards: Schema.Array(SlipWithId),
  card: Schema.NullOr(SlipWithId),
  turnGotCount: Schema.Number,
  turnGot: Schema.Array(Slip),
  lastEnd: Schema.NullOr(Schema.Literals(["time", "hatEmpty", "host"])),
  canSkip: Schema.Boolean,
});
export type NameGameView = typeof NameGameView.Type;

/** One view per game, told apart by `kind`. */
export const GameView = Schema.Union([NameGameView, ThinkingCapView, MoonlightView, FamilyGameView, TriviaView]);
export type GameView = typeof GameView.Type;
export type { MoonlightView, ThinkingCapView, FamilyGameView, TriviaView };

export const Welcome = Schema.Struct({ t: Schema.Literal("welcome"), pid: Schema.String, token: Schema.String });
export const State = Schema.Struct({
  t: Schema.Literal("state"),
  now: Schema.Number,
  role: Schema.Literals(["host", "player"]),
  me: Schema.NullOr(PlayerView),
  controller: Schema.Boolean,
  room: RoomView,
  game: Schema.NullOr(GameView),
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

export const RoomAct = Schema.Union([
  act("room", "setTeams", { n: Schema.Number }),
  act("room", "shuffleTeams"),
  act("room", "movePlayer", { pid: Schema.String, team: Schema.Number }),
  act("room", "kick", { pid: Schema.String }),
  act("room", "setVip", { pid: Schema.String }),
  act("room", "rename", { name: Schema.String, avatar: Schema.String }),
  act("room", "startGame", { game: Schema.String, opts: Opts }),
  act("room", "endGame"),
]);
export type RoomAct = typeof RoomAct.Type;

export const NameGameAct = Schema.Union([
  act("game", "submit", { text: Schema.optional(Schema.String), random: Schema.optional(Schema.Boolean) }),
  act("game", "unsubmit", { id: Schema.String }),
  act("game", "fillRandom"),
  act("game", "beginPlay"),
  act("game", "startTurn"),
  act("game", "got", { card: Schema.String }),
  act("game", "skip", { card: Schema.String }),
  act("game", "undo"),
  act("game", "pause"),
  act("game", "endTurn"),
  act("game", "nextTurn"),
  act("game", "skipGiver"),
  act("game", "nextRound"),
  act("game", "playAgain"),
]);
export type NameGameAct = typeof NameGameAct.Type;

/** Every game's actions. The room hands them to the running game, which decodes its own. */
export const GameAct = Schema.Union([NameGameAct, ThinkingCapAct, MoonlightAct, FamilyGameAct, TriviaAct]);
export type GameAct = typeof GameAct.Type;
export type { MoonlightAct, ThinkingCapAct, FamilyGameAct, TriviaAct };

export const ClientMsg = Schema.Union([RoomAct, GameAct]);
export type ClientMsg = typeof ClientMsg.Type;

/** Server-side trust boundary: anything that doesn't decode is dropped. */
export const decodeClientMsg = Schema.decodeUnknownOption(Schema.fromJsonString(ClientMsg));
export const decodeServerMsg = Schema.decodeUnknownOption(Schema.fromJsonString(ServerMsg));
