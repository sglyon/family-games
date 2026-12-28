import { describe, expect, it, vi } from "vitest";
vi.mock("cloudflare:workers", () => ({ DurableObject: class { constructor(readonly ctx: unknown) {} } }));
import { Option, Schema } from "effect";
import { Album, type AlbumSave } from "../src/albums/album";
import { handleAlbums, type Albums } from "../src/albums/http";
import { Album as AlbumDoc, Shelf, type AlbumRef } from "../src/albums/protocol";
import { COOKIE_MAX, mergeRefs, readCookie, writeCookie } from "../src/albums/shelf";
import { keepsakeOf } from "../src/games/doodle/keepsake";
import * as Relay from "../src/games/doodle/relay";
import { fakeRoom } from "../src/kit/testing";

const hex = (n: number) => n.toString(16).padStart(32, "0");
const storage = () => {
  const m = new Map<string, unknown>();
  return {
    m,
    get: async (k: string) => structuredClone(m.get(k)),
    put: async (o: Record<string, unknown>) => { for (const [k, v] of Object.entries(o)) m.set(k, structuredClone(v)); },
    list: async ({ prefix }: { prefix: string }) => new Map([...m].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))),
    deleteAll: async () => m.clear(),
  };
};
const newAlbum = () => new Album({ storage: storage() } as never, {} as never);

/** A finished game of three, everyone drawing. */
const game = () => {
  const ctx = fakeRoom({ players: { mia: 0, leo: 0, ava: 0 }, now: 1000 });
  const s = Relay.newRelay(["mia", "leo", "ava"], Relay.parseOpts({}));
  Relay.pickForEveryone(s, ctx);
  while (s.phase === "play")
    for (const pid of s.crews.flat()) {
      const t = Relay.taskOf(s, pid);
      if (t?.kind === "sketch") Relay.submitSketch(s, pid, t.book.id, t.page, { strokes: [{ c: 0, w: 1, d: "M1 1L2 2" }] }, ctx);
      else if (t) Relay.submitGuess(s, pid, t.book.id, t.page, { text: `by ${pid}` }, ctx);
    }
  return { ctx, s };
};
const saveOf = (o: Partial<AlbumSave> = {}): AlbumSave => {
  const { ctx, s } = game();
  return { key: hex(9), room: "ABCD", playedAt: 5, rev: 1, first: true, content: keepsakeOf(ctx, s)!.content(), ...o };
};

describe("what Doodle Relay keeps", () => {
  it("is nothing until the drawing is done, then the same run through the show and the end", () => {
    const { ctx, s } = game();
    expect(keepsakeOf(ctx, Relay.newRelay(["mia", "leo", "ava"], s.opts))).toBeNull();
    const show = keepsakeOf(ctx, s)!;
    while (s.phase === "reveal") Relay.skipBook(s);
    const end = keepsakeOf(ctx, s)!;
    expect(end.run).toBe(show.run);
    expect(end.rev).toBeGreaterThan(show.rev);
    expect(end.content().books).toHaveLength(3);
  });

  it("still names a player who left", () => {
    const { ctx, s } = game();
    Relay.leave(s, "leo", ctx, ctx.state.players.leo);
    delete ctx.state.players.leo;
    expect(keepsakeOf(ctx, s)!.content().people.leo).toEqual({ name: "leo", avatar: "🦊" });
  });

  it("is nothing when nobody drew a line", () => {
    const { ctx, s } = game();
    for (const b of Object.values(s.books)) for (const p of b.pages) if (p.kind === "sketch") p.sketch = null;
    expect(keepsakeOf(ctx, s)).toBeNull();
  });
});

