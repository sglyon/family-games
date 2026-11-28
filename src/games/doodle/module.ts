// Doodle Relay as a room GameModule: routes decoded actions to the domain commands and
// projects the aggregate into each viewer's DoodleView (secrets stay on the right phone).
import { Schema } from "effect";
import type { GameModule, RoomCtx, Viewer } from "../../types";
import { DoodleAct, type BookView, type DoodleView, type PageView } from "./protocol";
import * as Relay from "./relay";

const needController = (ok: boolean) => {
  if (!ok) throw new Relay.Refusal("Only the host or helper can do that");
};

const pageView = (p: Relay.Page): PageView =>
  p.kind === "sketch"
    ? { kind: "sketch", by: p.by, sketch: p.sketch, reactions: p.reactions }
    : { kind: "guess", by: p.by, words: p.words, auto: p.auto, reactions: p.reactions };

export const DoodleRelay: GameModule<Relay.RelayState, DoodleAct> = {
  id: "doodle",
  title: "Doodle Relay",
  emoji: "✏️",
  blurb: "Draw it, guess it, pass it on. Then watch how it ends up.",
  minPlayers: 3,
  defaultOpts: { pace: "normal", crewSize: 6, starters: "simple" },
  decodeAct: Schema.decodeUnknownOption(DoodleAct),

  start(ctx, raw) {
    return Relay.newRelay(ctx.state.order.filter((id) => ctx.state.players[id]), Relay.parseOpts(raw));
  },

  tick(ctx, s) {
    Relay.tick(s, ctx);
  },

  nextAlarm: Relay.nextAlarm,

  action(ctx, s, actor, msg) {
    const ctl = ctx.isController(actor);
    const pid = actor.kind === "player" ? actor.pid : null;
    switch (msg.a) {
      case "pickStarter":
        if (pid) Relay.pickChoice(s, pid, msg.index, ctx);
        return;
      case "writeStarter":
        if (pid) Relay.pickStarter(s, pid, { text: msg.text }, ctx);
        return;
      case "pickForEveryone":
        needController(ctl);
        Relay.pickForEveryone(s, ctx);
        return;
      case "submitSketch":
        if (pid) Relay.submitSketch(s, pid, msg.book, msg.page, msg.sketch, ctx);
        return;
      case "submitGuess":
        if (pid) Relay.submitGuess(s, pid, msg.book, msg.page, msg.words, ctx);
        return;
      case "hurry":
        needController(ctl);
        Relay.hurry(s, ctx);
        return;
      case "react":
        if (pid) Relay.react(s, pid, msg.reaction);
        return;
      case "nextPage":
        needController(ctl);
        Relay.nextPage(s);
        return;
      case "skipBook":
        needController(ctl);
        Relay.skipBook(s);
        return;
      case "playAgain": {
        needController(ctl && s.phase === "over");
        const next = Relay.newRelay(ctx.state.order.filter((id) => ctx.state.players[id]), s.opts);
        Object.assign(s, next);
        return;
      }
    }
  },

  onJoin(_ctx, s, pid) {
    Relay.join(s, pid);
  },

  onLeave(ctx, s, pid) {
    Relay.leave(s, pid, ctx);
  },

  view(ctx, s, viewer) {
    return viewOf(ctx, s, viewer);
  },
};

export function viewOf(ctx: RoomCtx, s: Relay.RelayState, viewer: Viewer): DoodleView {
  const pid = viewer.kind === "player" ? viewer.pid : null;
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
      const mine = pid ? b.pages.findIndex((p) => p.by === pid) : -1;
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
