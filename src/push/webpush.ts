// Web Push from a Worker with nothing but WebCrypto: a VAPID-signed request (RFC 8292) carrying
// a payload encrypted for one browser subscription (RFC 8291, "aes128gcm" content coding).
// The browser's push service (Apple, Google, Mozilla, Microsoft) wakes the service worker,
// which shows the notification even when the page is asleep.

/** What a browser hands out from pushManager.subscribe(), minus the fields we don't need. */
export interface PushSub {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}

/** The server's VAPID key pair: raw uncompressed public point and private scalar, base64url. */
export interface VapidKeys {
  readonly publicKey: string;
  readonly privateKey: string;
  /** Who to contact about this sender (mailto: or https:). Apple insists on one. */
  readonly subject: string;
}

export type PushResult = { readonly ok: true } | { readonly ok: false; readonly gone: boolean; readonly status: number };

// ---------- bytes ----------

export const b64url = (bytes: ArrayBuffer | Uint8Array): string => {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const unb64url = (s: string): Uint8Array<ArrayBuffer> => {
  const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
  return out;
};

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, at), (at += p.length);
  return out;
};

const utf8 = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(s));

// ---------- which endpoints we will call ----------

/** Only the big browsers' push services: a subscription is client input, and the room fetches it. */
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export const isPushEndpoint = (endpoint: string): boolean => {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
};

/** A subscription off the wire, or null if it isn't one we would send to. */
export const cleanSub = (u: unknown): PushSub | null => {
  const x = u as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!x || typeof x.endpoint !== "string" || x.endpoint.length > 1024 || !isPushEndpoint(x.endpoint)) return null;
  const p256dh = x.keys?.p256dh, auth = x.keys?.auth;
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  try {
    if (unb64url(p256dh).length !== 65 || unb64url(auth).length !== 16) return null;
  } catch {
    return null;
  }
  return { endpoint: x.endpoint, keys: { p256dh, auth } };
};

// ---------- VAPID (RFC 8292) ----------

const signingKey = (k: VapidKeys) => {
  const pub = unb64url(k.publicKey);
  return crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), d: k.privateKey, ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
};

/** The Authorization header for one push service origin, good for 12 hours. */
export const vapidAuth = async (endpoint: string, k: VapidKeys, now = Date.now()): Promise<string> => {
  const aud = new URL(endpoint).origin;
  const head = b64url(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64url(utf8(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: k.subject })));
  // WebCrypto's ECDSA signature is already the raw r||s that JWS ES256 wants
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey(k), utf8(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64url(sig)}, k=${k.publicKey}`;
};

// ---------- payload encryption (RFC 8291 / RFC 8188) ----------

const hkdf = async (salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) => {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
};

/** Our one-off sender key and salt; fixed only in tests. */
export interface Ephemeral {
  readonly keys: CryptoKeyPair;
  readonly salt: Uint8Array<ArrayBuffer>;
}

export const ephemeral = async (): Promise<Ephemeral> => ({
  keys: (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair,
  salt: crypto.getRandomValues(new Uint8Array(16)),
});

/** One aes128gcm record holding `plain`, readable only by the subscription's browser. */
export const encrypt = async (sub: PushSub, plain: Uint8Array<ArrayBuffer>, eph?: Ephemeral): Promise<Uint8Array<ArrayBuffer>> => {
  const { keys, salt } = eph ?? (await ephemeral());
  const uaPublic = unb64url(sub.keys.p256dh);
  const auth = unb64url(sub.keys.auth);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);
  const ua = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: ua, $public: ua } as unknown as Parameters<SubtleCrypto["deriveBits"]>[0], keys.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(utf8("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // a single (and so last) record: the content, then the 0x02 delimiter
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plain, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
};

// ---------- send ----------

export interface SendOpts {
  /** Seconds the push service may hold it for a sleeping phone. A turn goes stale fast. */
  readonly ttl?: number;
  /** A newer push with the same topic replaces an undelivered older one (≤32 url-safe chars). */
  readonly topic?: string;
  readonly fetch?: typeof fetch;
}

export const send = async (sub: PushSub, payload: unknown, k: VapidKeys, o: SendOpts = {}): Promise<PushResult> => {
  const body = await encrypt(sub, utf8(JSON.stringify(payload)));
  const headers: Record<string, string> = {
    authorization: await vapidAuth(sub.endpoint, k),
    "content-encoding": "aes128gcm",
    "content-type": "application/octet-stream",
    ttl: String(o.ttl ?? 120),
    urgency: "high",
  };
  if (o.topic) headers.topic = o.topic.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  const res = await (o.fetch ?? fetch)(sub.endpoint, { method: "POST", headers, body });
  if (res.ok) return { ok: true };
  // 404/410: the browser dropped this subscription (unsubscribed, app deleted): forget it
  return { ok: false, gone: res.status === 404 || res.status === 410, status: res.status };
};
