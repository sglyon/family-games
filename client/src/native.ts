// The iOS app (Capacitor, ios/) loads this same client from capacitor://localhost and talks to the
// live Worker. Capacitor injects window.Capacitor into the page, so native plugins are reached
// through it and the web build carries no Capacitor code.

type Plugins = {
  Haptics?: { impact(o: { style: "LIGHT" | "MEDIUM" | "HEAVY" }): Promise<void> };
  KeepAwake?: { keepAwake(): Promise<void> };
  Share?: { share(o: { title?: string; text?: string; url?: string }): Promise<unknown> };
  PushNotifications?: {
    checkPermissions(): Promise<{ receive: string }>;
    requestPermissions(): Promise<{ receive: string }>;
    register(): Promise<void>;
    unregister(): Promise<void>;
    addListener(e: "registration", f: (t: { value: string }) => void): Promise<{ remove(): Promise<void> }>;
    addListener(e: "registrationError", f: (err: unknown) => void): Promise<{ remove(): Promise<void> }>;
    addListener(e: "pushNotificationActionPerformed", f: (a: { notification?: { data?: { url?: unknown } } }) => void): Promise<{ remove(): Promise<void> }>;
  };
};
const cap = (): { isNativePlatform?: () => boolean; Plugins?: Plugins } | undefined =>
  typeof window === "undefined" ? undefined : (window as any).Capacitor;

export const isNative = (): boolean => !!cap()?.isNativePlatform?.();
export const nativePlugin = <K extends keyof Plugins>(k: K): Plugins[K] | undefined => (isNative() ? cap()?.Plugins?.[k] : undefined);

/** The Worker to talk to: the page's own origin on the web; the app's index.html names it with a meta tag. */
export const SERVER: string =
  (typeof document !== "undefined" && document.querySelector<HTMLMetaElement>('meta[name="fg-server"]')?.content) ||
  (typeof location !== "undefined" ? location.origin : "");

/** A root-relative server path as a full URL (other URLs pass through). */
export const serverUrl = (path: string) => (path.startsWith("/") ? SERVER + path : path);

/** Marks <html data-rail> on an iPhone Duo, whose status bar sits in a right-hand column, so
 *  floating buttons line up under it there. Every other phone and iPad keeps them at the top. */
export const watchRail = () => {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)";
  document.body.append(probe);
  const set = () => {
    const cs = getComputedStyle(probe), l = parseFloat(cs.paddingLeft), r = parseFloat(cs.paddingRight);
    // closed: only the right side is reserved (camera + clock column). A landscape iPhone reserves both sides.
    // shortcut: open is recognized as landscape with no side insets under 1000pt wide (iPads are wider); ask UIKit for the status bar frame if another device looks like that.
    const rail = r > l ? "column" : innerWidth > innerHeight && !l && !r && innerWidth < 1000 ? "edge" : null;
    if (rail) document.documentElement.dataset.rail = rail;
    else delete document.documentElement.dataset.rail;
  };
  set();
  addEventListener("resize", set);
};

/** Tapping a turn alert opens its room (the push carries the room's path as `url`). Capacitor holds a
 *  tap that launched the app until this listener is added, so it covers cold starts too. */
export const openTappedPushes = () =>
  void nativePlugin("PushNotifications")?.addListener("pushNotificationActionPerformed", (a) => {
    const url = a.notification?.data?.url;
    if (typeof url === "string" && /^\/[A-Za-z]{4}$/.test(url) && url !== location.pathname) location.assign(url);
  });

/** Tells the app's updater (ios/App/App/SceneDelegate.swift) that this web bundle booted, so a
 *  freshly downloaded one is kept; one that never says so is dropped for the last good bundle. */
export const bundleBooted = () => (window as any).webkit?.messageHandlers?.fgReady?.postMessage(true);
