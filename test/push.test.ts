import { describe, expect, it } from "vitest";
import { b64url, cleanSub, encrypt, unb64url, vapidAuth } from "../src/push/webpush";
import { turnPings } from "../src/push/turns";

// RFC 8291 section 5: the worked example.
const RFC = {
  plain: "When I grow up, I want to be a watermelon",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

const ecdhPair = async (priv: string, pub: string): Promise<CryptoKeyPair> => {
  const p = unb64url(pub);
  const jwk = { kty: "EC", crv: "P-256", x: b64url(p.slice(1, 33)), y: b64url(p.slice(33, 65)), ext: true };
  return {
    privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: priv }, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]),
    publicKey: await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, []),
  };
};

describe("web push", () => {
  it("encrypts the RFC 8291 example byte for byte", async () => {
    const sub = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: RFC.uaPublic, auth: RFC.auth } };
    const keys = await ecdhPair(RFC.asPrivate, RFC.asPublic);
    const body = await encrypt(sub, new TextEncoder().encode(RFC.plain), { keys, salt: unb64url(RFC.salt) });
    expect(b64url(body)).toBe(RFC.body);
  });

  it("signs a VAPID token the public key verifies, for the push service's origin", async () => {
    const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const publicKey = b64url((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
    const header = await vapidAuth("https://web.push.apple.com/QGuQyavXutnMH/abc", { publicKey, privateKey: jwk.d!, subject: "https://example.com" }, 1_700_000_000_000);
    const m = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
    expect(m[4]).toBe(publicKey);
    const claims = JSON.parse(new TextDecoder().decode(unb64url(m[2])));
    expect(claims).toEqual({ aud: "https://web.push.apple.com", exp: 1_700_000_000 + 12 * 3600, sub: "https://example.com" });
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, kp.publicKey, unb64url(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });

  it("only takes subscriptions for real push services with well-formed keys", () => {
    const keys = { p256dh: RFC.uaPublic, auth: RFC.auth };
    expect(cleanSub({ endpoint: "https://web.push.apple.com/abc", keys })).not.toBeNull();
    expect(cleanSub({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys })).not.toBeNull();
    expect(cleanSub({ endpoint: "https://updates.push.services.mozilla.com/wpush/v2/abc", keys })).not.toBeNull();
    expect(cleanSub({ endpoint: "https://evil.example.com/abc", keys })).toBeNull();
    expect(cleanSub({ endpoint: "http://fcm.googleapis.com/abc", keys })).toBeNull();
    expect(cleanSub({ endpoint: "https://fcm.googleapis.com.evil.com/abc", keys })).toBeNull();
    expect(cleanSub({ endpoint: "https://fcm.googleapis.com/abc", keys: { p256dh: "short", auth: RFC.auth } })).toBeNull();
    expect(cleanSub(null)).toBeNull();
  });
});

describe("turn pings", () => {
  const players = {
    ava: { name: "Ava", hostedBy: null },
    max: { name: "Max", hostedBy: null },
    gran: { name: "Gran", hostedBy: "max" },
  };
  const base = {
    players, game: "Story Chain", now: 100_000,
    subs: new Set(["ava", "max"]),
    away: new Set(["ava", "max"]),
    lastSent: {} as Record<string, number>,
  };

  it("pings a sleeping phone the moment its player is newly waited on", () => {
    const pings = turnPings({ ...base, prev: new Set(), waiting: new Set(["ava"]) });
    expect(pings).toEqual([{ device: "ava", title: "Your turn, Ava!", body: "Story Chain is waiting on you." }]);
  });

  it("stays quiet for phones that are awake, unsubscribed, or already waited on", () => {
    expect(turnPings({ ...base, away: new Set(), prev: new Set(), waiting: new Set(["ava"]) })).toEqual([]);
    expect(turnPings({ ...base, subs: new Set(), prev: new Set(), waiting: new Set(["ava"]) })).toEqual([]);
    expect(turnPings({ ...base, prev: new Set(["ava"]), waiting: new Set(["ava"]) })).toEqual([]);
  });

  it("sends a guest's turn to the phone carrying them, one ping per phone", () => {
    const pings = turnPings({ ...base, prev: new Set(), waiting: new Set(["max", "gran"]) });
    expect(pings).toEqual([{ device: "max", title: "Your turn, Max!", body: "Story Chain is waiting on you and Gran." }]);
    const guestOnly = turnPings({ ...base, prev: new Set(), waiting: new Set(["gran"]) });
    expect(guestOnly).toEqual([{ device: "max", title: "Gran's turn!", body: "Story Chain is waiting on Gran. Hand them your phone." }]);
  });

  it("waits a little between pings to the same phone", () => {
    const pings = turnPings({ ...base, lastSent: { ava: 100_000 - 5_000 }, prev: new Set(), waiting: new Set(["ava"]) });
    expect(pings).toEqual([]);
  });
});

describe("every game says who it is waiting on", async () => {
  const { GAMES } = await import("../src/games");
  const { fakeRoom } = await import("../src/kit/testing");
  // the buzzer and reflex games move too fast for a push to help
  const realtime = new Set(["trivia", "simon", "wordchain", "freeze"]);
  for (const g of Object.values(GAMES)) {
    if (realtime.has(g.id)) continue;
    it(`${g.title} reports waiters among its players`, () => {
      // four players, or as many as the game needs (The Royal Kitchen starts at 5)
      const ids = ["a", "b", "c", "d", "e", "f"].slice(0, Math.max(4, g.minPlayers));
      const ctx = fakeRoom({ players: Object.fromEntries(ids.map((p, i) => [p, i % 2])), now: 1_000_000 });
      const s = g.start(ctx, g.defaultOpts);
      expect(g.waitingOn).toBeTypeOf("function");
      const who = g.waitingOn!(ctx, s);
      expect(who.every((p) => ids.includes(p))).toBe(true);
    });
  }
});
