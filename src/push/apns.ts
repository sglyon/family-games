// Native pushes for the iOS app: an alert sent straight to Apple (APNs) for one device token,
// signed with the team's .p8 auth key (ES256 JWT). The web build's pushes stay in webpush.ts.

import { b64url, type PushResult } from "./webpush";

/** What the app hands the room: its APNs device token, hex. */
export interface ApnsSub {
  readonly apns: string;
}

export interface ApnsKeys {
  /** The .p8 file's contents (PKCS#8 PEM). */
  readonly privateKey: string;
  readonly keyId: string;
  readonly teamId: string;
  /** The app's bundle id. */
  readonly topic: string;
}

export const cleanApns = (u: unknown): ApnsSub | null => {
  const t = (u as { apns?: unknown } | null)?.apns;
  return typeof t === "string" && /^[0-9a-f]{64,200}$/i.test(t) ? { apns: t.toLowerCase() } : null;
};

const utf8 = (s: string) => new TextEncoder().encode(s);

const pkcs8 = (pem: string) => {
  const t = atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};

// Apple wants one token reused for 20-60 minutes, not one per push
let cached: { keyId: string; at: number; jwt: string } | null = null;

export const providerToken = async (k: ApnsKeys, now = Date.now()): Promise<string> => {
  if (cached && cached.keyId === k.keyId && now - cached.at < 40 * 60_000) return cached.jwt;
  const key = await crypto.subtle.importKey("pkcs8", pkcs8(k.privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(utf8(JSON.stringify({ alg: "ES256", kid: k.keyId })));
  const body = b64url(utf8(JSON.stringify({ iss: k.teamId, iat: Math.floor(now / 1000) })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(`${head}.${body}`));
  cached = { keyId: k.keyId, at: now, jwt: `${head}.${body}.${b64url(sig)}` };
  return cached.jwt;
};

export interface ApnsPayload {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly tag: string;
}

// a build from Xcode gets sandbox tokens, TestFlight and the App Store production ones
const HOSTS = ["api.push.apple.com", "api.sandbox.push.apple.com"];

export const sendApns = async (
  sub: ApnsSub,
  p: ApnsPayload,
  k: ApnsKeys,
  o: { ttl?: number; fetch?: typeof fetch } = {},
): Promise<PushResult> => {
  const headers = {
    authorization: `bearer ${await providerToken(k)}`,
    "apns-topic": k.topic,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "apns-expiration": String(Math.floor(Date.now() / 1000) + (o.ttl ?? 120)),
    "apns-collapse-id": p.tag.slice(0, 64),
  };
  const body = JSON.stringify({ aps: { alert: { title: p.title, body: p.body }, sound: "default", "thread-id": p.tag }, url: p.url });
  let status = 0;
  for (const host of HOSTS) {
    const res = await (o.fetch ?? fetch)(`https://${host}/3/device/${sub.apns}`, { method: "POST", headers, body });
    if (res.ok) return { ok: true };
    status = res.status;
    const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason;
    if (status === 410) return { ok: false, gone: true, status };
    // BadDeviceToken from production: maybe a sandbox token, so try there
    if (reason !== "BadDeviceToken") return { ok: false, gone: false, status };
  }
  return { ok: false, gone: true, status };
};
