// A device's shelf is kept twice. localStorage works everywhere (the iOS app included), but Safari
// clears it after a week without a visit, and game nights are further apart than that. So the
// browser also gets a cookie set by the server, which Safari leaves alone. Reading the shelf merges
// the two and refreshes both.
import type { AlbumRef } from "./protocol";

export const SHELF_COOKIE = "fg_albums";
/** Albums one device remembers; older ones still open by their link. */
export const SHELF_MAX = 100;
/** A cookie holds about 4 KB: the newest 50 refs. */
export const COOKIE_MAX = 50;
const COOKIE_DAYS = 400; // the longest browsers allow; every visit renews it

/** Both lists as one, first list first. The same album twice keeps the key if either has it. */
export const mergeRefs = (...lists: ReadonlyArray<ReadonlyArray<AlbumRef>>): AlbumRef[] => {
  const all = new Map<string, AlbumRef>();
  for (const r of lists.flat()) all.set(r.id, { id: r.id, key: all.get(r.id)?.key ?? r.key });
  return [...all.values()].slice(0, SHELF_MAX);
};

export const readCookie = (header: string | null): AlbumRef[] => {
  const value = header?.split(/;\s*/).find((c) => c.startsWith(`${SHELF_COOKIE}=`))?.slice(SHELF_COOKIE.length + 1) ?? "";
  return value.split("_").flatMap((x) => {
    const m = x.match(/^([0-9a-f]{32})(?:\.([0-9a-f]{32}))?$/);
    return m ? [{ id: m[1], key: m[2] ?? null }] : [];
  });
};

/** Only the album endpoints get the cookie, and page scripts never see it. */
export const writeCookie = (refs: ReadonlyArray<AlbumRef>, secure: boolean): string => {
  const value = refs.slice(0, COOKIE_MAX).map((r) => (r.key ? `${r.id}.${r.key}` : r.id)).join("_");
  return `${SHELF_COOKIE}=${value}; Path=/api/albums; Max-Age=${COOKIE_DAYS * 86_400}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
};
