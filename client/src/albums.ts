// Old drawings, the browser side: this device's shelf of albums and the album endpoints. Browser APIs
// only; main.ts wraps each in a Command.
import { Option, Schema } from "effect";
import { Album, AlbumRef, Shelf } from "../../src/albums/protocol";
import { mergeRefs } from "../../src/albums/shelf";
import { nativePlugin, serverUrl } from "./native";

const KEY = "fg:albums";
const decodeRefs = Schema.decodeUnknownOption(Schema.Array(AlbumRef));
const decodeAlbum = Schema.decodeUnknownOption(Album);
const decodeShelf = Schema.decodeUnknownOption(Shelf);

export const localRefs = (): ReadonlyArray<AlbumRef> => {
  try {
    return Option.getOrElse(decodeRefs(JSON.parse(localStorage.getItem(KEY) ?? "[]")), () => []);
  } catch {
    return [];
  }
};
const saveRefs = (refs: ReadonlyArray<AlbumRef>) => {
  try { localStorage.setItem(KEY, JSON.stringify(refs)); } catch { /* private mode: the server's cookie still has them */ }
};

/** Remember `add`, then fetch the whole shelf. Null when the server can't be reached (what was
 *  added is still remembered here). */
export const syncShelf = async (add: ReadonlyArray<AlbumRef>): Promise<Shelf | null> => {
  const sent = mergeRefs(add, localRefs());
  if (add.length) saveRefs(sent);
  try {
    const r = await fetch(serverUrl("/api/albums/shelf"), { method: "POST", body: JSON.stringify(sent) });
    if (!r.ok) return null;
    const shelf = Option.getOrNull(decodeShelf(await r.json()));
    if (!shelf) return null;
    // keep anything another tab added while we waited
    const asked = new Set(sent.map((x) => x.id));
    saveRefs(mergeRefs(localRefs().filter((x) => !asked.has(x.id)), shelf.refs));
    return shelf;
  } catch {
    return null;
  }
};

export const fetchAlbum = async (id: string): Promise<Album | "gone" | null> => {
  try {
    const r = await fetch(serverUrl(`/api/albums/${id}`));
    if (r.status === 404) return "gone";
    return r.ok ? Option.getOrNull(decodeAlbum(await r.json())) : null;
  } catch {
    return null;
  }
};

export const deleteAlbum = async (id: string, key: string): Promise<boolean> => {
  try {
    const r = await fetch(serverUrl(`/api/albums/${id}/delete`), { method: "POST", body: key });
    if (r.ok) saveRefs(localRefs().filter((x) => x.id !== id));
    return r.ok;
  } catch {
    return false;
  }
};

/** The share sheet where there is one, else the clipboard. */
export const shareAlbum = async (url: string): Promise<"shared" | "copied" | "failed"> => {
  const o = { title: "Doodle Relay drawings", text: "Our Doodle Relay drawings", url };
  const native = nativePlugin("Share");
  try {
    if (native) await native.share(o);
    else if ("share" in navigator) await navigator.share(o);
    else {
      await (navigator as Navigator).clipboard.writeText(url);
      return "copied";
    }
    return "shared";
  } catch (e) {
    // closing the share sheet without picking anything isn't a failure
    return native || (e as Error)?.name === "AbortError" ? "shared" : "failed";
  }
};
