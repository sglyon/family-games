// The installed-app side of the client: the service worker (client/sw.js), "new version" hand-off,
// turn-alert pushes, and the iPhone "Add to Home Screen" hint. Browser APIs only; main.ts wraps
// each in a Command and keeps what it learns in the Model.

/** Where this phone stands on turn alerts. */
export type PushState =
  | "unsupported" // no Push API, or the server has no push keys
  | "install" // iPhone/iPad in Safari: pushes only work from the Home Screen app
  | "off" // can ask
  | "on" // subscribed
  | "blocked"; // the person said no (only Settings can undo that)

/** A browser's Web Push subscription, or the iOS app's APNs device token. */
export type PushSubJson =
  | { readonly endpoint: string; readonly keys: { readonly p256dh: string; readonly auth: string } }
  | { readonly apns: string };

import { isNative, nativePlugin, serverUrl } from "./native";

const nav = () => (typeof navigator === "undefined" ? null : navigator);

export const isIos = (): boolean => {
  const n = nav();
  if (!n) return false;
  // iPadOS reports itself as a Mac; touch gives it away
  return /iPad|iPhone|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1);
};

export const isStandalone = (): boolean => {
  if (isNative()) return true; // the iOS app is already "installed"
  try {
    return matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};

const pushApi = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** What the browser alone can tell us, before asking the server or the service worker. */
export const pushAtStart = (): PushState => {
  if (isNative()) return nativePlugin("PushNotifications") ? "off" : "unsupported";
  if (isIos() && !isStandalone()) return "install";
  if (!pushApi()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return "off";
};

/** Show the "Add to Home Screen" hint? iPhone Safari only, until dismissed. */
export const installHintAtStart = (): boolean => {
  try {
    return isIos() && !isStandalone() && localStorage.getItem("fg:installHint") !== "no";
  } catch {
    return false;
  }
};

export const dismissInstallHint = () => {
  try { localStorage.setItem("fg:installHint", "no"); } catch { /* private mode */ }
};

// ---------- service worker ----------

let waiting: ServiceWorker | null = null;

/** Registers the worker; calls `onUpdate` when a new version has installed and is waiting. */
export const registerServiceWorker = (onUpdate: () => void) => {
  if (!("serviceWorker" in navigator) || location.protocol === "http:" && location.hostname !== "localhost") return;
  // tests run with ?nosw so every run talks to the network
  if (/[?&]nosw\b/.test(location.search)) return;
  navigator.serviceWorker
    .register("/sw.js")
    .then((reg) => {
      const watch = (w: ServiceWorker | null) => {
        if (!w) return;
        const check = () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) {
            waiting = w;
            onUpdate();
          }
        };
        w.addEventListener("statechange", check);
        check();
      };
      watch(reg.waiting);
      reg.addEventListener("updatefound", () => watch(reg.installing));
      // phones stay on one page all night: look for a new deploy when the page comes back
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void reg.update().catch(() => {});
      });
    })
    .catch(() => { /* no worker: the app still works, just not offline or with pushes */ });
};

/** Swap to the waiting worker and reload once it has taken over. */
export const applyUpdate = () => {
  if (!waiting) return location.reload();
  let done = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!done) (done = true), location.reload();
  });
  waiting.postMessage({ type: "skip-waiting" });
  setTimeout(() => !done && location.reload(), 3000);
};

// ---------- pushes ----------

const fromB64url = (s: string) => {
  const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};

const serverKey = async (): Promise<string | null> => {
  try {
    const r = await fetch(serverUrl("/api/push/key"));
    return r.ok ? ((await r.json()) as { key: string }).key : null;
  } catch {
    return null;
  }
};

const asJson = (s: PushSubscription): PushSubJson | null => {
  const j = s.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  return j.endpoint && j.keys?.p256dh && j.keys.auth ? { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } : null;
};

const registration = () =>
  Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);

// ---------- the iOS app's pushes (APNs, through @capacitor/push-notifications) ----------

type PushResultJson = { state: PushState; sub: PushSubJson | null };

/** Register with APNs and wait for this device's token. */
const nativeToken = async (): Promise<PushResultJson> => {
  const pn = nativePlugin("PushNotifications")!;
  let done: (t: string | null) => void = () => {};
  const got = new Promise<string | null>((r) => (done = r));
  const handles = await Promise.all([pn.addListener("registration", (t) => done(t.value)), pn.addListener("registrationError", () => done(null))]);
  const timer = setTimeout(() => done(null), 10_000);
  pn.register().catch(() => done(null));
  const token = await got;
  clearTimeout(timer);
  for (const h of handles) void h.remove();
  return token ? { state: "on", sub: { apns: token } } : { state: "off", sub: null };
};

const nativeState = async (ask: boolean): Promise<PushResultJson> => {
  const pn = nativePlugin("PushNotifications");
  if (!pn) return { state: "unsupported", sub: null };
  const { receive } = ask ? await pn.requestPermissions() : await pn.checkPermissions();
  if (receive === "denied") return { state: "blocked", sub: null };
  if (receive !== "granted") return { state: "off", sub: null };
  return nativeToken();
};

/** Where things stand now: a phone that said yes once is subscribed in every room it joins. */
export const checkPush = async (): Promise<{ state: PushState; sub: PushSubJson | null }> => {
  if (isNative()) return nativeState(false).catch(() => ({ state: "unsupported" as const, sub: null }));
  const start = pushAtStart();
  if (start !== "off") return { state: start, sub: null };
  if (!(await serverKey())) return { state: "unsupported", sub: null };
  const reg = await registration();
  if (!reg) return { state: "unsupported", sub: null };
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  const json = sub && Notification.permission === "granted" ? asJson(sub) : null;
  return { state: json ? "on" : "off", sub: json };
};

/** Ask (this must run from a tap), then subscribe. */
export const enablePush = async (): Promise<{ state: PushState; sub: PushSubJson | null }> => {
  if (isNative()) return nativeState(true).catch(() => ({ state: "off" as const, sub: null }));
  if (!pushApi()) return { state: pushAtStart(), sub: null };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { state: permission === "denied" ? "blocked" : "off", sub: null };
  const key = await serverKey();
  const reg = await registration();
  if (!key || !reg) return { state: "unsupported", sub: null };
  try {
    let sub = await reg.pushManager.getSubscription();
    // a subscription made with an older server key can't be pushed to: start over
    const old = sub?.options.applicationServerKey;
    if (sub && old && btoa(String.fromCharCode(...new Uint8Array(old))) !== btoa(String.fromCharCode(...fromB64url(key)))) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(key) });
    const json = asJson(sub);
    return { state: json ? "on" : "off", sub: json };
  } catch {
    return { state: "off", sub: null };
  }
};

export const disablePush = async (): Promise<void> => {
  if (isNative()) return void (await nativePlugin("PushNotifications")?.unregister().catch(() => {}));
  const reg = await registration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe().catch(() => {});
};
