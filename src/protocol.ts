// The socket protocol between the room Durable Object and the client, as Effect Schemas.
// Both sides import this file: the server decodes every incoming action with it, the
// client decodes every server message with it and keeps the decoded state in its Model.
import { Schema } from "effect";
import { DoodleAct, DoodleView } from "./games/doodle/protocol";
import { MoonlightAct, MoonlightView } from "./games/moonlight/protocol";
import { ThinkingCapAct, ThinkingCapView } from "./games/thinkingcap/protocol";
import { FamilyGameAct, FamilyGameView } from "./games/familygame/schema";
import { TriviaAct, TriviaView } from "./games/trivia/schema";
import { OddOneOutAct, OddOneOutView } from "./games/oddoneout/protocol";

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
  minPlayers: Schema.Number,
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

export const CharadesCat = Schema.Literals(["animal", "action", "person", "thing", "sport"]);
export type CharadesCat = typeof CharadesCat.Type;
const CharadesCard = Schema.Struct({ id: Schema.String, text: Schema.String, emoji: Schema.String, cat: CharadesCat });

export const CharadesOpts = Schema.Struct({
  turnSeconds: Schema.Number,
  rounds: Schema.Number,
  skips: Schema.Boolean,
  deck: Schema.Literals(["easy", "mix", "hard"]),
  showCategory: Schema.Boolean,
});
export type CharadesOpts = typeof CharadesOpts.Type;

export const CharadesPhase = Schema.Literals(["ready", "turn", "turnEnd", "gameOver"]);
export type CharadesPhase = typeof CharadesPhase.Type;

export const CharadesView = Schema.Struct({
  kind: Schema.Literal("charades"),
  phase: CharadesPhase,
  opts: CharadesOpts,
  round: Schema.Number, // 0-based; every team acts once per round
  turnInRound: Schema.Number,
  teamsInRound: Schema.Number,
  isLastTurn: Schema.Boolean,
  totals: Schema.Array(Schema.Number),
  teamTurn: Schema.Number,
  giver: Schema.NullOr(Schema.String),
  isGiver: Schema.Boolean,
  controller: Schema.Boolean,
  deadline: Schema.NullOr(Schema.Number),
  pausedLeft: Schema.NullOr(Schema.Number),
  turnMs: Schema.Number,
  card: Schema.NullOr(CharadesCard), // the actor's phone only
  category: Schema.NullOr(CharadesCat), // everyone, during a turn, when showCategory is on
  turnGotCount: Schema.Number,
  turnGot: Schema.Array(Slip), // guessed cards are public: they drop onto the TV as they're got
  turnPassed: Schema.Array(Slip), // shown once the turn is over
  lastEnd: Schema.NullOr(Schema.Literals(["time", "host"])),
  canSkip: Schema.Boolean,
});
export type CharadesView = typeof CharadesView.Type;

/** Every game's per-viewer state, told apart by `kind` (the game id). */
export const GameView = Schema.Union([NameGameView, CharadesView, ThinkingCapView, MoonlightView, FamilyGameView, TriviaView, DoodleView, OddOneOutView]);
export type GameView = typeof GameView.Type;
export type { MoonlightView, ThinkingCapView, FamilyGameView, TriviaView, DoodleView, OddOneOutView };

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

// Turn controls shared by the team games (Name Game, Charades).
const turnActs = [
  act("game", "startTurn"),
  act("game", "got", { card: Schema.String }),
  act("game", "skip", { card: Schema.String }),
  act("game", "undo"),
  act("game", "pause"),
  act("game", "endTurn"),
  act("game", "nextTurn"),
  act("game", "skipGiver"),
  act("game", "playAgain"),
] as const;

const nameGameOnly = [
  act("game", "submit", { text: Schema.optional(Schema.String), random: Schema.optional(Schema.Boolean) }),
  act("game", "unsubmit", { id: Schema.String }),
  act("game", "fillRandom"),
  act("game", "beginPlay"),
  act("game", "nextRound"),
] as const;

export const TurnAct = Schema.Union(turnActs);
export type TurnAct = typeof TurnAct.Type;
export const NameGameAct = Schema.Union([...turnActs, ...nameGameOnly]);
export type NameGameAct = typeof NameGameAct.Type;
export const CharadesAct = TurnAct;
export type CharadesAct = TurnAct;

/** Every in-game action any game understands. A game refuses the ones that aren't its own. */
export const GameAct = Schema.Union([...turnActs, ...nameGameOnly, ThinkingCapAct, MoonlightAct, FamilyGameAct, TriviaAct, DoodleAct, OddOneOutAct]);
export type GameAct = typeof GameAct.Type;
export type { MoonlightAct, ThinkingCapAct, FamilyGameAct, TriviaAct, DoodleAct, OddOneOutAct };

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
