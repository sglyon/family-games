import { Room, vapidOf, type Env } from "./room";
import { Album } from "./albums/album";
import { handleAlbums } from "./albums/http";
import { handleVoice, isTeachLine } from "./voice";
import html from "../client/index.html";
import css from "../client/style.css";
import js from "../build/app.js";
import sw from "../build/sw.js";

export { Album, Room };

// No 0/O/1/I/L to keep codes easy to read off a TV.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_RE = /^[A-Z]{4}$/;

function code() {
  let c = "";
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  for (const x of b) c += ALPHABET[x % ALPHABET.length];
  return c;
}

const asset = (body: string, type: string) =>
  new Response(body, { headers: { "content-type": type, "cache-control": "no-cache" } });

// The iOS app (ios/) serves the client from this origin and calls the API cross-origin.
const APP_ORIGINS = new Set(["capacitor://localhost"]);

/** CORS for the app: its fetches (rooms, push key, voice) are simple GETs/POSTs, so no preflight. */
const withAppCors = (req: Request, res: Response): Response => {
  const origin = req.headers.get("origin");
  if (!origin || !APP_ORIGINS.has(origin) || res.status === 101) return res;
  const out = new Response(res.body, res);
  out.headers.set("access-control-allow-origin", origin);
  out.headers.append("vary", "origin");
  return out;
};

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return withAppCors(req, await route(req, env, ctx));
  },
} satisfies ExportedHandler<Env>;

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/app.js") return asset(js, "text/javascript; charset=utf-8");
    if (path === "/style.css") return asset(css, "text/css; charset=utf-8");
    // the service worker must come from the root to look after every page
    if (path === "/sw.js") return asset(sw, "text/javascript; charset=utf-8");
    // the key phones subscribe to pushes with; 404 when pushes aren't set up (the button hides)
    if (path === "/api/push/key") {
      const k = vapidOf(env);
      return k ? Response.json({ key: k.publicKey }) : Response.json({ error: "push not set up" }, { status: 404 });
    }

    if (path === "/api/rooms" && req.method === "POST") {
      for (let i = 0; i < 10; i++) {
        const c = code();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(c));
        const r = await stub.create(c);
        if (r.ok) return Response.json({ code: c, hostToken: r.hostToken });
      }
      return Response.json({ error: "could not allocate room" }, { status: 503 });
    }

    const m = path.match(/^\/api\/rooms\/([A-Za-z]{4})$/);
    if (m && req.method === "GET") {
      const c = m[1].toUpperCase();
      const exists = await env.ROOMS.get(env.ROOMS.idFromName(c)).exists();
      return Response.json({ code: c, exists });
    }

    const voice = path.match(/^\/api\/voice(?:\/([A-Za-z]{4}))?$/);
    if (voice && req.method === "GET") {
      const c = voice[1]?.toUpperCase();
      // in a room: any line, within the room's budget; outside one: only "Teach me to play" lines
      return handleVoice(req, env, ctx, c ?? "", {
        ticket: c ? (r) => env.ROOMS.get(env.ROOMS.idFromName(r)).voiceTicket() : async (_r, text) => isTeachLine(text),
      });
    }

    // Photo Hunt's photos: only ones the room's game still uses, by unguessable id
    const photo = path.match(/^\/api\/photo\/([A-Za-z]{4})\/([0-9a-f]{32})$/);
    if (photo && req.method === "GET") {
      const b = await env.ROOMS.get(env.ROOMS.idFromName(photo[1].toUpperCase())).blob(photo[2]);
      if (!b) return new Response("gone", { status: 404, headers: { "Cache-Control": "no-store" } });
      return new Response(b.bytes, {
        headers: { "Content-Type": b.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" },
      });
    }

    // finished games' drawings, by unguessable id (src/albums/)
    if (path.startsWith("/api/albums/")) {
      const album = (id: string) => env.ALBUMS.get(env.ALBUMS.idFromName(id));
      return handleAlbums(req, path, {
        read: (id) => album(id).read(id),
        card: (id, key) => album(id).card(id, key),
        remove: (id, key) => album(id).remove(key),
        tellRoom: (room, id) => env.ROOMS.get(env.ROOMS.idFromName(room)).albumDeleted(id),
      });
    }

    const ws = path.match(/^\/ws\/([A-Za-z]{4})$/);
    if (ws) {
      const c = ws[1].toUpperCase();
      if (!CODE_RE.test(c)) return new Response("bad code", { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(c)).fetch(req);
    }

    // a missing screenshot or narration file is a 404, not the app (the narrator falls back to speech)
    if (/\.(jpg|png|svg|mp3|webmanifest)$/.test(path)) return new Response("not found", { status: 404 });
    if (req.method === "GET" && path.startsWith("/drawings")) {
      // an album's link is its password: keep it out of search engines
      const page = asset(html, "text/html; charset=utf-8");
      page.headers.set("x-robots-tag", "noindex");
      return page;
    }
    if (req.method === "GET") return asset(html, "text/html; charset=utf-8");
    return new Response("not found", { status: 404 });
}
