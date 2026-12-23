// What Doodle Relay keeps: every sketchbook, once the drawing is done. Saved when the show starts (so
// quitting halfway through it loses nothing) and again when it ends, with everyone's reactions.
import type { Person } from "../../albums/protocol";
import type { Keepsake, RoomCtx } from "../../types";
import * as Relay from "./relay";
import type { PageView } from "./protocol";

export const pageView = (p: Relay.Page): PageView =>
  p.kind === "sketch"
    ? { kind: "sketch", by: p.by, sketch: p.sketch, reactions: p.reactions }
    : { kind: "guess", by: p.by, words: p.words, auto: p.auto, reactions: p.reactions };

export const keepsakeOf = (ctx: Pick<RoomCtx, "state">, s: Relay.RelayState): Keepsake | null => {
  if (s.phase !== "reveal" && s.phase !== "over") return null;
  const books = Relay.bookOrder(s);
  if (!books.some((b) => b.pages.some((p) => p.kind === "sketch" && p.sketch))) return null; // nobody drew anything
  return {
    run: books[0].id, // book ids are made fresh for every game
    rev: s.phase === "reveal" ? 1 : 2,
    content: () => {
      const people: Record<string, Person> = {};
      for (const pid of books.flatMap((b) => [b.owner, ...b.pages.map((p) => p.by)])) {
        const p = ctx.state.players[pid] ?? s.left?.[pid];
        people[pid] = p ? { name: p.name, avatar: p.avatar } : { name: "Someone", avatar: "❔" };
      }
      return { game: "doodle", people, books: books.map((b) => ({ owner: b.owner, starter: b.starter ?? { text: "?" }, pages: b.pages.map(pageView) })) };
    },
  };
};
