// Photo Hunt's camera on the phone: the browser's own camera (a file input with `capture`), then
// the photo is shrunk here so a room of 30 phones never ships full-size pictures. Re-encoding
// through a canvas also drops the photo's metadata (where and when it was taken).
import { MAX_PHOTO_BYTES, PHOTO_EDGE } from "../../../../src/games/photohunt/protocol";

/** inputs key: set while a photo is being shrunk and sent. */
export const PHOTO_BUSY = "ph:busy";

const loadImage = (file: Blob): Promise<HTMLImageElement> =>
  new Promise((ok, fail) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error("not an image")); };
    img.src = url;
  });

/** A drawable for the photo, upright (phones store sideways photos with a rotation flag). */
async function decode(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number }> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { src: b, w: b.width, h: b.height };
  } catch {
    const img = await loadImage(file); // Safari decodes HEIC here; it applies the rotation too
    return { src: img, w: img.naturalWidth, h: img.naturalHeight };
  }
}

const toBlob = (c: HTMLCanvasElement, q: number): Promise<Blob> =>
  new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("encode failed"))), "image/jpeg", q));

async function base64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The photo as base64 JPEG, longest side at most PHOTO_EDGE and under MAX_PHOTO_BYTES. */
export async function shrinkPhoto(file: Blob): Promise<string> {
  const { src, w, h } = await decode(file);
  for (const edge of [PHOTO_EDGE, 720, 480]) {
    const k = Math.min(1, edge / Math.max(w, h, 1));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext("2d");
    if (!g) throw new Error("no canvas");
    g.drawImage(src, 0, 0, c.width, c.height);
    for (const q of [0.75, 0.6]) {
      const out = await toBlob(c, q);
      if (out.size <= MAX_PHOTO_BYTES) return base64(out);
    }
  }
  throw new Error("too big");
}
