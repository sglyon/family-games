// Emoji Riddles plugged into the room: authorizes each act, feeds the domain the clock, randomness
// and who's here, and projects the per-screen view (the answer, other people's guesses and the
// choices stay on the server until they should be seen).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, rosterOf, Scores, viewerPid, Collect } from "../../kit";
import type { Actor, GameModule, RoomCtx, Viewer } from "../../types";
import * as D from "./domain";
import { EmojiAct, type EmojiView } from "./protocol";

export interface EmojiState { game: D.EmojiRiddles }

export const Options = options({
  riddles: oneOf([5, 8, 12], 8),
  seconds: oneOf([0, 45, 60, 90], 60),
  deck: oneOf(["kids", "mix", "grown"], "kids"),
  hints: oneOf(["auto", "tap", "off"], "auto"),
  own: bool(false),
  readAloud: bool(true),
});

export const rulesFrom = (raw: Record<string, unknown>): D.Rules => Options.parse(raw);

export const envOf = (ctx: RoomCtx, rng: D.Env["rng"] = Math.random): D.Env => ({
  now: ctx.now,
  rng,
  seated: rosterOf(ctx).ids(),
  present: (pid) => ctx.connected(pid),
});

export function act(ctx: RoomCtx, g: D.EmojiRiddles, actor: Actor, msg: EmojiAct): D.EmojiRiddles {
  const who = askerOf(ctx, actor);
  switch (msg.a) {
    case "erGuess":
      return D.guess(g, who.player(), msg.text, envOf(ctx));
    case "erChoices":
      return D.askChoices(g, who.player());
    case "erPick":
      return D.pick(g, who.player(), msg.i, envOf(ctx));
    case "erWrite":
      return D.write(g, who.player(), msg, envOf(ctx));
    case "erStartGuessing":
      who.controllerOnly();
      return D.startGuessing(g, envOf(ctx));
    case "erHint":
      who.controllerOnly();
      return D.hint(g);
    case "reveal":
      who.controllerOnly();
      return D.revealNow(g);
    case "next":
      who.controllerOnly();
      return D.next(g, envOf(ctx));
    case "playAgain":
      who.controllerOnly();
      return D.playAgain(g, envOf(ctx));
  }
}

const noMe: EmojiView["me"] = { seated: false, mine: false, tries: [], outcome: null, choices: null, wrote: null, ideas: [] };

export function viewFor(ctx: RoomCtx, g: D.EmojiRiddles, viewer: Viewer): EmojiView {
  const pid = viewerPid(viewer);
  const ids = rosterOf(ctx).ids();
  const base = {
    kind: "emoji" as const,
    phase: g.phase,
    rules: g.rules,
    total: g.total,
    maxHints: D.maxHints(g.rules),
    scores: g.scores,
    standings: Scores.standings(g.scores, ids),
    winners: g.phase === "gameOver" ? D.winners(g, ids) : [],
  };
  if (g.phase === "write" || !g.round) {
    const w = g.writing;
    const mine = pid !== null && w ? w.window.box[pid] : undefined;
    return {
      ...base,
      round: 0,
      riddle: null,
      hints: 0,
      nextHintAt: null,
      seated: w?.window.seated ?? [],
      done: w ? Object.keys(w.window.box) : [],
      solved: [],
      deadline: w?.window.timer.deadline ?? null,
      pausedLeft: w?.window.timer.pausedLeft ?? null,
      turnMs: D.WRITE_MS,
      me: {
        ...noMe,
        seated: pid !== null && !!w?.window.seated.includes(pid),
        wrote: mine ? { emoji: mine.emoji, answer: mine.answer, kind: mine.kind } : null,
        ideas: pid !== null ? (w?.ideas[pid] ?? []) : [],
      },
      result: null,
    };
  }
  const r = g.round;
  const out = r.result !== null;
  const h = D.hintsFor(r.riddle, out ? D.MAX_HINTS : r.hints);
  const entries = Object.entries(r.window.box);
  const solved = entries
    .filter(([, o]) => o.via === "typed" || o.right)
    .sort(([, a], [, b]) => (a.via === "typed" ? a.place : 99) - (b.via === "typed" ? b.place : 99))
    .map(([p]) => p);
  const outcome = pid !== null ? r.window.box[pid] : undefined;
  const row = out && pid !== null ? r.result!.rows.find((x) => x.pid === pid) : undefined;
  return {
    ...base,
    round: r.n,
    riddle: { emoji: r.riddle.emoji, by: r.riddle.by ?? null, label: h.label, mask: h.mask },
    hints: r.hints,
    nextHintAt: g.phase === "guess" && r.hints < D.maxHints(g.rules) ? (r.hintAt[0] ?? null) : null,
    seated: r.window.seated,
    done: Object.keys(r.window.box),
    solved,
    deadline: r.window.timer.deadline,
    pausedLeft: r.window.timer.pausedLeft,
    turnMs: g.rules.seconds * 1000,
    me:
      pid === null
        ? noMe
        : {
            ...noMe,
            seated: r.window.seated.includes(pid),
            mine: r.riddle.by === pid,
            tries: r.tries[pid] ?? [],
            outcome: outcome
              ? outcome.via === "typed"
                ? { right: true, via: "typed", place: outcome.place, points: D.typedPoints(outcome.hints, outcome.place) }
                : { right: outcome.right, via: "choice", place: null, points: outcome.right ? D.CHOICE_POINTS : 0 }
              : null,
            choices: r.asked.includes(pid) ? r.choices : null,
            ideas: [],
          },
    result: out ? { answer: r.riddle.answer, rows: r.result!.rows, misses: r.result!.misses, writer: r.result!.writer } : null,
  };
}

export const EmojiRiddles: GameModule<EmojiState, EmojiAct> = {
  id: "emoji",
  title: "Emoji Riddles",
  emoji: "🧩",
  blurb: "The TV spells something out in emoji. Type what it is, fast.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(EmojiAct),
  start: (ctx, raw) => ({ game: D.start(rulesFrom(raw), envOf(ctx), seenIn(ctx, "emoji")) }),
  dealt: (s) => D.dealt(s.game),
  action: (ctx, s, actor, msg) => {
    s.game = act(ctx, s.game, actor, msg);
  },
  tick: (ctx, s) => {
    s.game = D.tick(s.game, envOf(ctx));
  },
  waitingOn: (_ctx, s) => (s.game.phase === "write" && s.game.writing ? Collect.waiting(s.game.writing.window) : s.game.phase === "guess" && s.game.round ? Collect.waiting(s.game.round.window) : []),
  nextAlarm: (s) => D.nextAlarm(s.game),
  onLeave: (ctx, s, pid) => {
    s.game = D.playerLeft(s.game, pid, envOf(ctx));
  },
  view: (ctx, s, viewer) => viewFor(ctx, s.game, viewer),
};