describe("an album", () => {
  it("reads back what was saved, in the wire's shape", async () => {
    const a = newAlbum(), save = saveOf();
    expect(await a.save(save)).toBe(true);
    const doc = Schema.decodeUnknownOption(AlbumDoc)(JSON.parse((await a.read(hex(1)))!));
    expect(Option.getOrThrow(doc)).toEqual({ id: hex(1), playedAt: 5, ...save.content });
  });

  it("takes later saves of the same game, never older ones or another key's", async () => {
    const a = newAlbum(), empty = { ...saveOf().content, books: [] };
    await a.save(saveOf({ rev: 2 }));
    await a.save(saveOf({ rev: 1, content: empty }));
    expect(await a.save(saveOf({ rev: 3, key: hex(8), content: empty }))).toBe(false);
    expect(JSON.parse((await a.read(hex(1)))!).books).toHaveLength(3);
  });

  it("needs the key to delete, and stays deleted when the game ends later", async () => {
    const a = newAlbum();
    await a.save(saveOf());
    expect(await a.remove(hex(8))).toBe("wrong key");
    expect(await a.read(hex(1))).not.toBeNull();
    expect(await a.remove(hex(9))).toEqual({ room: "ABCD" });
    expect(await a.save(saveOf({ rev: 2, first: false }))).toBe(false);
    expect(await a.read(hex(1))).toBeNull();
    expect(await a.remove(hex(9))).toBe("gone");
  });

  it("never gives away its key", async () => {
    const a = newAlbum();
    await a.save(saveOf());
    expect(await a.read(hex(1))).not.toContain(hex(9));
    expect(await a.card(hex(1), null)).not.toContain(hex(9));
    expect(await a.card(hex(1), hex(8))).not.toContain(hex(8));
    expect(JSON.parse((await a.card(hex(1), hex(9)))!).key).toBe(hex(9));
  });
});

describe("the shelf", () => {
  const ref = (n: number, key: string | null = null): AlbumRef => ({ id: hex(n), key });

  it("survives the cookie, newest first, within a cookie's size", () => {
    const refs = Array.from({ length: 80 }, (_, i) => ref(i, i % 2 ? hex(1000 + i) : null));
    const cookie = writeCookie(refs, true);
    expect(cookie.length).toBeLessThan(4096);
    expect(cookie).toContain("HttpOnly");
    expect(readCookie(`a=1; ${cookie.split(";")[0]}`)).toEqual(refs.slice(0, COOKIE_MAX));
    expect(readCookie(null)).toEqual([]);
    expect(readCookie("fg_albums=junk_../x")).toEqual([]);
  });

  it("merges without losing a key", () => {
    expect(mergeRefs([ref(1), ref(2, hex(5))], [ref(1, hex(4)), ref(2)])).toEqual([ref(1, hex(4)), ref(2, hex(5))]);
  });

  const albums = (o: Partial<Albums> = {}): Albums => ({
    read: async () => null,
    card: async (id, key) => JSON.stringify({ id, key, playedAt: parseInt(id, 16), people: [], drawings: 1, cover: null }),
    remove: async () => "gone", tellRoom: async () => {}, ...o,
  });
  const post = (path: string, body: string, a: Albums, cookie = "") =>
    handleAlbums(new Request(`https://x${path}`, { method: "POST", body, headers: { cookie } }), path, a);

  it("brings back the cookie's albums on a phone whose storage was cleared", async () => {
    const res = await post("/api/albums/shelf", "[]", albums(), writeCookie([ref(1, hex(7)), ref(2)], true).split(";")[0]);
    const shelf = Option.getOrThrow(Schema.decodeUnknownOption(Shelf)(await res.json()));
    expect(shelf.refs).toEqual([ref(2), ref(1, hex(7))]);
    expect(res.headers.get("set-cookie")).toContain(hex(7));
  });

  it("forgets deleted albums, but not ones it failed to read", async () => {
    const a = albums({ card: async (id) => { if (id === hex(1)) return null; throw new Error("busy"); } });
    const shelf = (await (await post("/api/albums/shelf", JSON.stringify([ref(1), ref(2)]), a)).json()) as Shelf;
    expect(shelf).toEqual({ albums: [], refs: [ref(2)] });
  });

  it("refuses bad lists and wrong keys", async () => {
    expect((await post("/api/albums/shelf", `[{"id":"../x","key":null}]`, albums())).status).toBe(400);
    expect((await post(`/api/albums/${hex(1)}/delete`, "nope", albums({ remove: async () => "wrong key" }))).status).toBe(403);
  });

  it("tells the room when an album made there is deleted", async () => {
    const told: string[] = [];
    await post(`/api/albums/${hex(1)}/delete`, hex(9), albums({ remove: async () => ({ room: "ABCD" }), tellRoom: async (r, id) => void told.push(r, id) }));
    expect(told).toEqual(["ABCD", hex(1)]);
  });
});
