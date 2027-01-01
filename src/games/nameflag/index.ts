// Name That Flag plugged into the room: authorizes each act, hands the domain the clock, randomness
// and who's awake, and projects the per-viewer view (the only place names and answers are hidden).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { factOf, flagById, isState } from "./flags";
import { NameFlagAct, type NameFlagView } from "./protocol";

/** The room keeps game state as a mutable box; the domain value lives inside it. */
export interface NameFlagState { game: D.FlagGame }

export const Options = options({
  flags: oneOf(["climb", "famous", "world", "states"], "climb"),
  play: oneOf(["name", "four", "find"], "name"),
  rounds: oneOf([6, 9, 12, 18], 9),
  seconds: oneOf([0, 20, 30, 45, 60], 45),
  readAloud: bool(true),
});

const rng = Math.random;
const ids = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export function viewFor(g: D.FlagGame, viewer: Viewer, players: ReadonlyArray<string>): NameFlagView {
  const pid = viewerPid(viewer);
  const f = D.flagOf(g);
  const { play } = g.rules;
  const shown = g.phase !== "guess";
  const answer = pid === null ? null : D.answerOf(g, pid);
  const four = pid === null ? play !== "name" : D.picksFromFour(g, pid);
  return {
    kind: "nameflag",
    phase: g.phase,
    round: g.round,
    rounds: g.rules.rounds,
    times: D.timesAt(g.rules, g.round),
    states: isState(g.flag),
    play,
    readAloud: g.rules.readAloud,
    art: shown || play !== "find" ? f.art : null,
    name: shown || play === "find" ? f.name : null,
    choices: four ? g.choices.map((id) => (play === "find" ? flagById(id).art : flagById(id).name)) : null,
    deadline: shown ? null : g.window.timer.deadline,
    turnMs: g.rules.seconds * 1000,
    seated: g.window.seated,
    done: D.inNow(g),
    me: {
      seated: pid !== null && D.isSeated(g, pid),
      tries: (pid !== null && g.tries[pid]) || [],
      got: answer?.kind === "typed",
      pick: answer?.kind === "pick" ? g.choices.indexOf(answer.flag) : null,
    },
    result: g.result && {
      region: f.region,
      capital: f.capital ?? null,
      fact: factOf(f.id),
      target: { at: f.at, shapes: f.shapes },
      choice: g.choices.indexOf(g.flag),
      rows: pid === null ? g.result : pid in g.result ? { [pid]: g.result[pid] } : {},
    },
    standings: D.standings(g, players.filter((x) => x in g.scores)),
  };
}

export const NameFlag: GameModule<NameFlagState, NameFlagAct> = {
  id: "nameflag",
  title: "Name That Flag",
  emoji: "🚩",
  blurb: "A flag fills the TV. Type whose it is, or pick from four names for half the points. Or hear a name and find its flag.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(NameFlagAct),
  start: (ctx, raw) => ({ game: D.newGame(Options.parse(raw), ids(ctx), ctx.now, rng, seenIn(ctx, "nameflag")) }),
  dealt: (s) => [s.game.flag],
  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const g = s.game;
    switch (msg.a) {
      case "nfType": s.game = D.type(g, who.player(), msg.text, ctx.now, present(ctx)); return;
      case "nfFour": s.game = D.ask(g, who.player()); return;
      case "nfPick": s.game = D.pick(g, who.player(), msg.i, ctx.now, present(ctx)); return;
      case "nfShow": who.controllerOnly(); s.game = D.reveal(g); return;
      case "nfSkip": who.controllerOnly(); s.game = D.skip(g, ids(ctx), ctx.now, rng); return;
      case "nfNext": who.controllerOnly(); s.game = D.next(g, ids(ctx), ctx.now, rng); return;
      case "nfAgain": who.controllerOnly(); s.game = D.playAgain(g, ids(ctx), ctx.now, rng); return;
    }
  },
  tick: (ctx, s) => { s.game = D.tick(s.game, ctx.now, present(ctx)); },
  waitingOn: (_ctx, s) => (s.game.phase === "guess" ? Collect.waiting(s.game.window) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => { s.game = D.addPlayer(s.game, pid); },
  onLeave: (ctx, s, pid) => { s.game = D.removePlayer(s.game, pid, ctx.now, present(ctx)); },
  view: (ctx, s, viewer) => viewFor(s.game, viewer, ids(ctx)),
};
