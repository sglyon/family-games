import { DurableObject } from "cloudflare:workers";
import { AVATARS } from "./deck";
import { GAMES } from "./games";
import { Option } from "effect";
import { decodeEnvelope, decodeRoomAct, isEnvelope, type RoomAct, type State } from "./protocol";
import { Refusal } from "./kit/refusal";
import { syncReply } from "./kit/timesync";
import { noteDealt } from "./kit/memory";
import { pickOne, rid, shuffleInPlace } from "./kit/rng";
import * as Lobby from "./lobby";
import { TEAM_PRESETS, type Actor, type RoomCtx, type RoomState } from "./types";
import { cleanSub, send as sendPush, type VapidKeys } from "./push/webpush";
import { turnPings } from "./push/turns";
import type { Album } from "./albums/album";
import { cleanApns, sendApns, type ApnsKeys } from "./push/apns";

// Idle rooms hibernate: sockets use the Hibernation API (acceptWebSocket, attachments for per-socket
// state), keep-alive pings are answered by the runtime without waking the room, and nothing here
// runs a JS timer. The only wake-ups an untouched room gets are its alarm. A room nobody has acted
// in for ROOM_TTL_MS (TV left on overnight included: pings don't count) is closed and wiped.
const ROOM_TTL_MS = 12 * 3600_000; // idle rooms are wiped after 12h
/** A game alarm that is still due right after the game ticked is stuck; retry it this much later. */
const STALE_ALARM_RETRY_MS = 30_000;
const MAX_PLAYERS = 40;
const MAX_GUESTS_PER_PHONE = 8;
const MAX_ALBUMS = 20; // albums a room remembers it made; the albums themselves have no limit
const MAX_SCREENS = 6; // second TVs in one room
const BLOB = "blob:"; // storage key prefix for game blobs (photos)

/** pid is the phone's owner; seat is who it is playing as (the owner, or one of their guests).
 *  hidden: the page is in the background (the socket can outlive that for a while).
 *  "screen" is a second TV (another house on a video call): it shows what the TV shows and plays
 *  its own sound, but it can't change anything. Joining one needs only the room code. */
interface Attachment { role: "host" | "player" | "screen"; pid?: string; seat?: string; hidden?: boolean }

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ALBUMS: DurableObjectNamespace<Album>;
  VOICE?: R2Bucket;
  OPENAI_API_KEY?: string;
  /** Web Push sender keys (`npm run push:keys` makes and stores them). No keys, no pushes. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** APNs auth key for the iOS app: the .p8 file's contents, its key id, and the team id. */
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
}

export const vapidOf = (env: Pick<Env, "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY">): VapidKeys | null =>
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: "https://family-games.sglyon.workers.dev" }
    : null;

export const apnsOf = (env: Pick<Env, "APNS_KEY" | "APNS_KEY_ID" | "APNS_TEAM_ID">): ApnsKeys | null =>
  env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID
    ? { privateKey: env.APNS_KEY, keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, topic: "com.lyoncubs.gamenight" }
    : null;

/** New lines a room may have spoken in the TV voice per hour (cached lines are free). */
const VOICE_PER_HOUR = 500;

function token() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function reject(code: number, reason: string) {
  const pair = new WebSocketPair();
  pair[1].accept();
  pair[1].send(JSON.stringify({ t: "fatal", code, msg: reason }));
  pair[1].close(code, reason.slice(0, 100));
  return new Response(null, { status: 101, webSocket: pair[0] });
}

