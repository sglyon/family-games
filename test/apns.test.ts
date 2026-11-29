import { describe, expect, it } from "vitest";
import { cleanApns, providerToken, sendApns, type ApnsKeys } from "../src/push/apns";
import { unb64url } from "../src/push/webpush";

const keys = async () => {
  const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", kp.privateKey)) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).replace(/.{64}/g, "$&\n")}\n-----END PRIVATE KEY-----\n`;
  return { kp, k: { privateKey: pem, keyId: `K${Math.random().toString(36).slice(2, 11)}`, teamId: "TEAM123456", topic: "com.example.app" } satisfies ApnsKeys };
};

const token = "ab".repeat(32);
const payload = { title: "Your turn", body: "Rank It", url: "/ABCD", tag: "turn-ABCD" };

describe("apns", () => {
  it("cleans device tokens", () => {
    expect(cleanApns({ apns: token.toUpperCase() })).toEqual({ apns: token });
    expect(cleanApns({ apns: "not-hex" })).toBeNull();
    expect(cleanApns({ endpoint: "x" })).toBeNull();
  });

  it("signs a provider token the key verifies", async () => {
    const { kp, k } = await keys();
    const [h, b, s] = (await providerToken(k, 1_700_000_000_000)).split(".");
    expect(JSON.parse(atob(h))).toEqual({ alg: "ES256", kid: k.keyId });
    expect(JSON.parse(atob(b))).toEqual({ iss: "TEAM123456", iat: 1_700_000_000 });
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, kp.publicKey, unb64url(s), new TextEncoder().encode(`${h}.${b}`))).toBe(true);
  });

  it("falls back to the sandbox for a development token, and forgets a dead one", async () => {
    const { k } = await keys();
    const hits: string[] = [];
    const fake = (sandboxStatus: number) =>
      (async (url: string, init: RequestInit) => {
        hits.push(new URL(url).host);
        expect((init.headers as Record<string, string>)["apns-topic"]).toBe("com.example.app");
        if (url.includes("sandbox")) return new Response(sandboxStatus === 200 ? "" : JSON.stringify({ reason: "BadDeviceToken" }), { status: sandboxStatus });
        return new Response(JSON.stringify({ reason: "BadDeviceToken" }), { status: 400 });
      }) as unknown as typeof fetch;
    expect(await sendApns({ apns: token }, payload, k, { fetch: fake(200) })).toEqual({ ok: true });
    expect(hits).toEqual(["api.push.apple.com", "api.sandbox.push.apple.com"]);
    expect(await sendApns({ apns: token }, payload, k, { fetch: fake(400) })).toEqual({ ok: false, gone: true, status: 400 });
    const unreg = (async () => new Response(JSON.stringify({ reason: "Unregistered" }), { status: 410 })) as unknown as typeof fetch;
    expect(await sendApns({ apns: token }, payload, k, { fetch: unreg })).toEqual({ ok: false, gone: true, status: 410 });
  });
});
