// Buzzer Trivia as a room game: adapts the room to the Quiz aggregate (commands in, views out).
import { Schema } from "effect";
import { ActionError, type Actor, type GameModule, type RoomCtx, type Viewer } from "../../types";
import { CATEGORIES } from "./bank";
import * as Q from "./domain";
import { TriviaAct, type TriviaView } from "./schema";

const rosterOf = (ctx: RoomCtx): Q.Roster => ({
  ids: () => ctx.state.order.filter((id) => ctx.state.players[id]),
  connected: (pid) => ctx.connected(pid),
  name: (pid) => ctx.state.players[pid]?.name ?? "?",
  avatar: (pid) => ctx.state.players[pid]?.avatar ?? "❔",
});

const rid = () => crypto.randomUUID().slice(0, 8);

/** Run a domain command, turning its refusals into the room's user-facing errors. */
const run = (f: () => void) => {
  try {
    f();
  } catch (e) {
    if (e instanceof Q.QuizRefusal) throw new ActionError(e.message);
    throw e;
  }
};

const controllerOnly = (ctx: RoomCtx, actor: Actor) => {
  if (!ctx.isController(actor)) throw new ActionError("Only the host or helper can do that");
};

export const Trivia: GameModule<Q.Quiz, TriviaAct> = {
  id: "trivia",
  title: "Buzzer Trivia",
  emoji: "🛎️",
  blurb: "Everyone races to buzz in. Each player gets questions at their own level.",
  minPlayers: 2,
  decodeAct: Schema.decodeUnknownOption(TriviaAct),
  defaultOpts: { questions: 10, seconds: 20, teams: false },

  start(_ctx, raw) {
    return Q.newQuiz(Q.parseOpts(raw));
  },

  tick(ctx, s) {
    Q.tick(s, rosterOf(ctx), ctx.now);
  },

  nextAlarm(s) {
    return Q.nextAlarm(s);
  },

  action(ctx, s, actor, raw) {
    const msg = raw;
    const roster = rosterOf(ctx);
    const pid = actor.kind === "player" ? actor.pid : null;
    const needPlayer = () => {
      if (!pid) throw new ActionError("Do that on your phone");
      return pid;
    };
    run(() => {
      switch (msg.a) {
        case "pickLevel":
          return Q.pickLevel(s, needPlayer(), msg.tier);
        case "addQuestion":
          return Q.addQuestion(s, roster, needPlayer(), { kind: msg.kind, text: msg.text, answer: msg.answer, wrong: msg.wrong }, rid());
        case "removeQuestion":
          return Q.removeQuestion(s, pid ?? "", msg.id, ctx.isController(actor));
        case "beginQuiz":
          controllerOnly(ctx, actor);
          return Q.begin(s, roster, ctx.now, Math.random);
        case "lockIn":
          return Q.lockIn(s, roster, needPlayer(), msg.choice, ctx.now);
        case "closeQuestion":
          controllerOnly(ctx, actor);
          return Q.close(s, roster);
        case "nextQuestion":
          controllerOnly(ctx, actor);
          return Q.advance(s, roster, ctx.now);
        case "quizAgain":
          controllerOnly(ctx, actor);
          return Q.playAgain(s, roster, ctx.now, Math.random);
        case "quizSetup":
          controllerOnly(ctx, actor);
          return Q.backToSetup(s);
      }
    });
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
  const pid = viewer.kind === "player" ? viewer.pid : null;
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
  const teamTotals = Array.from({ length: ctx.state.teamCount }, (_, t) =>
    ids.filter((id) => ctx.state.players[id]?.team === t).reduce((a, id) => a + (s.scores[id] ?? 0), 0),
  );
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
