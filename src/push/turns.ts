// Who gets a "your turn" push: a phone whose player (or a guest it carries) has just become
// someone the game is waiting on, while that phone is asleep or the page is in the background.
// Pure, so the room can call it after every change and tests can pin the rules down.

export interface TurnPingInput {
  readonly players: Readonly<Record<string, { readonly name: string; readonly hostedBy?: string | null }>>;
  /** The running game's title, for the message. */
  readonly game: string;
  readonly now: number;
  /** Who the game was waiting on before this change, and now. */
  readonly prev: ReadonlySet<string>;
  readonly waiting: ReadonlySet<string>;
  /** Phones (by owner pid) that have a push subscription. */
  readonly subs: ReadonlySet<string>;
  /** Phones (by owner pid) with no open socket or a hidden page. */
  readonly away: ReadonlySet<string>;
  /** When each phone was last pinged. */
  readonly lastSent: Readonly<Record<string, number>>;
}

export interface TurnPing {
  readonly device: string;
  readonly title: string;
  readonly body: string;
}

/** A phone gets at most one turn ping in this long, however fast the turns go. */
export const PING_GAP_MS = 20_000;

const list = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export const turnPings = (x: TurnPingInput): TurnPing[] => {
  const byDevice = new Map<string, string[]>();
  for (const pid of x.waiting) {
    if (x.prev.has(pid)) continue;
    const p = x.players[pid];
    if (!p) continue;
    const device = p.hostedBy ?? pid;
    byDevice.set(device, [...(byDevice.get(device) ?? []), pid]);
  }
  const out: TurnPing[] = [];
  for (const [device, pids] of byDevice) {
    if (!x.subs.has(device) || !x.away.has(device)) continue;
    if (x.now - (x.lastSent[device] ?? -Infinity) < PING_GAP_MS) continue;
    const owner = x.players[device];
    // the phone's owner may be waited on already (and not newly): say so with their guests
    const mine = x.waiting.has(device);
    const guests = pids.filter((p) => p !== device).map((p) => x.players[p].name);
    if (mine && owner)
      out.push({ device, title: `Your turn, ${owner.name}!`, body: `${x.game} is waiting on ${guests.length ? `you and ${list(guests)}` : "you"}.` });
    else
      out.push({ device, title: `${list(guests)}'s turn!`, body: `${x.game} is waiting on ${list(guests)}. Hand them your phone.` });
  }
  return out;
};
