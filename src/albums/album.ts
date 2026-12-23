import { DurableObject } from "cloudflare:workers";
import type { Album as AlbumDoc, AlbumBook, AlbumCard, AlbumContent } from "./protocol";
import type { Sketch } from "../games/doodle/protocol";

interface Meta {
  key: string;
  room: string; // the room it was played in, told when the album is deleted
  rev: number;
  playedAt: number;
  game: AlbumContent["game"];
  people: AlbumContent["people"];
  drawings: number;
  cover: Sketch | null;
}

export interface AlbumSave {
  key: string;
  room: string;
  playedAt: number;
  /** Goes up as the game gets further (the show starts, the show ends). */
  rev: number;
  /** The room has never saved this one. A later save must find the album: if it's gone, someone
   *  deleted it, and it stays deleted. */
  first: boolean;
  content: AlbumContent;
}

const BOOK = "book:"; // one storage value per book: a whole album can outgrow the 2 MB value limit

/** The page the crowd liked best, else the first drawing there is. */
export const coverOf = (books: ReadonlyArray<AlbumBook>): Sketch | null => {
  let best: Sketch | null = null, most = -1;
  for (const p of books.flatMap((b) => b.pages)) {
    if (p.kind !== "sketch" || !p.sketch?.strokes.length) continue;
    const n = p.reactions.laugh + p.reactions.love + p.reactions.wow;
    if (n > most) (best = p.sketch), (most = n);
  }
  return best;
};

export const countDrawings = (books: ReadonlyArray<AlbumBook>) =>
  books.flatMap((b) => b.pages).filter((p) => p.kind === "sketch" && p.sketch?.strokes.length).length;

/** One album, one Durable Object, named by the album's id. It has no alarm and no expiry: it stays
 *  until someone with the key deletes it. */
export class Album extends DurableObject {
  /** False when the album was deleted since the room first saved it. */
  async save(a: AlbumSave): Promise<boolean> {
    const was = await this.ctx.storage.get<Meta>("meta");
    if (was ? was.key !== a.key : !a.first) return false;
    if (was && was.rev >= a.rev) return true;
    const { game, people, books } = a.content;
    const meta: Meta = { key: a.key, room: a.room, rev: a.rev, playedAt: a.playedAt, game, people, drawings: countDrawings(books), cover: coverOf(books) };
    await this.ctx.storage.put<unknown>({ meta, ...Object.fromEntries(books.map((b, i) => [BOOK + String(i).padStart(3, "0"), b])) });
    return true;
  }

  // Both reads answer with JSON text, which the worker passes straight on.
  async read(id: string): Promise<string | null> {
    const m = await this.ctx.storage.get<Meta>("meta");
    if (!m) return null;
    const books = [...(await this.ctx.storage.list<AlbumBook>({ prefix: BOOK })).values()];
    return JSON.stringify({ id, playedAt: m.playedAt, game: m.game, people: m.people, books } satisfies AlbumDoc);
  }

  async card(id: string, key: string | null): Promise<string | null> {
    const m = await this.ctx.storage.get<Meta>("meta");
    if (!m) return null;
    return JSON.stringify({
      id, key: key === m.key ? key : null, playedAt: m.playedAt, people: Object.values(m.people), drawings: m.drawings, cover: m.cover,
    } satisfies AlbumCard);
  }

  /** Deletes everything. Says which room it came from, or why not. */
  async remove(key: string): Promise<{ room: string } | "gone" | "wrong key"> {
    const m = await this.ctx.storage.get<Meta>("meta");
    if (!m) return "gone";
    if (m.key !== key) return "wrong key";
    await this.ctx.storage.deleteAll();
    return { room: m.room };
  }
}
