// Doodle Relay as a room GameModule: routes decoded actions to the domain commands and
// projects the aggregate into each viewer's DoodleView (secrets stay on the right phone).
import { Schema } from "effect";
import { askerOf, CONTROLLER_ONLY, dealtFrom, rosterOf, viewerPid } from "../../kit";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import { DoodleAct, type BookView, type DoodleView } from "./protocol";
import { keepsakeOf, pageView } from "./keepsake";
import * as Relay from "./relay";

/** The starter cards this room has already been dealt, so no game repeats another's. */
const dealtOf = (ctx: RoomCtx, opts: Relay.RelayState["opts"]) => dealtFrom(ctx.state, `doodle:${opts.starters}`);

export const DoodleRelay: GameModule<Relay.RelayState, DoodleAct> = {
  id: "doodle",
  title: "Doodle Relay",
  emoji: "✏️",
  blurb: "Draw it, guess it, pass it on. Then watch how it ends up.",
  minPlayers: 3,
  defaultOpts: Relay.Options.defaults,
  decodeAct: Schema.decodeUnknownOption(DoodleAct),

  start(ctx, raw) {
    const opts = Relay.parseOpts(raw);
    return Relay.newRelay(rosterOf(ctx).ids(), opts, undefined, dealtOf(ctx, opts));
  },

  tick(ctx, s) {
    Relay.tick(s, ctx);
    Relay.lastCall(s, rosterOf(ctx).connected, ctx);
  },

  waitingOn: (_ctx, s) => (s.phase === "pick" ? Object.values(s.books).filter((b) => !b.starter).map((b) => b.owner) : s.phase === "play" ? s.crews.flat().filter((p) => Relay.taskOf(s, p) !== null) : []),
  nextAlarm: Relay.nextAlarm,
  quiet: (msg) => msg.a === "draftSketch",
  keepsake: keepsakeOf,

  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const pid = who.pid;
    switch (msg.a) {
      case "pickStarter":
        if (pid) Relay.pickChoice(s, pid, msg.index, ctx);
        return;
      case "writeStarter":
        if (pid) Relay.pickStarter(s, pid, { text: msg.text }, ctx);
        return;
      case "pickForEveryone":
        who.controllerOnly();
        Relay.pickForEveryone(s, ctx);
        return;
      case "submitSketch":
        if (pid) Relay.submitSketch(s, pid, msg.book, msg.page, msg.sketch, ctx);
        return;
      case "draftSketch":
        if (pid) Relay.draftSketch(s, pid, msg.book, msg.page, msg.sketch);
        return;
      case "submitGuess":
        if (pid) Relay.submitGuess(s, pid, msg.book, msg.page, msg.words, ctx);
        return;
      case "hurry":
        who.controllerOnly();
        Relay.hurry(s, ctx);
        return;
      case "react":
        if (pid) Relay.react(s, pid, msg.reaction);
        return;
      case "nextPage":
        who.controllerOnly();
        Relay.nextPage(s);
        return;
      case "skipBook":
        who.controllerOnly();
        Relay.skipBook(s);
        return;
      case "playAgain": {
        who.controllerOnly();
        if (s.phase !== "over") throw new Relay.Refusal(CONTROLLER_ONLY);
        const next = Relay.newRelay(rosterOf(ctx).ids(), s.opts, undefined, dealtOf(ctx, s.opts));
        Object.assign(s, next);
        return;
      }
    }
  },

  onJoin(ctx, s, pid) {
    Relay.join(s, pid, dealtOf(ctx, s.opts));
  },

  onLeave(ctx, s, pid) {
    Relay.leave(s, pid, ctx, ctx.state.players[pid]);
  },

  view(ctx, s, viewer) {
    return viewOf(ctx, s, viewer);
  },
};

export function viewOf(ctx: RoomCtx, s: Relay.RelayState, viewer: Viewer): DoodleView {
  const pid = viewerPid(viewer);
  const playing = pid !== null && Relay.isPlaying(s, pid);
  const common = {
    kind: "doodle" as const,
    opts: s.opts,
    controller: ctx.isController(viewer),
    playing,
    crews: s.crews.map((crew) => ({
      members: crew.map((m) => ({
        pid: m,
        done:
          s.phase === "pick"
            ? !!s.books[s.bookOf[m]]?.starter
            : s.phase === "play"
              ? Relay.taskOf(s, m) === null
              : true,
      })),
    })),
  };
  switch (s.phase) {
    case "pick": {
      const b = pid ? s.books[s.bookOf[pid]] : undefined;
      return { ...common, phase: "pick", choices: pid ? (s.choices[pid] ?? []) : [], picked: b?.starter ?? null };
    }
    case "play": {
      const t = pid ? Relay.taskOf(s, pid) : null;
      return {
        ...common,
        phase: "play",
        step: s.step,
        steps: Relay.stepsOf(s),
        stepKind: Relay.kindOf(s.step),
        deadline: s.deadline,
        stepMs: s.deadline === null ? null : Math.max(Relay.stepMs(s) ?? 0, Relay.HURRY_MS),
        task: !t
          ? null
          : t.kind === "sketch"
            ? { kind: "sketch", book: t.book.id, page: t.page, words: t.words }
            : { kind: "guess", book: t.book.id, page: t.page, sketch: t.sketch },
      };
    }
    case "reveal": {
      const books = Relay.bookOrder(s);
      const b = books[s.show.book];
      // The TV gets every page shown so far; a phone only the one on show (keeps sockets light).
      const from = pid === null ? 0 : Math.max(0, s.show.page);
      const book: BookView = {
        id: b.id,
        owner: b.owner,
        starter: b.starter ?? { text: "?" },
        from,
        pages: b.pages.slice(from, s.show.page + 1).map(pageView),
        total: b.pages.length,
        shown: s.show.page,
      };
      // with fewer players than pages you're in a book more than once: the page on show wins
      const mine = !pid ? -1 : b.pages[s.show.page]?.by === pid ? s.show.page : b.pages.findIndex((p) => p.by === pid);
      return {
        ...common,
        phase: "reveal",
        bookIndex: s.show.book,
        bookCount: books.length,
        book,
        myPage: b.owner === pid ? -1 : mine >= 0 ? mine : null,
        reactionsLeft: pid ? Relay.reactionsLeft(s, pid) : 0,
      };
    }
    case "over":
      return {
        ...common,
        phase: "over",
        favorites: Relay.favorites(s).map((f) => ({ owner: f.book.owner, starter: f.book.starter ?? { text: "?" }, page: pageView(f.page) })),
        books: Relay.bookOrder(s).map((b) => ({ owner: b.owner, starter: b.starter ?? { text: "?" }, ending: Relay.endingOf(b) })),
      };
  }
}
