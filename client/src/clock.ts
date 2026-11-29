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

/** Sync a fresh socket: a quick burst (the quickest of these wins), then now and then. */
export const startSync = (ws: WebSocket): (() => void) => {
  serverClock.reset();
  const ping = () => { if (ws.readyState === WebSocket.OPEN) ws.send(syncRequest(Date.now())); };
  const burst = [0, 150, 300, 600, 1000, 1600].map((ms) => setTimeout(ping, ms));
  const every = setInterval(ping, 12_000);
  return () => { burst.forEach(clearTimeout); clearInterval(every); };
};
