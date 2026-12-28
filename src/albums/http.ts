// The album endpoints:
//   GET  /api/albums/<id>          one album, for anyone with its id
//   POST /api/albums/<id>/delete   body: the album's key
//   POST /api/albums/shelf         body: the AlbumRefs this device remembers; answers with its Shelf
// Bodies go as plain text so the iOS app's cross-origin calls need no preflight.
import { Option, Schema } from "effect";
import { AlbumRef, type AlbumCard, type Shelf } from "./protocol";
import { mergeRefs, readCookie, writeCookie } from "./shelf";

/** What the endpoints need from the Durable Objects, so tests can stand in for them. */
export interface Albums {
  read(id: string): Promise<string | null>;
  card(id: string, key: string | null): Promise<string | null>;
  remove(id: string, key: string): Promise<{ room: string } | "gone" | "wrong key">;
  /** The room may still be offering the album to its phones. */
  tellRoom(room: string, id: string): Promise<void>;
}

const MAX_BODY = 20_000;
const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (body: string, status = 200, extra: Record<string, string> = {}) => new Response(body, { status, headers: { ...HEADERS, ...extra } });
const no = (status: number, error: string) => json(JSON.stringify({ error }), status);

const decodeRefs = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(AlbumRef)));

export async function handleAlbums(req: Request, path: string, albums: Albums): Promise<Response> {
  const m = path.match(/^\/api\/albums\/([0-9a-f]{32})(\/delete)?$/);
  if (m && !m[2] && req.method === "GET") {
    const a = await albums.read(m[1]);
    return a ? json(a) : no(404, "gone");
  }
  if (req.method !== "POST") return no(404, "not found");
  const body = await req.text();
  if (body.length > MAX_BODY) return no(413, "too big");
  if (m?.[2]) {
    const r = await albums.remove(m[1], body);
    if (r === "wrong key") return no(403, r);
    if (r !== "gone") await albums.tellRoom(r.room, m[1]).catch((e) => console.error("album: room not told", e));
    return json(`{"ok":true}`);
  }
  if (path === "/api/albums/shelf") {
    const refs = decodeRefs(body);
    if (Option.isNone(refs)) return no(400, "bad list");
    return shelf(req, refs.value, albums);
  }
  return no(404, "not found");
}

async function shelf(req: Request, sent: ReadonlyArray<AlbumRef>, albums: Albums): Promise<Response> {
  const known = mergeRefs(sent, readCookie(req.headers.get("cookie")));
  const cards: AlbumCard[] = [];
  const unread: AlbumRef[] = []; // a hiccup is not a deletion: keep the ref for next time
  await Promise.all(
    known.map(async (r) => {
      try {
        const c = await albums.card(r.id, r.key);
        if (c) cards.push(JSON.parse(c) as AlbumCard);
      } catch (e) {
        console.error("album: card failed", e);
        unread.push(r);
      }
    }),
  );
  cards.sort((a, b) => b.playedAt - a.playedAt);
  const out: Shelf = { albums: cards, refs: [...cards.map((c) => ({ id: c.id, key: c.key })), ...unread] };
  return json(JSON.stringify(out), 200, { "set-cookie": writeCookie(out.refs, new URL(req.url).protocol === "https:") });
}
