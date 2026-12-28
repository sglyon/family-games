// Pin Drop plugged into the room: authorizes each act, hands the domain the clock, randomness and
// who's awake, and projects the per-viewer view (the only place pins and answers are hidden).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { LEVELS } from "./places";
import { PinDropAct, type PinDropView } from "./protocol";

/** The room keeps game state as a mutable box; the domain value lives inside it. */
export interface PinDropState { game: D.PinDrop }

export const Options = options({
  level: oneOf(["climb", ...LEVELS], "climb"),
  places: oneOf(["famous", "all"], "famous"),
  borders: bool(true),
  rounds: oneOf([5, 10, 15], 10),
  seconds: oneOf([0, 20, 30, 45, 60], 45),
  readAloud: bool(true),
});

const rng = Math.random;
const ids = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export function viewFor(g: D.PinDrop, viewer: Viewer, players: ReadonlyArray<string>): PinDropView {
  const pid = viewerPid(viewer);
  const p = D.placeOf(g);
  const r = g.phase === "pin" ? null : g.result;
  return {
    kind: "pindrop",
    phase: g.phase,
    round: g.round,
    rounds: g.rules.rounds,
    climb: g.rules.level === "climb",
    level: p.level,
    times: D.timesAt(g.rules, g.round),
    map: D.mapOf(p.level),
    borders: g.rules.borders,
    readAloud: g.rules.readAloud,
    place: { id: p.id, name: p.name, where: p.where, emoji: p.emoji },
    deadline: g.phase === "pin" ? g.window.timer.deadline : null,
    turnMs: g.rules.seconds * 1000,
    seated: g.window.seated,
    done: D.lockedNow(g),
    me: { seated: pid !== null && D.isSeated(g, pid), pin: (pid !== null && g.pins[pid]) || null, locked: pid !== null && D.isLocked(g, pid) },
    result: r && {
      target: { at: p.at, shapes: p.shapes, russia: p.russia, ocean: p.ocean },
      rows: pid === null ? r.rows : pid in r.rows ? { [pid]: r.rows[pid] } : {},
      best: r.best,
    },
    standings: D.standings(g, players.filter((x) => x in g.scores)),
  };
}

export const PinDrop: GameModule<PinDropState, PinDropAct> = {
  id: "pindrop",
  title: "Pin Drop",
  emoji: "📍",
  blurb: "The TV names a place. Everyone taps where they think it is on their own map, and the closest pin scores most.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(PinDropAct),
  start: (ctx, raw) => ({ game: D.newGame(Options.parse(raw), ids(ctx), ctx.now, rng, seenIn(ctx, "pindrop")) }),
  dealt: (s) => [s.game.place],
  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const g = s.game;
    switch (msg.a) {
      case "pdPin": s.game = D.pin(g, who.player(), msg.at); return;
      case "pdLock": s.game = D.lock(g, who.player(), present(ctx), ctx.now); return;
      case "pdMove": s.game = D.unlock(g, who.player()); return;
      case "pdShow": who.controllerOnly(); s.game = D.reveal(g); return;
      case "pdSkip": who.controllerOnly(); s.game = D.skip(g, ids(ctx), ctx.now, rng); return;
      case "pdNext": who.controllerOnly(); s.game = D.next(g, ids(ctx), ctx.now, rng); return;
      case "pdAgain": who.controllerOnly(); s.game = D.playAgain(g, ids(ctx), ctx.now, rng); return;
    }
  },
  tick: (ctx, s) => { s.game = D.tick(s.game, ctx.now, present(ctx)); },
  waitingOn: (_ctx, s) => (s.game.phase === "pin" ? Collect.waiting(s.game.window) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => { s.game = D.addPlayer(s.game, pid); },
  onLeave: (ctx, s, pid) => { s.game = D.removePlayer(s.game, pid, ctx.now, present(ctx)); },
  view: (ctx, s, viewer) => viewFor(s.game, viewer, ids(ctx)),
};
