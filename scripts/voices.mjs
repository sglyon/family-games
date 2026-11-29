// Records "Teach me to play" narration in the TV voice (src/kit/howto.ts TV_VOICE) for every line of
// every how-to-play sheet that doesn't have a recording of its current words yet, into
// public/rules/<id>/voice/<key>-<hash>.mp3, and deletes recordings of words that changed.
// Needs an OpenAI key: OPENAI_API_KEY, or the file ~/.config/openai-key. ffmpeg, if installed,
// shrinks each file to 48 kbps mono. Usage: npm run voices [-- id ...]
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const out = await build({
  stdin: { contents: 'export { RULES } from "./src/games/howto"; export { teachScript, voiceFile, TV_VOICE } from "./src/kit/howto";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "node",
});
const { RULES, teachScript, voiceFile, TV_VOICE } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

const keyFile = join(homedir(), ".config", "openai-key");
const key = process.env.OPENAI_API_KEY || (existsSync(keyFile) ? readFileSync(keyFile, "utf8").trim() : "");
if (!key) { console.error("No OpenAI key: set OPENAI_API_KEY or write it to ~/.config/openai-key"); process.exit(1); }
let ffmpeg = true;
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { ffmpeg = false; }

const only = process.argv.slice(2);
let made = 0, kept = 0, dropped = 0;
for (const [id, rules] of Object.entries(RULES)) {
  if (only.length && !only.includes(id)) continue;
  const dir = `public/rules/${id}/voice`;
  mkdirSync(dir, { recursive: true });
  const want = new Set();
  for (const line of teachScript(rules)) {
    const file = voiceFile(line);
    want.add(file);
    if (existsSync(join(dir, file))) { kept++; continue; }
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: TV_VOICE.model, voice: TV_VOICE.voice, instructions: TV_VOICE.instructions, input: line.say, response_format: "mp3" }),
    });
    if (!res.ok) { console.error(`${id}/${line.key}: ${res.status} ${await res.text()}`); process.exit(1); }
    const mp3 = Buffer.from(await res.arrayBuffer());
    if (ffmpeg) {
      const raw = join(tmpdir(), `voice-${process.pid}.mp3`);
      writeFileSync(raw, mp3);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-ac", "1", "-b:a", "48k", join(dir, file)]);
      unlinkSync(raw);
    } else writeFileSync(join(dir, file), mp3);
    made++;
    console.log(`recorded ${id}/${file}`);
  }
  for (const f of readdirSync(dir)) if (f.endsWith(".mp3") && !want.has(f)) { unlinkSync(join(dir, f)); dropped++; }
}
console.log(`${made} recorded, ${kept} already there, ${dropped} old ones removed`);
