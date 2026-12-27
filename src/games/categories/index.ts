// Categories as a room game: authorizes each act, feeds the domain the clock, randomness and
// who's awake, and projects per viewer (the only place sheets are kept from other screens).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { CategoriesAct, type CategoriesView } from "./protocol";

const rng: () => number = Math.random;
const players = (ctx: RoomCtx) => rosterOf(ctx).ids();
const present = (ctx: RoomCtx): D.Present => (pid) => ctx.connected(pid);

export const Options = options({
  deck: oneOf(["easy", "mixed", "tricky"], "easy"),
  count: oneOf([4, 6, 8, 10], 6),
  seconds: oneOf([60, 90, 120, 180, 0], 120),
  rounds: oneOf([1, 2, 3, 5], 3),
  matches: bool(false),
  readAloud: bool(true),
});
export type Opts = ReturnType<typeof Options.parse>;

interface State extends D.CategoriesGame { readAloud: boolean }

function act(ctx: RoomCtx, g: State, actor: Actor, msg: CategoriesAct): void {
  const who = askerOf(ctx, actor);
  switch (msg.a) {
    case "fill":
      return D.fill(g, who.player(), msg.cat, msg.text);
    case "finish":
      return D.finish(g, who.player(), msg.answers, ctx.now, present(ctx));
    case "veto":
      return D.veto(g, who.player(), msg.key);
    case "timesUp":
      who.controllerOnly();
      return D.beginReview(g);
    case "rule":
      who.controllerOnly();
      return D.rule(g, msg.key);
    case "nextCat":
      who.controllerOnly();
      return D.nextCategory(g);
    case "prevCat":
      who.controllerOnly();
      return D.prevCategory(g);
    case "nextRound":
      who.controllerOnly();
      return D.nextRound(g, players(ctx), ctx.now, rng);
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, players(ctx), ctx.now, rng);
  }
}

export function viewFor(g: State, viewer: Viewer): CategoriesView {
  const pid = viewerPid(viewer);
  const r = g.r;
  const reviewing = g.phase === "review";
  const groups = reviewing ? D.groupsFor(g, r.review) : [];
  const answered = new Set(groups.flatMap((x) => x.authors));
  return {
    kind: "categories",
    phase: g.phase,
    round: g.round,
    rounds: g.rules.rounds,
    matches: g.rules.matches,
    readAloud: g.readAloud,
    letter: r.letter,
    cats: r.cats,
    rollUntil: g.rollUntil,
    deadline: g.phase === "write" ? r.window.timer.deadline : null,
    turnMs: g.rules.seconds * 1000,
    seated: r.seated,
    done: Object.keys(r.window.box),
    filled: Object.fromEntries(r.seated.map((p) => [p, (r.sheets[p] ?? []).filter((t) => t.trim()).length])),
    review: r.review,
    groups: groups.map((x) => ({
      key: x.key, text: x.text, authors: x.authors, letterOk: x.letterOk, vetoes: x.vetoes.length,
      needed: D.vetoesNeeded(r.seated.length, x.authors.length), ruling: x.ruling, valid: x.valid, points: x.points,
    })),
    blanks: reviewing ? r.seated.filter((p) => !answered.has(p)) : [],
    deltas: g.phase === "result" || g.phase === "gameOver" ? r.deltas : {},
    scores: g.scores,
    me: {
      seated: pid !== null && r.seated.includes(pid),
      sheet: pid !== null ? (r.sheets[pid] ?? []) : [],
      vetoed: pid !== null ? groups.filter((x) => x.vetoes.includes(pid)).map((x) => x.key) : [],
    },
  };
}

export const Categories: GameModule<State, CategoriesAct> = {
  id: "categories",
  title: "Categories",
  emoji: "🔤",
  blurb: "One letter, a list of categories. Think of answers nobody else will.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(CategoriesAct),
  dealt: (g) => g.usedCats,
  start: (ctx, raw) => {
    const { readAloud, ...rules } = Options.parse(raw);
    return { ...D.newGame(rules, players(ctx), ctx.now, rng, seenIn(ctx, "categories")), readAloud };
  },
  action: (ctx, g, actor, msg) => act(ctx, g, actor, msg),
  tick: (ctx, g) => D.tick(g, ctx.now, present(ctx)),
  waitingOn: (_ctx, g) => (g.phase === "write" ? Collect.waiting(g.r.window) : []),
  nextAlarm: (g) => D.nextAlarm(g),
  onJoin: (_ctx, g, pid) => D.addPlayer(g, pid),
  onLeave: (ctx, g, pid) => D.removePlayer(g, pid, ctx.now, present(ctx)),
  view: (_ctx, g, viewer) => viewFor(g, viewer),
};
