// Story Chain as a room game: authorizes each act, hands the domain its Env, and projects the
// per-viewer view. This projection is the only place lines are filtered.
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, viewerPid, Collect } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { StoryChainAct, type StoryChainView, type StoryText } from "./protocol";

export interface StoryChainState { game: D.StoryChain }

export const Options = options({
  lines: oneOf([6, 8, 10, 12], 8),
  perStory: oneOf([3, 4, 5, 6], 4),
  seconds: oneOf([45, 60, 90, 0], 60),
  vote: bool(true),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

const env = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => ({ now: ctx.now, rng, roster: rosterOf(ctx), seen: seenIn(ctx, "storychain") });

export function decide(ctx: RoomCtx, g: D.StoryChain, actor: Actor, msg: StoryChainAct, rng?: D.Env["rng"]): D.StoryChain {
  const who = askerOf(ctx, actor);
  const e = env(ctx, rng);
  switch (msg.a) {
    case "scLine": return D.addLine(g, who.player(), msg.text, e);
    case "scVote": return D.voteFunniest(g, who.player(), msg.story, e);
    case "scSkip": who.controllerOnly(); return D.skipTurn(g, msg.story, e);
    case "scNext": who.controllerOnly(); return D.readNext(g, e);
    case "scAgain": who.controllerOnly(); return D.readAgain(g, e);
    case "scCloseVote": who.controllerOnly(); return D.closeVote(g);
    case "scPlayAgain": who.controllerOnly(); return D.playAgain(g, e);
  }
}

const text = (s: D.Story): StoryText => ({ id: s.id, writers: [...s.writers], lines: s.lines.map((l) => ({ ...l })) });

export function viewFor(_ctx: RoomCtx, g: D.StoryChain, viewer: Viewer): StoryChainView {
  const pid = viewerPid(viewer);
  const mine = pid !== null ? D.storyOf(g, pid) : undefined;
  const held = pid !== null ? D.storyHeldBy(g, pid) : undefined;
  const told = g.phase === "write" ? [] : g.phase === "read" ? g.stories.slice(0, g.show + 1) : g.stories;
  const onShow = g.phase === "read" ? g.stories[g.show] : undefined;
  const prev = held ? D.lastLine(held) : undefined;
  return {
    kind: "storychain",
    phase: g.phase,
    readAloud: g.rules.readAloud,
    turnMs: g.rules.seconds * 1000,
    tracks: g.stories.map((s) => ({
      id: s.id, writers: [...s.writers], length: s.length, written: s.lines.length, turn: s.turn, deadline: s.timer.deadline, pausedLeft: s.timer.pausedLeft,
    })),
    told: told.map(text),
    show: onShow
      ? { id: onShow.id, of: g.stories.length, at: g.shownAt, times: D.readTimes(onShow, g.shownAt), endsAt: D.readEnd(onShow, g.shownAt) }
      : null,
    voters: g.vote.seated.slice(),
    voted: Object.keys(g.vote.box),
    deadline:
      g.phase === "write"
        ? (held?.timer.deadline ?? D.nextAlarm(g))
        : onShow
          ? D.readEnd(onShow, g.shownAt)
          : g.phase === "vote"
            ? g.vote.timer.deadline
            : null,
    votes: g.phase === "end" ? D.tallyOf(g) : {},
    funniest: D.funniest(g),
    me: {
      story: mine?.id ?? null,
      writing: held
        ? {
            story: held.id,
            place: D.placeOf(held),
            line: held.lines.length + 1,
            of: held.length,
            prev: prev?.text ?? null,
            sparks: [...held.sparks],
            deadline: held.timer.deadline,
            pausedLeft: held.timer.pausedLeft,
          }
        : null,
      upIn: mine && pid !== null && g.phase === "write" ? D.turnsUntil(mine, pid) : null,
      wrote: pid !== null ? g.stories.reduce((n, s) => n + s.lines.filter((l) => l.by === pid).length, 0) : 0,
      vote: pid !== null && g.phase !== "write" ? (Collect.has(g.vote, pid) ? g.vote.box[pid] : null) : null,
    },
  };
}

export const StoryChain: GameModule<StoryChainState, StoryChainAct> = {
  id: "storychain",
  title: "Story Chain",
  emoji: "📜",
  blurb: "Pass a story around, one line each. You only see the line before yours. Then the TV reads it all.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(StoryChainAct),
  start: (ctx, opts) => ({ game: D.newGame(rulesFrom(opts), env(ctx)) }),
  dealt: (s) => s.game.stories.flatMap((x) => x.sparks),
  action: (ctx, s, actor, msg) => void (s.game = decide(ctx, s.game, actor, msg)),
  tick: (ctx, s) => void (s.game = D.settle(s.game, env(ctx))),
  waitingOn: (_ctx, s) => (s.game.phase === "write" ? s.game.stories.flatMap((x) => (x.turn ? [x.turn] : [])) : s.game.phase === "vote" ? Collect.waiting(s.game.vote) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onJoin: (_ctx, s, pid) => void (s.game = D.playerJoined(s.game, pid)),
  onLeave: (ctx, s, pid) => void (s.game = D.playerLeft(s.game, pid, env(ctx))),
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
