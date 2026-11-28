// Who Said It? plugged into the room: translates socket actions into domain commands,
// applies them to the round, and projects a per-viewer view (who wrote what stays secret).
import { Result, Schema } from "effect";
import { ActionError, type Actor, type GameModule, type RoomCtx, type Viewer } from "../../types";
import * as D from "./domain";
import { PICS, type PicSet } from "./prompts";
import { FamilyGameAct, type FamilyGameView } from "./schema";

const isAct = Schema.is(FamilyGameAct);
const env = (ctx: RoomCtx): D.Env => ({ now: ctx.now, random: Math.random });

/** The room hands us its own mutable copy of the state; swap in the next state in place. */
const commit = (s: D.RoundState, next: D.RoundState) => void Object.assign(s, next);

const toCommand = (ctx: RoomCtx, actor: Actor, msg: FamilyGameAct): D.Command => {
  const pid = actor.kind === "player" ? actor.pid : null;
  const player = () => {
    if (!pid) throw new ActionError("That's for phones");
    return pid;
  };
  const controller = () => {
    if (!ctx.isController(actor)) throw new ActionError("Only the host or helper can do that");
  };
  switch (msg.a) {
    case "answer": return D.Command.SubmitAnswer({ pid: player(), text: msg.text, emoji: msg.emoji });
    case "unanswer": return D.Command.WithdrawAnswer({ pid: player() });
    case "pickAnswer": return D.Command.PickAnswer({ pid: player(), answer: msg.answer });
    case "askPlayer": return D.Command.AskPlayer({ pid: player(), target: msg.target, answer: msg.answer, turn: msg.turn });
    case "newQuestion": return controller(), D.Command.NewQuestion();
    case "startReading": return controller(), D.Command.StartReading();
    case "readAgain": return controller(), D.Command.ReadAgain();
    case "startGuessing": return controller(), D.Command.StartGuessing();
    case "continueReveal": return controller(), D.Command.Continue();
    case "passTurn": return controller(), D.Command.PassTurn();
    case "nextQuestion": return controller(), D.Command.NextRound();
  }
};

const run = (ctx: RoomCtx, s: D.RoundState, cmd: D.Command) =>
  Result.match(D.handle(s, cmd, env(ctx)), {
    onSuccess: (next) => commit(s, next),
    onFailure: (r) => {
      throw new ActionError(r.message);
    },
  });

export const FamilyGame: GameModule<D.RoundState> = {
  id: "familygame",
  title: "Who Said It?",
  emoji: "🗣️",
  blurb: "Everyone answers in secret. Guess who said what to win them over to your family.",
  minPlayers: 3,
  decodeAct: Schema.decodeUnknownOption(FamilyGameAct),
  defaultOpts: { readAloud: true, pictures: true },

  start(ctx, raw) {
    return D.start(env(ctx), { readAloud: raw.readAloud !== false, pictures: raw.pictures !== false });
  },

  action(ctx, s, actor, msg) {
    if (!isAct(msg)) throw new ActionError("Not in this game");
    run(ctx, s, toCommand(ctx, actor, msg));
  },

  tick(ctx, s) {
    // timers can chain (e.g. a reveal ends right as a round is won), so drain them
    for (let i = 0; i < 4; i++) {
      const events = D.due(s, env(ctx));
      if (!events.length) return;
      commit(s, D.evolveAll(s, events));
    }
  },

  nextAlarm: (s) => D.nextDueAt(s),

  onLeave(ctx, s, pid) {
    run(ctx, s, D.Command.RemovePlayer({ pid }));
  },

  view(ctx, s, viewer: Viewer): FamilyGameView {
    const pid = viewer.kind === "player" ? viewer.pid : null;
    const writing = s.phase === "write";
    const mine = pid ? s.answers[pid] : undefined;
    const byAnswer = new Map(Object.entries(s.answers).map(([p, a]) => [a.id, { p, a }]));
    const pics = s.opts.pictures && s.prompt.pics ? PICS[s.prompt.pics as PicSet] ?? [] : [];
    return {
      kind: "familygame",
      phase: s.phase,
      opts: s.opts,
      round: s.round,
      question: s.prompt.text,
      pics,
      answered: Object.keys(s.answers),
      answerCount: Object.keys(s.answers).length,
      myAnswer: mine ? { text: mine.text, emoji: mine.emoji } : null,
      answers: writing
        ? []
        : s.order.flatMap((id) => {
            const hit = byAnswer.get(id);
            if (!hit) return [];
            return [{ id, text: hit.a.text, emoji: hit.a.emoji, by: s.crossed.includes(id) ? hit.p : null }];
          }),
      families: Object.entries(s.families).map(([head, members]) => ({ head, members })),
      guesser: s.guesser,
      isGuesser: pid !== null && pid === s.guesser,
      pick: s.pick,
      last: s.last,
      winner: s.winner,
      wins: s.wins,
      catches: s.catches,
      turn: s.turn,
      readAt: s.readAt,
      readStepMs: D.READ_STEP_MS,
      deadline: D.nextDueAt(s),
      controller: ctx.isController(viewer),
    };
  },
};