export class Room extends DurableObject<Env> {
  state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>("state")) ?? null;
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ---- RPC from the Worker ----
  async create(code: string): Promise<{ ok: boolean; hostToken?: string }> {
    if (this.state) return { ok: false };
    const now = Date.now();
    this.state = {
      code, createdAt: now, lastActivity: now, hostToken: token(),
      players: {}, order: [], vip: null, teamCount: 2, gameId: null, game: null, lastGameOpts: {},
    };
    await this.save();
    return { ok: true, hostToken: this.state.hostToken };
  }

  async exists(): Promise<boolean> {
    return this.state !== null;
  }

  /** May this room have one more new line spoken? Counts against an hourly cap. The count is
   *  stored, since the room's memory goes whenever it hibernates. */
  async voiceTicket(): Promise<boolean> {
    if (!this.state) return false;
    const now = Date.now();
    let w = (await this.ctx.storage.get<{ start: number; used: number }>("voice")) ?? { start: 0, used: 0 };
    if (now - w.start > 3600_000) w = { start: now, used: 0 };
    if (w.used >= VOICE_PER_HOUR) return false;
    await this.ctx.storage.put("voice", { start: w.start, used: w.used + 1 });
    return true;
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const s = this.state;
    if (!s) return reject(4004, "That room doesn't exist (or it ended).");
    const url = new URL(req.url);
    const role = url.searchParams.get("role");
    const tok = url.searchParams.get("token") ?? "";
    let att: Attachment;
    let welcome: any = null;

    if (role === "host") {
      if (tok !== s.hostToken) return reject(4001, "This screen isn't the host for that room.");
      att = { role: "host" };
    } else if (role === "screen") {
      if (this.screenCount() >= MAX_SCREENS) return reject(4009, "That room has all the screens it can take.");
      att = { role: "screen" };
    } else {
      let p = tok ? Object.values(s.players).find((x) => x.token === tok) : undefined;
      const name = (url.searchParams.get("name") ?? "").trim().slice(0, 16);
      // the same name again from a phone that lost its token (the Home Screen app keeps its own
      // storage, or the browser was cleared): take back that seat if nobody is in it
      if (!p && name) p = this.reclaim(name);
      if (!p) {
        let avatar = url.searchParams.get("avatar") ?? "";
        if (!AVATARS.includes(avatar)) avatar = pickOne(AVATARS);
        if (!name && !url.searchParams.has("avatar")) return reject(4010, "Please join again.");
        if (s.order.length >= MAX_PLAYERS) return reject(4009, "That room is full.");
        p = {
          id: rid(), token: token(), name: name || "Player", avatar,
          team: this.smallestTeam(), joinedAt: Date.now(),
        };
        s.players[p.id] = p;
        s.order.push(p.id);
        if (!s.vip || s.players[s.vip]?.hostedBy) s.vip = p.id;
        const g = this.game();
        g?.onJoin?.(this.roomCtx(), s.game, p.id);
      }
      att = { role: "player", pid: p.id };
      welcome = { t: "welcome", pid: p.id, token: p.token };
    }

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [att.role, att.pid ?? att.role]);
    pair[1].serializeAttachment(att);
    if (welcome) pair[1].send(JSON.stringify(welcome));
    await this.touch();
    this.broadcast();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = this.state;
    if (!s) { ws.close(4004, "room gone"); return; }
    const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
    const time = syncReply(text, Date.now()); // clock sync: answer this socket alone, nothing changes
    if (time) { ws.send(time); return; }
    const att = ws.deserializeAttachment() as Attachment;
    if (att.role === "screen") return; // a second TV only watches: drop it, and it isn't activity
    if (att.role === "player" && !s.players[att.pid!]) { ws.close(4003, "removed"); return; }
    const actor = this.actorOf(att);
    const json = decodeEnvelope(text);
    if (Option.isNone(json) || !isEnvelope(json.value)) return; // not an action: drop it
    const g = this.game();
    // a quiet game action (a draft): keep it, but don't run timers or re-send every screen
    if (g && json.value.scope === "game") {
      const act = g.decodeAct(json.value);
      if (Option.isSome(act) && g.quiet?.(act.value)) {
        try {
          g.action(this.roomCtx(), s.game, actor, act.value);
        } catch (e) {
          if (!(e instanceof Refusal)) console.error(e);
          return;
        }
        await this.touch();
        return;
      }
    }
    try {
      if (g) g.tick(this.roomCtx(), s.game);
      if (json.value.scope === "game") {
        if (!g) throw new Refusal("No game running");
        // not one of this game's actions: drop it (but still save and send what tick() changed)
        const act = g.decodeAct(json.value);
        if (Option.isSome(act)) g.action(this.roomCtx(), s.game, actor, act.value);
      } else {
        const act = decodeRoomAct(json.value);
        if (Option.isSome(act)) this.roomAction(actor, act.value, ws, att);
      }
    } catch (e) {
      if (e instanceof Refusal) ws.send(JSON.stringify({ t: "error", msg: e.message }));
      else { console.error(e); ws.send(JSON.stringify({ t: "error", msg: "Something went wrong" })); }
    }
    await this.touch();
    this.broadcast();
    this.ctx.waitUntil(this.keep());
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    // complete the close handshake (our compatibility date predates the runtime doing it for us);
    // 1005/1006 are not codes a close frame may carry
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch { /* already closed */ }
    await this.gone(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.gone(ws);
  }

  /** A phone dropped off. The game may stop waiting on it (tick() sees who is still here), so
   *  let it react, keep what it changed, and tell everyone. Not activity: the idle clock keeps running. */
  async gone(ws: WebSocket) {
    const s = this.state;
    const g = this.game();
    if (s && g) {
      try {
        g.tick(this.roomCtx(ws), s.game);
        await this.save();
        await this.schedule();
      } catch (e) { console.error(e); }
    }
    this.broadcast(ws);
    this.ctx.waitUntil(this.keep());
  }

  async alarm() {
    const s = this.state;
    if (!s) return;
    if (Date.now() - s.lastActivity > ROOM_TTL_MS) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4004, "room expired");
      this.state = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    const g = this.game();
    // A late alarm can find several deadlines due in a row: let the game catch up on each.
    for (let i = 0; g && i < 5; i++) {
      g.tick(this.roomCtx(), s.game);
      const next = g.nextAlarm(s.game);
      if (next === null || next > Date.now()) break;
    }
    this.sweepBlobs();
    await this.save();
    await this.schedule(true);
    this.broadcast();
    this.ctx.waitUntil(this.keep());
  }

  // ---- albums: what a game leaves behind (GameModule.keepsake) ----
  private keeping = "";

  /** Save the running game's keepsake if there's one this room hasn't saved. It runs beside the
   *  game, never holding it up; if it fails, the next thing that happens in the room tries again. */
  async keep() {
    const s = this.state;
    const k = this.game()?.keepsake?.(this.roomCtx(), s!.game);
    if (!s || !k) return;
    let a = s.albums?.find((x) => x.run === k.run);
    const what = `${k.run}:${k.rev}`;
    if (this.keeping === what || (a && (a.gone || a.rev >= k.rev))) return;
    this.keeping = what;
    if (!a) {
      a = { id: token(), key: token(), run: k.run, rev: 0, playedAt: Date.now(), for: [] };
      s.albums = [...(s.albums ?? []), a].slice(-MAX_ALBUMS);
    }
    const here = [...s.order];
    try {
      const saved = await this.env.ALBUMS.get(this.env.ALBUMS.idFromName(a.id)).save({
        key: a.key, room: s.code, playedAt: a.playedAt, rev: k.rev, first: a.rev === 0, content: k.content(),
      });
      if (saved) {
        a.rev = Math.max(a.rev, k.rev);
        a.for = [...new Set([...a.for, ...here])];
      } else a.gone = true;
    } catch (e) {
      console.error(`room ${s.code}: album not saved`, e);
      return;
    } finally {
      if (this.keeping === what) this.keeping = "";
    }
    if (this.state !== s) return;
    await this.save();
    this.broadcast();
  }

  /** RPC from the Worker: someone deleted an album made here. */
  async albumDeleted(id: string): Promise<void> {
    const a = this.state?.albums?.find((x) => x.id === id);
    if (!a) return;
    a.gone = true;
    await this.save();
    this.broadcast();
  }

  // ---- room-level actions ----
  roomAction(actor: Actor, msg: RoomAct, ws?: WebSocket, att?: Attachment) {
    const s = this.state!;
    const ctl = this.isController(actor);
    switch (msg.a) {
      case "setTeams": {
        if (!ctl) throw new Refusal("Not allowed");
        const n = Math.min(TEAM_PRESETS.length, Math.max(2, Number(msg.n) | 0));
        s.teamCount = n;
        this.shuffleTeams();
        return;
      }
      case "shuffleTeams":
        if (!ctl) throw new Refusal("Not allowed");
        this.shuffleTeams();
        return;
      case "movePlayer": {
        const p = s.players[msg.pid];
        if (!p) return;
        const self = actor.kind === "player" && actor.pid === p.id;
        if (!ctl && !(self && !s.gameId)) throw new Refusal("Not allowed");
        p.team = ((Number(msg.team) % s.teamCount) + s.teamCount) % s.teamCount;
        return;
      }
      case "kick": {
        if (!ctl) throw new Refusal("Not allowed");
        const p = s.players[msg.pid];
        if (!p) return;
        // a phone leaves with the guests it carries
        for (const g of this.guestsOf(p.id)) this.removePlayer(g);
        this.removePlayer(p.id);
        for (const ws of this.ctx.getWebSockets(p.id)) ws.close(4003, "removed");
        return;
      }
      case "setVip":
        // the TV, or the helper handing the job to someone else
        if (!ctl) throw new Refusal("Only the host screen or the helper can do that");
        if (s.players[msg.pid]?.hostedBy) throw new Refusal("The helper needs their own phone");
        if (s.players[msg.pid]) s.vip = msg.pid;
        return;
      case "addGuest": {
        const owner = att?.role === "player" ? att.pid! : null;
        if (!owner) throw new Refusal("Add players from a phone");
        const name = msg.name.trim().slice(0, 16);
        if (!name) throw new Refusal("Type their name first");
        if (s.order.length >= MAX_PLAYERS) throw new Refusal("The room is full");
        if (this.guestsOf(owner).length >= MAX_GUESTS_PER_PHONE) throw new Refusal("That's a lot for one phone!");
        const clash = this.devicePlayers(owner).find((id) => s.players[id].name.toLowerCase() === name.toLowerCase());
        let gid = clash && s.players[clash].hostedBy ? clash : null;
        if (clash && !gid) throw new Refusal("That's your name! Pick another");
        if (!gid) {
          const avatar = AVATARS.includes(msg.avatar) ? msg.avatar : pickOne(AVATARS);
          const g = { id: rid(), token: token(), name, avatar, team: this.smallestTeam(), joinedAt: Date.now(), hostedBy: owner };
          s.players[g.id] = g;
          s.order.push(g.id);
          gid = g.id;
          this.game()?.onJoin?.(this.roomCtx(), s.game, g.id);
        }
        // play the first move as them (e.g. their answer). Typing a guest's name again reuses them.
        if (msg.then) {
          const game = this.game();
          if (!game) throw new Refusal("No game running");
          const act = game.decodeAct(msg.then);
          if (Option.isSome(act)) game.action(this.roomCtx(), s.game, { kind: "player", pid: gid }, act.value);
        }
        return;
      }
      case "removeGuest": {
        const g = s.players[msg.pid];
        if (!g?.hostedBy) return;
        const owner = att?.role === "player" ? att.pid : null;
        if (!ctl && owner !== g.hostedBy) throw new Refusal("Not allowed");
        this.removePlayer(g.id);
        return;
      }
      case "pushSub": {
        // a phone's own push subscription (web, or the iOS app's APNs token); its guests' turns go to it too
        const owner = att?.role === "player" ? att.pid! : null;
        if (!owner) return;
        const sub = msg.sub === null ? null : (cleanSub(msg.sub) ?? cleanApns(msg.sub));
        if (msg.sub !== null && !sub) throw new Refusal("That phone can't get turn alerts");
        s.push ??= {};
        if (sub) s.push[owner] = sub;
        else delete s.push[owner];
        return;
      }
      case "presence": {
        if (!ws || !att || att.role !== "player") return;
        ws.serializeAttachment({ ...(ws.deserializeAttachment() as Attachment), hidden: msg.hidden });
        return;
      }
      case "seat": {
        if (!ws || att?.role !== "player") return;
        if (!this.devicePlayers(att.pid!).includes(msg.pid)) throw new Refusal("That's not one of yours");
        ws.serializeAttachment({ ...(ws.deserializeAttachment() as Attachment), seat: msg.pid === att.pid ? undefined : msg.pid });
        return;
      }
      case "rename": {
        if (actor.kind !== "player" || att?.role !== "player") return;
        // yourself (or the seat you're playing as), or any player this phone carries
        const pid = msg.pid ?? actor.pid;
        if (!this.devicePlayers(att.pid!).includes(pid)) throw new Refusal("That's not one of yours");
        const p = s.players[pid];
        const name = String(msg.name ?? "").trim().slice(0, 16);
        if (!name) throw new Refusal("Type a name first");
        // names tell players apart (in reveals, and a phone that lost its token rejoins by name)
        const key = name.toLowerCase();
        if (Object.values(s.players).some((x) => x.id !== pid && x.name.toLowerCase() === key)) throw new Refusal(`Someone's already called ${name}`);
        p.name = name;
        if (AVATARS.includes(msg.avatar)) p.avatar = msg.avatar;
        return;
      }
      case "startGame": {
        if (!ctl) throw new Refusal("Not allowed");
        const g = GAMES[msg.game];
        if (!g) throw new Refusal("Unknown game");
        if (s.order.length < g.minPlayers) throw new Refusal("Need at least " + g.minPlayers + " players");
        const opts = Lobby.startOpts(g, s.lastGameOpts[g.id], s.pick, msg.opts ?? {});
        s.lastGameOpts[g.id] = opts;
        for (const p of Object.values(s.players)) if (p.team === null || p.team >= s.teamCount) p.team = this.smallestTeam();
        s.gameId = g.id;
        s.game = g.start(this.roomCtx(), opts);
        return;
      }
      case "pickGame":
        if (!ctl) throw new Refusal("Not allowed");
        if (s.gameId) throw new Refusal("Quit this game first");
        s.pick = Lobby.pickGame(GAMES, msg.game);
        return;
      case "setOpt":
        if (!ctl) throw new Refusal("Not allowed");
        if (s.gameId) throw new Refusal("Quit this game first");
        s.pick = Lobby.setOpt(GAMES, this.pick(), msg.key, msg.value);
        return;
      case "tv":
        if (!ctl) throw new Refusal("Only the host screen or the helper can do that");
        s.tv = Lobby.tvCommand({ ...Lobby.NO_TV, ...s.tv }, msg.cmd, msg.game ?? null, GAMES, actor.kind === "host" ? "tv" : "phone");
        return;
      case "endGame":
        if (!ctl) throw new Refusal("Not allowed");
        s.gameId = null;
        s.game = null;
        return;
    }
  }

  // ---- helpers ----
  pick(): Lobby.Pick {
    const s = this.state!;
    return s.pick && GAMES[s.pick.game] ? s.pick : Lobby.firstPick(Object.values(GAMES));
  }

  game() {
    const s = this.state;
    return s?.gameId ? GAMES[s.gameId] : null;
  }

  /** A guest's phone runs the game if its owner does. */
  isController(a: Actor) {
    if (a.kind === "host") return true;
    const s = this.state;
    if (!s?.vip) return false;
    return a.pid === s.vip || s.players[a.pid]?.hostedBy === s.vip;
  }

  /** Who a socket is acting as: the TV, the phone's owner, or the guest it is seated as. A second
   *  TV sees what the TV sees (it never acts: webSocketMessage drops what it sends). */
  actorOf(att: Attachment): Actor {
    if (att.role === "host" || att.role === "screen") return { kind: "host" };
    const seat = att.seat && this.state?.players[att.seat]?.hostedBy === att.pid ? att.seat : att.pid!;
    return { kind: "player", pid: seat };
  }

  /** A phone player with this name whose phone is gone, to rejoin as. */
  reclaim(name: string) {
    const s = this.state!;
    const conn = this.connectedSet();
    const key = name.toLowerCase();
    return Object.values(s.players).find((x) => !x.hostedBy && x.name.toLowerCase() === key && !conn.has(x.id));
  }

  /** Second TVs connected now. */
  screenCount(exclude?: WebSocket): number {
    return this.ctx.getWebSockets("screen").filter((ws) => ws !== exclude && ws.readyState <= 1).length;
  }

  guestsOf(owner: string): string[] {
    const s = this.state!;
    return s.order.filter((id) => s.players[id]?.hostedBy === owner);
  }

  /** A phone's players: its owner first, then its guests. */
  devicePlayers(owner: string): string[] {
    return [owner, ...this.guestsOf(owner)];
  }

  removePlayer(pid: string) {
    const s = this.state!;
    if (!s.players[pid]) return;
    this.game()?.onLeave?.(this.roomCtx(), s.game, pid);
    delete s.players[pid];
    if (s.push) delete s.push[pid];
    s.order = s.order.filter((x) => x !== pid);
    if (s.vip === pid) s.vip = s.order.find((id) => !s.players[id].hostedBy) ?? null;
  }

  connectedSet(exclude?: WebSocket): Set<string> {
    const set = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || ws.readyState > 1) continue;
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "screen") continue; // not a player, and not the TV the room waits on
      set.add(a.role === "host" ? "@host" : a.pid!);
    }
    // a guest is awake whenever the phone carrying them is
    for (const p of Object.values(this.state?.players ?? {})) if (p.hostedBy && set.has(p.hostedBy)) set.add(p.id);
    return set;
  }

  roomCtx(exclude?: WebSocket): RoomCtx {
    const s = this.state!;
    const conn = this.connectedSet(exclude);
    return {
      now: Date.now(),
      state: s,
      isController: (a) => this.isController(a),
      playersOnTeam: (t) => s.order.map((id) => s.players[id]).filter((p) => p && p.team === t),
      activeTeams: () => [...Array(s.teamCount).keys()].filter((t) => s.order.some((id) => s.players[id]?.team === t)),
      connected: (pid) => conn.has(pid),
      blobs: { put: (bytes, type) => this.putBlob(bytes, type) },
    };
  }

  // ---- blobs: photos a game keeps beside its state (see BlobStore in types.ts) ----
  putBlob(bytes: Uint8Array, type: string): string {
    const s = this.state!;
    const id = token();
    s.blobs = [...(s.blobs ?? []), id];
    this.ctx.storage.put(BLOB + id, { type, bytes }).catch((e) => console.error("blob put", e));
    return id;
  }

  /** Delete every stored blob the running game doesn't list any more (all of them between games). */
  sweepBlobs() {
    const s = this.state;
    if (!s?.blobs?.length) return;
    const g = this.game();
    const live = new Set(g?.blobs?.(s.game) ?? []);
    const dead = s.blobs.filter((id) => !live.has(id));
    if (!dead.length) return;
    s.blobs = s.blobs.filter((id) => live.has(id));
    this.ctx.storage.delete(dead.map((id) => BLOB + id)).catch((e) => console.error("blob delete", e));
  }

  /** RPC from the Worker: a blob the running game still uses, for a screen in this room. */
  async blob(id: string): Promise<{ type: string; bytes: Uint8Array } | null> {
    if (!this.state?.blobs?.includes(id)) return null;
    return (await this.ctx.storage.get<{ type: string; bytes: Uint8Array }>(BLOB + id)) ?? null;
  }

  smallestTeam(): number {
    const s = this.state!;
    const counts = Array(s.teamCount).fill(0);
    for (const p of Object.values(s.players)) if (p.team !== null && p.team < s.teamCount) counts[p.team]++;
    return counts.indexOf(Math.min(...counts));
  }

  shuffleTeams() {
    const s = this.state!;
    const ids = shuffleInPlace([...s.order]);
    ids.forEach((id, i) => (s.players[id].team = i % s.teamCount));
  }

  async save() {
    const s = this.state;
    if (!s) return;
    const g = this.game();
    if (g?.dealt) noteDealt(s, g.id, g.dealt(s.game));
    await this.ctx.storage.put("state", s);
  }

  async touch() {
    const s = this.state;
    if (!s) return;
    s.lastActivity = Date.now();
    this.sweepBlobs();
    await this.save();
    await this.schedule();
  }

  /** Set the room's one alarm: the game's next deadline, else the idle expiry. `stale` is a game
   *  deadline the alarm just fired for and the game would not act on; it is retried later instead of
   *  at once, so a stuck deadline can't spin the alarm and keep the room from sleeping. */
  async schedule(stale = false) {
    const s = this.state!;
    const g = this.game();
    let gameAt = g ? g.nextAlarm(s.game) : null;
    const now = Date.now();
    if (stale && gameAt !== null && gameAt <= now) {
      console.warn(`room ${s.code}: ${s.gameId} alarm still due after tick; retrying in ${STALE_ALARM_RETRY_MS / 1000}s`);
      gameAt = now + STALE_ALARM_RETRY_MS;
    }
    const expireAt = s.lastActivity + ROOM_TTL_MS + 1000;
    await this.ctx.storage.setAlarm(gameAt ? Math.min(gameAt, expireAt) : expireAt);
  }

  /** Push "your turn" to sleeping phones the game has just started waiting on (src/push/turns.ts). */
  pingTurns(waiting: Set<string>, exclude?: WebSocket) {
    const s = this.state!;
    const g = this.game();
    const keys = vapidOf(this.env);
    const apns = apnsOf(this.env);
    const log = (s.pushLog ??= { waiting: [], sent: {} });
    const prev = new Set(log.waiting);
    const changed = waiting.size !== prev.size || [...waiting].some((p) => !prev.has(p));
    if (!changed) return;
    log.waiting = [...waiting];
    // only phones we hold sender keys for
    const subs = Object.fromEntries(Object.entries(s.push ?? {}).filter(([, x]) => ("apns" in x ? apns : keys)));
    if (!g || !Object.keys(subs).length) return;
    const awake = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || ws.readyState !== 1) continue;
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "player" && !a.hidden) awake.add(a.pid!);
    }
    const now = Date.now();
    const pings = turnPings({
      players: s.players, game: g.title, now, prev, waiting,
      subs: new Set(Object.keys(subs)),
      away: new Set(Object.keys(subs).filter((p) => !awake.has(p))),
      lastSent: log.sent,
    });
    for (const ping of pings) {
      const sub = subs[ping.device];
      log.sent[ping.device] = now;
      const payload = { title: ping.title, body: ping.body, url: `/${s.code}`, tag: `turn-${s.code}` };
      this.ctx.waitUntil(
        ("apns" in sub ? sendApns(sub, payload, apns!, { ttl: 90 }) : sendPush(sub, payload, keys!, { ttl: 90, topic: `turn-${s.code}` }))
          .then((r) => {
            if (!r.ok && r.gone && s.push?.[ping.device] === sub) delete s.push[ping.device];
            if (!r.ok) console.warn(`push: ${r.status} for ${ping.device}`);
          })
          .catch((e) => console.error("push failed", e)),
      );
    }
    if (pings.length) void this.save();
  }

  broadcast(exclude?: WebSocket) {
    const s = this.state;
    if (!s) return;
    const conn = this.connectedSet(exclude);
    const ctx = this.roomCtx();
    ctx.connected = (pid) => conn.has(pid);
    const g = this.game();
    const room: State["room"] = {
      code: s.code,
      teamCount: s.teamCount,
      teams: TEAM_PRESETS.slice(0, s.teamCount),
      players: s.order.map((id) => {
        const p = s.players[id];
        return { id, name: p.name, avatar: p.avatar, team: p.team, connected: conn.has(id), vip: s.vip === id, guestOf: p.hostedBy ?? null };
      }),
      hostConnected: conn.has("@host"),
      screens: this.screenCount(exclude),
      vip: s.vip,
      gameId: s.gameId,
      games: Object.values(GAMES).map((x) => ({ id: x.id, title: x.title, emoji: x.emoji, blurb: x.blurb, minPlayers: x.minPlayers, defaultOpts: { ...x.defaultOpts, ...s.lastGameOpts[x.id] } })),
      pick: this.pick(),
      tv: { ...Lobby.NO_TV, ...s.tv },
      avatars: AVATARS,
    };
    const now = Date.now();
    const waiting = new Set(g?.waitingOn?.(ctx, s.game) ?? []);
    this.pingTurns(waiting, exclude);
    const run = g?.keepsake?.(ctx, s.game)?.run;
    const albums = (s.albums ?? []).filter((x) => x.rev > 0 && !x.gone);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || ws.readyState !== 1) continue;
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "player" && !s.players[a.pid!]) continue;
      const viewer = this.actorOf(a);
      const me = viewer.kind === "player" ? room.players.find((p) => p.id === viewer.pid) : null;
      const seats = a.role === "player" ? this.devicePlayers(a.pid!) : [];
      const device = viewer.kind === "player"
        ? { owner: a.pid!, seat: viewer.pid, seats, waiting: seats.filter((id) => waiting.has(id)) }
        : null;
      const game = g ? g.view(ctx, s.game, viewer) : null;
      const controller = a.role !== "screen" && this.isController(viewer);
      const out: State = { t: "state", now, role: a.role, me: me ?? null, device, controller, room, game, albums: albums.filter((x) => a.role !== "player" || x.for.includes(a.pid!)).map((x) => ({ id: x.id, key: a.role === "player" ? x.key : null, current: x.run === run })) };
      try {
        ws.send(JSON.stringify(out));
      } catch { /* socket went away */ }
    }
  }
}
