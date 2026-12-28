import { Effect } from "effect";
import { Runtime } from "foldkit";
import { AVATARS } from "../../src/deck";
import { Flags, Model, init, managedResources, subscriptions, update } from "./main";
import { audio } from "./sound";
import { localRefs } from "./albums";
import { unlockVoice } from "./voice";
import { installMotionPermissionHook, motionAtStart } from "./games/thinkingcap/tilt";
import { view } from "./view";
import { installHintAtStart, pushAtStart, registerServiceWorker } from "./pwa";
import { installRemote, isTvApp } from "./remote";
import { SERVER, bundleBooted, isNative, openTappedPushes, watchRail } from "./native";

const read = (k: string): any => {
  try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; }
};
const musicPrefs = () => {
  const m = read("fg:music");
  return typeof m?.level === "number" && typeof m?.muted === "boolean" ? { level: m.level, muted: m.muted } : { level: 0.6, muted: false };
};
/** The room this TV hosted last, while it may still be there (rooms are wiped after 12 quiet hours). */
const lastRoom = (): string | null => {
  const r = read("fg:lastRoom");
  return typeof r?.code === "string" && Date.now() - r.at < 12 * 3600_000 && read(`fg:host:${r.code}`)?.hostToken ? r.code : null;
};
const code = location.pathname.replace(/\/+$/, "").split("/").pop()?.toUpperCase() ?? "";

const flags: Effect.Effect<Flags> = Effect.sync(() => ({
  path: location.pathname,
  wsBase: SERVER.replace(/^http/, "ws"),
  origin: SERVER,
  host: new URL(SERVER).host,
  hostToken: read(`fg:host:${code}`)?.hostToken ?? null,
  playerToken: read(`fg:player:${code}`)?.token ?? null,
  avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)],
  motion: motionAtStart(),
  push: pushAtStart(),
  installHint: !isTvApp() && installHintAtStart(),
  music: musicPrefs(),
  albums: localRefs(),
  tvApp: isTvApp(),
  lastRoom: isTvApp() ? lastRoom() : null,
}));

installMotionPermissionHook();
if (isNative()) watchRail(), openTappedPushes();
registerServiceWorker(() => window.dispatchEvent(new Event("fg:sw-update")));

// Browsers only start audio after a gesture (iOS Safari wants a touchend or click).
const unlock = () => { void audio()?.resume(); unlockVoice(); };
for (const ev of ["pointerdown", "touchend", "click", "keydown"]) document.addEventListener(ev, unlock, { passive: true, capture: true });

// The Apple TV app allows sound from the start, and drives the page with its remote.
if (isTvApp()) unlock(), installRemote();

Runtime.run(
  Runtime.makeApplication({ Model, Flags, init, update, view, subscriptions, managedResources, container: document.getElementById("app") }),
  { flags },
);
bundleBooted();
