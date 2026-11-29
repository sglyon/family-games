// Family Bingo plugged into the room: authorizes each act (a phone may daub any card it carries),
// feeds the domain the clock and randomness, and projects each screen's view.
import { Schema } from "effect";
import { askerOf, bool, int, oneOf, options, rosterOf, viewerPid, refuseUnless } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import { DECKS } from "./deck";
import * as D from "./domain";
import { BingoAct, type BingoView } from "./protocol";

export interface BingoState { game: D.Bingo }

export const Options = options({
  deck: oneOf(DECKS, "animals"),
  size: oneOf([3, 4, 5], 5),
  pattern: oneOf(["line", "corners", "x", "frame", "blackout", "ladder"], "line"),
  rounds: int(1, 5, 3),
  pace: oneOf(["relaxed", "normal", "quick", "manual"], "normal"),
  autoDaub: bool(false),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw) as D.Rules;

const envOf = (ctx: RoomCtx): D.Env => ({ now: ctx.now, rng: Math.random });
const players = (ctx: RoomCtx) => rosterOf(ctx).ids();

/** The seats one phone carries: the viewer's device owner first, then their guests. */
export const seatsOf = (ctx: RoomCtx, pid: string): string[] => {
  const roster = rosterOf(ctx);
  const dev = roster.deviceOf(pid);
  return [dev, ...roster.ids().filter((id) => id !== dev && roster.deviceOf(id) === dev)];
};

export function act(ctx: RoomCtx, g: D.Bingo, actor: Actor, msg: BingoAct): D.Bingo {
  const who = askerOf(ctx, actor);
  /** A card this phone carries. */
  const card = (pid: string) => {
    refuseUnless(seatsOf(ctx, who.player()).includes(pid), "That's someone else's card");
    return pid;
  };
  switch (msg.a) {
    case "bingoDaub":
      return D.daub(g, card(msg.pid), msg.cell);
    case "bingoAuto":
      return D.setAuto(g, card(msg.pid), msg.on);
    case "bingoClaim":
      return D.claim(g, card(msg.pid), envOf(ctx));
    case "bingoNext":
      who.controllerOnly();
      return D.next(g, players(ctx), envOf(ctx));
    case "pause":
      who.controllerOnly();
      return D.togglePause(g, ctx.now);
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, players(ctx), envOf(ctx));
  }
}

const turnMs = (g: D.Bingo): number => {
  switch (g.phase) {
    case "ready": return D.READY_MS;
    case "calling": return g.called >= g.order.length ? D.LAST_CHANCE_MS : (D.callMs(g.rules.pace) ?? 0);
    case "bingo": return D.GRACE_MS;
    case "roundOver": return D.ROUND_MS;
    case "gameOver": return 0;
  }
};

export function viewFor(ctx: RoomCtx, g: D.Bingo, viewer: Viewer): BingoView {
  const pid = viewerPid(viewer);
  const called = new Set(D.calledKeys(g));
  const roster = rosterOf(ctx);
  const cards = pid === null ? [] : seatsOf(ctx, pid).flatMap((id) => {
    const c = g.cards[id];
    if (!c) return [];
    const auto = g.auto[id] ?? false;
    const cover = D.coverOf(c, called, auto);
    return [{ pid: id, cells: c.cells, daubed: cover, auto, ready: D.winningLine(g.pattern, g.rules.size, cover) !== null, claimed: g.winners.includes(id) }];
  });
  const showWins = g.phase === "bingo" || g.phase === "roundOver" || g.phase === "gameOver";
  return {
    kind: "bingo",
    phase: g.phase,
    rules: { deck: g.rules.deck, size: g.rules.size, rounds: g.rules.rounds, pace: g.rules.pace, readAloud: g.rules.readAloud },
    round: g.round,
    pattern: g.pattern,
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: turnMs(g),
    bag: [...g.order].sort((a, b) => a - b),
    calls: D.calledKeys(g),
    close: g.phase === "calling" ? D.close(g).filter((id) => roster.ids().includes(id)) : [],
    playing: Object.keys(g.cards).filter((id) => roster.ids().includes(id)).length,
    winners: g.winners,
    wins: showWins ? g.winners.slice(0, 4).flatMap((id) => (g.cards[id] ? [{ pid: id, cells: g.cards[id].cells, line: D.bingoOf(g, id) ?? [] }] : [])) : [],
    standings: D.standings(g, (id) => roster.ids().includes(id)),
    history: g.history,
    cards,
  };
}

export const Bingo: GameModule<BingoState, BingoAct> = {
  id: "bingo",
  title: "Family Bingo",
  emoji: "🎱",
  blurb: "The TV calls, you daub your card. Shout BINGO first!",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(BingoAct),
  start: (ctx, raw) => ({ game: D.start(rulesFrom(raw), players(ctx), envOf(ctx)) }),
  action: (ctx, s, actor, msg) => {
    s.game = act(ctx, s.game, actor, msg);
  },
  tick: (ctx, s) => {
    s.game = D.tick(s.game, players(ctx), envOf(ctx));
  },
  nextAlarm: (s) => D.nextAlarm(s.game),
  // Whoever has a BINGO they haven't shouted yet (a guest's card filling itself on auto dots, say).
  waitingOn: (ctx, s) =>
    s.game.phase === "calling" || s.game.phase === "bingo"
      ? players(ctx).filter((pid) => !s.game.winners.includes(pid) && D.bingoOf(s.game, pid) !== null)
      : [],
  onJoin: (ctx, s, pid) => {
    s.game = D.join(s.game, pid, envOf(ctx));
  },
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
