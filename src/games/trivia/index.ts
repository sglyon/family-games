// Buzzer Trivia as a room game: adapts the room to the Quiz aggregate (commands in, views out).
import { Schema } from "effect";
import { seenIn, askerOf, rid, rosterOf, Scores, viewerPid } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import { CATEGORIES } from "./bank";
import * as Q from "./domain";
import { TriviaAct, type TriviaView } from "./schema";

export const Trivia: GameModule<Q.Quiz, TriviaAct> = {
  id: "trivia",
  title: "Buzzer Trivia",
  emoji: "🛎️",
  blurb: "Everyone races to buzz in. Each player gets questions at their own level.",
  minPlayers: 2,
  decodeAct: Schema.decodeUnknownOption(TriviaAct),
  defaultOpts: Q.Options.defaults,

  start(ctx, raw) {
    return Q.newQuiz(Q.parseOpts(raw), seenIn(ctx, "trivia"));
  },

  dealt: Q.dealt,

  tick(ctx, s) {
    Q.tick(s, rosterOf(ctx), ctx.now);
  },

  nextAlarm(s) {
    return Q.nextAlarm(s);
  },

  action(ctx, s, actor, raw) {
    const msg = raw;
    const roster = rosterOf(ctx);
    const who = askerOf(ctx, actor);
    switch (msg.a) {
      case "pickLevel":
        return Q.pickLevel(s, who.player(), msg.tier);
      case "addQuestion":
        return Q.addQuestion(s, roster, who.player(), { kind: msg.kind, text: msg.text, answer: msg.answer, wrong: msg.wrong }, rid());
      case "removeQuestion":
        return Q.removeQuestion(s, who.pid ?? "", msg.id, who.controller);
      case "beginQuiz":
        who.controllerOnly();
        return Q.begin(s, roster, ctx.now, Math.random);
      case "lockIn":
        return Q.lockIn(s, roster, who.player(), msg.choice, ctx.now);
      case "closeQuestion":
        who.controllerOnly();
        return Q.close(s, roster);
      case "nextQuestion":
        who.controllerOnly();
        return Q.advance(s, roster, ctx.now);
      case "quizAgain":
        who.controllerOnly();
        return Q.playAgain(s, roster, ctx.now, Math.random);
      case "quizSetup":
        who.controllerOnly();
        return Q.backToSetup(s);
    }
  },

  onLeave(ctx, s, pid) {
    Q.playerLeft(s, rosterOf(ctx), pid);
  },

  view(ctx, s, viewer): TriviaView {
    return project(ctx, s, viewer);
  },
};

/** The read side: what one screen may see. Phones see only their own level's card, and no
 *  right answers or other players' choices until the slot is revealed. */
export const project = (ctx: RoomCtx, s: Q.Quiz, viewer: Viewer): TriviaView => {
  const roster = rosterOf(ctx);
  const ids = roster.ids();
  const pid = viewerPid(viewer);
  const myLevel = pid ? (s.levels[pid] ?? null) : null;
  const revealed = s.phase === "reveal" || s.phase === "final";
  const slot = s.phase === "setup" ? null : Q.currentSlot(s);

  const card = (q: Q.Question, tiers: Q.Tier[]) => ({
    tiers,
    text: q.text,
    pic: q.pic,
    choices: q.choices,
    correct: revealed ? q.correct : null,
  });
  const inPlay = Q.TIER_IDS.filter((t) => ids.some((id) => s.levels[id] === t));
  const cards = !slot
    ? []
    : slot.kind === "family"
      ? [card(slot.q, [...Q.TIER_IDS])]
      : pid
        ? myLevel ? [card(slot.byTier[myLevel], [myLevel])] : []
        : (inPlay.length ? inPlay : [...Q.TIER_IDS]).map((t) => card(slot.byTier[t], [t]));

  const customBy: Record<string, number> = {};
  for (const c of s.custom) customBy[c.author] = (customBy[c.author] ?? 0) + 1;
  const teamTotals = Scores.teamTotals(s.scores, ids, roster.teamOf, ctx.state.teamCount);
  const cat = slot?.kind === "bank" ? CATEGORIES.find((c) => c.id === slot.cat) ?? null : null;

  return {
    kind: "trivia",
    phase: s.phase,
    opts: s.opts,
    levels: Q.TIER_IDS.map((t) => ({ id: t, name: Q.LEVELS[t].name, emoji: Q.LEVELS[t].emoji, ages: Q.LEVELS[t].ages })),
    playerLevels: Object.fromEntries(ids.filter((id) => s.levels[id]).map((id) => [id, s.levels[id]])),
    myLevel,
    customCount: s.custom.length,
    customBy,
    myCustom: pid
      ? s.custom.filter((c) => c.author === pid).map((c) => ({ id: c.id, kind: c.kind, text: c.text, answer: c.kind === "who" ? roster.name(c.answer) : c.answer }))
      : [],
    maxCustomEach: Q.MAX_CUSTOM_EACH,
    idx: s.idx,
    total: s.slots.length,
    slot: slot ? { kind: slot.kind, cat: cat ? { name: cat.name, emoji: cat.emoji } : null, author: slot.kind === "family" ? slot.author : null, cards } : null,
    deadline: s.phase === "question" ? s.closesAt : null,
    deadlines: s.deadlines,
    openedAt: s.openedAt,
    answered: Object.keys(s.answers),
    canAnswer: pid ? Q.canAnswer(s, pid) : false,
    myAnswer: pid ? (s.answers[pid]?.choice ?? null) : null,
    outcomes: revealed ? s.outcomes : {},
    standings: Q.standings(s, ids),
    teamTotals,
    controller: ctx.isController(viewer),
  };
};
