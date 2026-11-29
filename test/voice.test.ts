import { describe, expect, it } from "vitest";
import { liveVoiceUrl } from "../src/kit/howto";
import { RULES } from "../src/games/howto";
import { VOICES, teachScript } from "../src/kit/howto";
import { handleVoice, isTeachLine, voiceKey, type VoiceEnv } from "../src/voice";

const bucket = () => {
  const m = new Map<string, ArrayBuffer>();
  return {
    m,
    get: async (k: string) => (m.has(k) ? { arrayBuffer: async () => m.get(k)! } : null),
    put: async (k: string, v: ArrayBuffer) => void m.set(k, v),
  } as unknown as R2Bucket & { m: Map<string, ArrayBuffer> };
};
const openai = () => {
  const calls: any[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)));
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });
  }) as unknown as typeof fetch;
  return { calls, f };
};
const run = async (env: VoiceEnv, text: string, deps: { f: typeof fetch; ticket?: () => Promise<boolean> }) => {
  const waits: Promise<unknown>[] = [];
  const res = await handleVoice(new Request("https://x" + liveVoiceUrl("ABCD", text)), env, { waitUntil: (p) => void waits.push(p) }, "ABCD", {
    fetch: deps.f, cache: null, ticket: deps.ticket ?? (async () => true),
  });
  await Promise.all(waits);
  return res;
};

describe("TV voice endpoint", () => {
  it("speaks a new line once, then serves it from R2", async () => {
    const env = { VOICE: bucket(), OPENAI_API_KEY: "k" };
    const o = openai();
    const first = await run(env, "Would you rather  fly?", o);
    expect(first.status).toBe(200);
    expect(first.headers.get("x-voice")).toBe("new");
    expect([...new Uint8Array(await first.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(o.calls).toHaveLength(1);
    expect(o.calls[0]).toMatchObject({ model: "gpt-4o-mini-tts", voice: "echo", input: "Would you rather fly?" });
    expect(env.VOICE.m.has(await voiceKey("Would you rather fly?"))).toBe(true);

    const again = await run(env, "Would you rather fly?", o);
    expect(again.headers.get("x-voice")).toBe("r2");
    expect(o.calls).toHaveLength(1);
  });

  it("refuses a room over its budget, but still serves kept lines", async () => {
    const env = { VOICE: bucket(), OPENAI_API_KEY: "k" };
    const o = openai();
    await run(env, "Yes!", o);
    const no = async () => false;
    expect((await run(env, "Something new", { f: o.f, ticket: no })).status).toBe(429);
    expect((await run(env, "Yes!", { f: o.f, ticket: no })).status).toBe(200);
  });

  it("speaks Moonlight in its own voice, kept apart from the host's", async () => {
    const env = { VOICE: bucket(), OPENAI_API_KEY: "k" };
    const o = openai();
    const waits: Promise<unknown>[] = [];
    const res = await handleVoice(new Request("https://x" + liveVoiceUrl("ABCD", "Night falls.", "moonlight")), env, { waitUntil: (p) => void waits.push(p) }, "ABCD", { fetch: o.f, cache: null, ticket: async () => true });
    await Promise.all(waits);
    expect(res.status).toBe(200);
    expect(o.calls[0].voice).toBe(VOICES.moonlight.voice);
    expect(env.VOICE.m.has(await voiceKey("Night falls.", "moonlight"))).toBe(true);
    expect(await voiceKey("Night falls.", "moonlight")).not.toBe(await voiceKey("Night falls."));
    // the host's keys are what they were before voices had names (the warmed cache stays valid)
    const old = new TextEncoder().encode(JSON.stringify([VOICES.host, "Night falls."]));
    const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", old))].map((x) => x.toString(16).padStart(2, "0")).join("");
    expect(await voiceKey("Night falls.")).toBe(`tv/${hex}.mp3`);
  });

  it("knows the Teach me lines, which may be spoken outside a room", () => {
    const line = teachScript(RULES.wouldyou)[0].say;
    expect(isTeachLine(line)).toBe(true);
    expect(isTeachLine(`  ${line}  `)).toBe(true);
    expect(isTeachLine("Say something rude")).toBe(false);
  });

  it("says no without a key, a stale voice tag, or too much text", async () => {
    const o = openai();
    expect((await run({ VOICE: bucket() }, "Hi", o)).status).toBe(503);
    const env = { VOICE: bucket(), OPENAI_API_KEY: "k" };
    const stale = await handleVoice(new Request("https://x/api/voice/ABCD?v=old&t=Hi"), env, { waitUntil: () => {} }, "ABCD", { cache: null, fetch: o.f, ticket: async () => true });
    expect(stale.status).toBe(409);
    expect((await run(env, "x".repeat(700), o)).status).toBe(413);
    expect(o.calls).toHaveLength(0);
  });
});
