// Word Chain plugged into the room: authorizes each act, feeds the domain the clock, randomness
// and who's awake, and projects the per-screen view (picture cards go only to the phone whose
// turn it is).
import { Schema } from "effect";
import { askerOf, bool, oneOf, options, rosterOf, viewerPid } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { WordChainAct, type WordChainView } from "./protocol";
import { CATEGORIES } from "./words";

export interface WordChainState { game: D.WordChain }

export const Options = options({
  seconds: oneOf([10, 15, 20, 30, 45], 20),
  lives: oneOf([1, 2, 3], 2),
  category: oneOf(["mix", "animals", "food", "things", "anything"], "mix"),
  speedUp: bool(true),
  pictures: bool(true),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

/** How many links of the chain screens get. */
export const SHOWN_LINKS = 12;

export const envOf = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => ({ now: ctx.now, rng, present: (pid) => ctx.connected(pid) });

export function act(ctx: RoomCtx, g: D.WordChain, actor: Actor, msg: WordChainAct): D.WordChain {
  const who = askerOf(ctx, actor);
  const env = envOf(ctx);
  switch (msg.a) {
    case "wcPlay":
      return D.play(g, who.player(), msg.text, env);
    case "wcBoo":
      return D.boo(g, who.player(), env);
    case "wcHelp":
      return D.setHelp(g, who.player(), msg.on);
    case "wcStrike":
      who.controllerOnly();
      return D.strike(g, env);
    case "wcGo":
      who.controllerOnly();
      return D.go(g, env);
    case "pause":
      who.controllerOnly();
      return D.pause(g, ctx.now);
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, rosterOf(ctx).ids(), env);
  }
}

export function viewFor(ctx: RoomCtx, g: D.WordChain, viewer: Viewer): WordChainView {
  const pid = viewerPid(viewer);
  const cat = CATEGORIES[g.category];
  const seated = pid !== null && g.seats.includes(pid);
  const help = pid !== null && g.help.includes(pid);
  const present = (p: string) => ctx.connected(p);
  return {
    kind: "wordchain",
    phase: g.phase,
    rules: g.rules,
    category: { id: cat.id, label: cat.label, emoji: cat.emoji, prompt: cat.prompt },
    letter: g.letter,
    turn: g.turn,
    deadline: g.timer.deadline,
    pausedLeft: g.timer.pausedLeft,
    turnMs: g.turnMs,
    seats: g.seats.map((p) => ({ pid: p, lives: g.lives[p] ?? 0 })),
    links: g.links.slice(-SHOWN_LINKS),
    chainLength: g.links.length,
    boos: g.boos.filter(present).length,
    boosNeeded: D.boosNeeded(g, present),
    canBoo: D.canBoo(g),
    oops: g.oops,
    winner: g.winner,
    places: g.phase === "gameOver" ? D.finishOrder(g) : [],
    wordsBy: g.wordsBy,
    longest: g.longest,
    me: {
      seated,
      lives: pid !== null ? (g.lives[pid] ?? 0) : 0,
      help,
      booed: pid !== null && g.boos.includes(pid),
      cards: help && g.phase === "turn" && g.turn === pid ? g.cards.map((c) => ({ text: c.text, emoji: c.emoji })) : [],
    },
  };
}

export const WordChain: GameModule<WordChainState, WordChainAct> = {
  id: "wordchain",
  title: "Word Chain",
  emoji: "🔗",
  blurb: "Say a word that starts with the last letter of the one before. Don't drop the chain!",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(WordChainAct),
  start: (ctx, raw) => ({ game: D.start(rulesFrom(raw), rosterOf(ctx).ids(), envOf(ctx)) }),
  action: (ctx, s, actor, msg) => {
    s.game = act(ctx, s.game, actor, msg);
  },
  tick: (ctx, s) => {
    s.game = D.tick(s.game, envOf(ctx));
  },
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => {
    s.game = D.playerJoined(s.game, pid);
  },
  onLeave: (ctx, s, pid) => {
    s.game = D.playerLeft(s.game, pid, envOf(ctx));
  },
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
