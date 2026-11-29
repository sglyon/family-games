// Clock sync between a phone (or the TV) and the room, NTP style, so a game can time things
// fairly across devices on different Wi-Fi. The client sends {"t":"sync","c":<its clock>}; the
// room answers on that socket only with {"t":"time","c":<echo>,"s":<server clock>}. Of the recent
// round trips, the quickest gives the best estimate of server-minus-client, since its one-way
// delays are both small and nearly equal.
//
// Freeze Dance uses it twice: the TV cuts the music at a server-clock instant, and phones stamp
// each tap with its server-clock time (`sentAt`), so slow Wi-Fi doesn't make anyone look slow.

export const isSync = (raw: string): boolean => raw.startsWith('{"t":"sync"');

/** The room's answer to a sync request, or null if it isn't one. */
export const syncReply = (raw: string, now: number): string | null => {
  if (!isSync(raw)) return null;
  try {
    const c = (JSON.parse(raw) as { c?: unknown }).c;
    return typeof c === "number" && Number.isFinite(c) ? JSON.stringify({ t: "time", c, s: now }) : null;
  } catch {
    return null;
  }
};

export const syncRequest = (clientNow: number): string => JSON.stringify({ t: "sync", c: clientNow });

interface Sample { readonly offset: number; readonly rtt: number; readonly at: number }

/** Keeps the last few round trips and estimates server-minus-client clock offset. */
export class ClockSync {
  private samples: Sample[] = [];
  constructor(private readonly keep = 10) {}

  /** A reply came back: `c` is when we sent it, `s` the server's clock, `recv` when it arrived. */
  add(c: number, s: number, recv: number): void {
    const rtt = recv - c;
    if (!(rtt >= 0) || rtt > 10_000) return;
    this.samples.push({ offset: s - (c + recv) / 2, rtt, at: recv });
    if (this.samples.length > this.keep) this.samples.shift();
  }

  /** Handle a raw socket message if it's a sync reply; true when it was one. */
  take(raw: string, recv: number): boolean {
    if (!raw.startsWith('{"t":"time"')) return false;
    try {
      const m = JSON.parse(raw) as { c?: unknown; s?: unknown };
      if (typeof m.c === "number" && typeof m.s === "number") this.add(m.c, m.s, recv);
    } catch { /* not ours */ }
    return true;
  }

  /** Server clock minus this device's clock, from the quickest recent round trip; null before any. */
  offset(): number | null {
    if (!this.samples.length) return null;
    return this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  }

  /** The quickest recent round trip (ms), or null. */
  rtt(): number | null {
    return this.samples.length ? Math.min(...this.samples.map((x) => x.rtt)) : null;
  }

  reset(): void {
    this.samples = [];
  }
}

/** Stamp an outgoing game act with the server-clock time it was sent (`sentAt`). Games that care
 *  (Freeze Dance) read it; every other game's decoder ignores the extra field. */
export const stampAct = (json: string, serverNow: number | null): string =>
  serverNow !== null && json.startsWith('{"t":"act","scope":"game"') && json.endsWith("}") && !json.includes('"sentAt"')
    ? `${json.slice(0, -1)},"sentAt":${Math.round(serverNow)}}`
    : json;
