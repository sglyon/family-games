// Gets the TV voice ready for every fixed in-game line (client/src/games/voice-lines.ts): asks the
// deployed Worker for each one, so OpenAI speaks it once and R2 keeps it. Lines already kept cost
// nothing. Usage: npm run voices:warm [-- --dry] [-- --base https://…] [-- id ...]
import { build } from "esbuild";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const baseAt = args.indexOf("--base");
const base = baseAt >= 0 ? args[baseAt + 1] : "https://family-games.sglyon.workers.dev";
const only = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--base");

const out = await build({
  stdin: { contents: 'export { voiceLines, VOICE_OF } from "./client/src/games/voice-lines"; export { liveVoiceUrl } from "./src/kit/howto";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "node", logLevel: "error",
});
const { voiceLines, VOICE_OF, liveVoiceUrl } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

const all = Object.entries(voiceLines()).filter(([id]) => !only.length || only.includes(id));
const lines = [...new Map(all.flatMap(([id, ls]) => ls.map((text) => [`${VOICE_OF[id] ?? "host"}|${text}`, { text, voice: VOICE_OF[id] ?? "host" }]))).values()];
const words = lines.reduce((n, l) => n + l.text.split(/\s+/).length, 0);
// gpt-4o-mini-tts is about $0.015 per minute of speech; the host voice runs ~130 words a minute
const minutes = words / 130;
for (const [id, ls] of all) console.log(`${id.padEnd(12)} ${ls.length} lines`);
console.log(`${lines.length} lines, ${words} words, about ${minutes.toFixed(0)} minutes of speech, at most $${(minutes * 0.015).toFixed(2)} if none are kept yet`);
if (dry) process.exit(0);

// each room may ask for 500 new lines an hour, so start a fresh one every 400
let room = null, used = 0;
const newRoom = async () => {
  const r = await fetch(`${base}/api/rooms`, { method: "POST" });
  if (!r.ok) throw new Error(`could not make a room: ${r.status}`);
  room = (await r.json()).code;
  used = 0;
};

const seen = { new: 0, r2: 0, edge: 0, failed: 0 };
let next = 0;
const worker = async () => {
  while (next < lines.length) {
    const line = lines[next++];
    if (!room || used >= 400) await newRoom();
    used++;
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      const r = await fetch(base + liveVoiceUrl(room, line.text, line.voice)).catch((e) => ({ ok: false, status: String(e) }));
      if (r.ok) {
        await r.arrayBuffer();
        seen[r.headers.get("x-voice") ?? "new"]++;
        ok = true;
      } else {
        if (attempt === 2) console.error(`failed (${r.status}): ${line.text}`);
        await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
      }
    }
    if (!ok) seen.failed++;
    const done = seen.new + seen.r2 + seen.edge + seen.failed;
    if (done % 50 === 0) console.log(`${done}/${lines.length}`);
  }
};
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`${seen.new} spoken now, ${seen.r2 + seen.edge} already kept, ${seen.failed} failed`);
if (seen.failed) process.exit(1);
