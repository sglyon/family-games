// This device's view of the room's clock (see src/kit/timesync.ts). The socket layer in main.ts
// feeds it sync replies and stamps outgoing game acts with `sentAt`; anything that needs the
// server's "now" more precisely than a state message's `now` (Freeze Dance's music cut) reads it.
import { ClockSync, syncRequest } from "../../src/kit/timesync";

export const serverClock = new ClockSync();

/** Server clock minus this device's clock: the synced estimate, else the fallback. */
export const offsetOr = (fallback: number): number => serverClock.offset() ?? fallback;

/** The server's clock right now, or null before the first sync reply. */
export const serverNow = (): number | null => {
  const o = serverClock.offset();
  return o === null ? null : Date.now() + o;
};

/** How stale the last sync may get before the next state message triggers another one. */
const RESYNC_MS = 12_000;
let lastSync = 0;

const ping = (ws: WebSocket) => {
  if (ws.readyState !== WebSocket.OPEN) return;
  lastSync = Date.now();
  ws.send(syncRequest(lastSync));
};

/** Sync a fresh socket: a quick burst (the quickest of these wins). After that, see `resync`. */
export const startSync = (ws: WebSocket): (() => void) => {
  serverClock.reset();
  const burst = [0, 150, 300, 600, 1000, 1600].map((ms) => setTimeout(() => ping(ws), ms));
  return () => burst.forEach(clearTimeout);
};

/** Top up the sync after the room has sent us something. The room is awake right then, so this
 *  adds no wake-up; a room nobody is touching sends nothing, gets no sync requests, and can
 *  hibernate. (A timer here would wake every idle room every few seconds, once per screen.) */
export const resync = (ws: WebSocket): void => {
  if (Date.now() - lastSync >= RESYNC_MS) ping(ws);
};
