// The TV voice for anything said during a game: GET /api/voice/<ROOM>?t=<text>&v=<voice tag>.
// Each line is spoken once by OpenAI (a VOICES profile, "host" unless &p= names another) and kept in R2 under a hash of the
// voice settings + text, so it never costs twice; the edge cache sits in front of R2.
// Only rooms that exist may ask for new lines, and each room has an hourly cap on them. Without a
// room (GET /api/voice?…, the /rules pages) only the fixed "Teach me to play" lines are spoken.
import { RULES } from "./games/howto";
import { VOICES, isVoiceId, teachScript, voiceTagOf, type VoiceId } from "./kit/howto";

export const MAX_VOICE_CHARS = 600;

export interface VoiceEnv {
  readonly VOICE?: R2Bucket;
  readonly OPENAI_API_KEY?: string;
}

export interface VoiceDeps {
  /** May this room have a new (not yet cached) line spoken? */
  readonly ticket: (room: string, text: string) => Promise<boolean>;
  readonly fetch?: typeof fetch;
  readonly cache?: Cache | null;
}

let teach: Set<string> | null = null;
/** Is this one of the "Teach me to play" lines? (spoken without a room, since the set is fixed) */
export const isTeachLine = (text: string) => {
  teach ??= new Set(Object.values(RULES).flatMap((r) => teachScript(r).map((l) => normalize(l.say))));
  return teach.has(normalize(text));
};

/** Collapse whitespace so the same words always hash the same. */
export const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** R2 key for a line: changes when the words or any voice setting change. */
export const voiceKey = async (text: string, voice: VoiceId = "host") =>
  `tv/${hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([VOICES[voice], normalize(text)]))))}.mp3`;

const audioHeaders = (hit: string) => ({
  "content-type": "audio/mpeg",
  // the URL carries the words and the voice tag, so a given URL never changes
  "cache-control": "public, max-age=31536000, immutable",
  "x-voice": hit,
});

export async function handleVoice(req: Request, env: VoiceEnv, ctx: Pick<ExecutionContext, "waitUntil">, room: string, deps: VoiceDeps): Promise<Response> {
  const url = new URL(req.url);
  const text = normalize(url.searchParams.get("t") ?? "");
  if (!text) return new Response("no text", { status: 400 });
  if (text.length > MAX_VOICE_CHARS) return new Response("too long", { status: 413 });
  // a page built for another voice asks with an old tag: let it fall back rather than mislabel
  const p = url.searchParams.get("p") ?? "host";
  if (!isVoiceId(p)) return new Response("no such voice", { status: 400 });
  if (url.searchParams.get("v") !== voiceTagOf(p)) return new Response("voice changed", { status: 409 });
  // outside a room only the host's Teach me lines are spoken
  if (!room && p !== "host") return new Response("needs a room", { status: 403 });
  const profile = VOICES[p];

  const key = await voiceKey(text, p);
  const cache = deps.cache === undefined ? (typeof caches === "undefined" ? null : (caches as any).default as Cache) : deps.cache;
  const cacheReq = new Request(`https://voice.cache/${key}`);

  const edge = await cache?.match(cacheReq);
  if (edge) return new Response(edge.body, { headers: audioHeaders("edge") });

  const stored = await env.VOICE?.get(key);
  if (stored) {
    const bytes = await stored.arrayBuffer();
    if (cache) ctx.waitUntil(cache.put(cacheReq, new Response(bytes, { headers: audioHeaders("edge") })));
    return new Response(bytes, { headers: audioHeaders("r2") });
  }

  if (!env.OPENAI_API_KEY) return new Response("no voice key", { status: 503 });
  if (!(await deps.ticket(room, text))) return new Response("voice budget used up", { status: 429 });

  const res = await (deps.fetch ?? fetch)("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: profile.model, voice: profile.voice, instructions: profile.instructions, input: text, response_format: "mp3" }),
  });
  if (!res.ok || !res.body) {
    console.error(`voice: OpenAI ${res.status} ${await res.text().catch(() => "")}`);
    return new Response("voice unavailable", { status: 502 });
  }
  // stream to the TV right away; keep a full copy for R2 and the edge cache
  const [toTv, toStore] = res.body.tee();
  ctx.waitUntil(
    new Response(toStore).arrayBuffer().then(async (bytes) => {
      if (bytes.byteLength === 0) return;
      await env.VOICE?.put(key, bytes, { httpMetadata: { contentType: "audio/mpeg" }, customMetadata: { text: text.slice(0, 500) } });
      await cache?.put(cacheReq, new Response(bytes, { headers: audioHeaders("edge") }));
    }).catch((e) => console.error("voice: store failed", e)),
  );
  return new Response(toTv, { headers: audioHeaders("new") });
}
