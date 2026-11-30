// The iOS app (Capacitor, ios/) loads this same client from capacitor://localhost and talks to the
// live Worker. Capacitor injects window.Capacitor into the page, so native plugins are reached
// through it and the web build carries no Capacitor code.

type Plugins = {
  Haptics?: { impact(o: { style: "LIGHT" | "MEDIUM" | "HEAVY" }): Promise<void> };
  KeepAwake?: { keepAwake(): Promise<void> };
  PushNotifications?: {
    checkPermissions(): Promise<{ receive: string }>;
    requestPermissions(): Promise<{ receive: string }>;
    register(): Promise<void>;
    unregister(): Promise<void>;
    addListener(e: "registration", f: (t: { value: string }) => void): Promise<{ remove(): Promise<void> }>;
    addListener(e: "registrationError", f: (err: unknown) => void): Promise<{ remove(): Promise<void> }>;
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

/** Marks <html data-rail> when the status bar sits in a right-hand column (iPhone Duo, or any
 *  landscape screen), so floating buttons line up under it instead of in the top-left corner. */
export const watchRail = () => {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-right:env(safe-area-inset-right)";
  document.body.append(probe);
  const set = () => {
    // "column": a reserved right inset (Duo closed), where the camera and clock sit taller
    const rail = parseFloat(getComputedStyle(probe).paddingRight) > 0 ? "column" : innerWidth > innerHeight ? "edge" : null;
    if (rail) document.documentElement.dataset.rail = rail;
    else delete document.documentElement.dataset.rail;
  };
  set();
  addEventListener("resize", set);
};
