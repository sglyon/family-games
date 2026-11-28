import { DurableObject } from "cloudflare:workers";
import { AVATARS } from "./deck";
import { GAMES } from "./games";
import { Option } from "effect";
import { decodeEnvelope, decodeRoomAct, isEnvelope, type RoomAct, type State } from "./protocol";
import { ActionError, TEAM_PRESETS, type Actor, type RoomCtx, type RoomState } from "./types";

const ROOM_TTL_MS = 12 * 3600_000; // idle rooms are wiped after 12h
const MAX_PLAYERS = 40;

interface Attachment { role: "host" | "player"; pid?: string }

export interface Env { ROOMS: DurableObjectNamespace<Room> }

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
    } else {
      let p = tok ? Object.values(s.players).find((x) => x.token === tok) : undefined;
      if (!p) {
        const name = (url.searchParams.get("name") ?? "").trim().slice(0, 16);
        let avatar = url.searchParams.get("avatar") ?? "";
        if (!AVATARS.includes(avatar)) avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
        if (!name && !url.searchParams.has("avatar")) return reject(4010, "Please join again.");
        if (s.order.length >= MAX_PLAYERS) return reject(4009, "That room is full.");
        p = {
          id: crypto.randomUUID().slice(0, 8), token: token(), name: name || "Player", avatar,
          team: this.smallestTeam(), joinedAt: Date.now(),
        };
        s.players[p.id] = p;
        s.order.push(p.id);
        if (!s.vip) s.vip = p.id;
        const g = this.game();
        g?.onJoin?.(this.roomCtx(), s.game, p.id);
      }
      att = { role: "player", pid: p.id };
      welcome = { t: "welcome", pid: p.id, token: p.token };
    }

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [att.role, att.pid ?? "host"]);
    pair[1].serializeAttachment(att);
    if (welcome) pair[1].send(JSON.stringify(welcome));
    await this.touch();
    this.broadcast();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = this.state;
    if (!s) { ws.close(4004, "room gone"); return; }
    const att = ws.deserializeAttachment() as Attachment;
    const actor: Actor = att.role === "host" ? { kind: "host" } : { kind: "player", pid: att.pid! };
    if (actor.kind === "player" && !s.players[actor.pid]) { ws.close(4003, "removed"); return; }
    const json = decodeEnvelope(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    if (Option.isNone(json) || !isEnvelope(json.value)) return; // not an action: drop it
    const g = this.game();
    try {
      if (g) g.tick(this.roomCtx(), s.game);
      if (json.value.scope === "game") {
        if (!g) throw new ActionError("No game running");
        const act = g.decodeAct(json.value);
        if (Option.isNone(act)) return; // not one of this game's actions: drop it
        g.action(this.roomCtx(), s.game, actor, act.value);
      } else {
        const act = decodeRoomAct(json.value);
        if (Option.isNone(act)) return;
        this.roomAction(actor, act.value);
      }
    } catch (e) {
      if (e instanceof ActionError) ws.send(JSON.stringify({ t: "error", msg: e.message }));
      else { console.error(e); ws.send(JSON.stringify({ t: "error", msg: "Something went wrong" })); }
    }
    await this.touch();
    this.broadcast();
  }

  async webSocketClose(ws: WebSocket) {
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.broadcast(ws);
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
    if (g) g.tick(this.roomCtx(), s.game);
    await this.save();
    await this.schedule();
    this.broadcast();
  }

  // ---- room-level actions ----
  roomAction(actor: Actor, msg: RoomAct) {
    const s = this.state!;
    const ctl = this.isController(actor);
    switch (msg.a) {
      case "setTeams": {
        if (!ctl) throw new ActionError("Not allowed");
        const n = Math.min(TEAM_PRESETS.length, Math.max(2, Number(msg.n) | 0));
        s.teamCount = n;
        this.shuffleTeams();
        return;
      }
      case "shuffleTeams":
        if (!ctl) throw new ActionError("Not allowed");
        this.shuffleTeams();
        return;
      case "movePlayer": {
        const p = s.players[msg.pid];
        if (!p) return;
        const self = actor.kind === "player" && actor.pid === p.id;
        if (!ctl && !(self && !s.gameId)) throw new ActionError("Not allowed");
        p.team = ((Number(msg.team) % s.teamCount) + s.teamCount) % s.teamCount;
        return;
      }
      case "kick": {
        if (!ctl) throw new ActionError("Not allowed");
        const p = s.players[msg.pid];
        if (!p) return;
        this.game()?.onLeave?.(this.roomCtx(), s.game, p.id);
        delete s.players[p.id];
        s.order = s.order.filter((x) => x !== p.id);
        if (s.vip === p.id) s.vip = s.order[0] ?? null;
        for (const ws of this.ctx.getWebSockets(p.id)) ws.close(4003, "removed");
        return;
      }
      case "setVip":
        if (actor.kind !== "host") throw new ActionError("Only the host screen can do that");
        if (s.players[msg.pid]) s.vip = msg.pid;
        return;
      case "rename": {
        if (actor.kind !== "player") return;
        const p = s.players[actor.pid];
        const name = String(msg.name ?? "").trim().slice(0, 16);
        if (name) p.name = name;
        if (AVATARS.includes(msg.avatar)) p.avatar = msg.avatar;
        return;
      }
      case "startGame": {
        if (!ctl) throw new ActionError("Not allowed");
        const g = GAMES[msg.game];
        if (!g) throw new ActionError("Unknown game");
        if (s.order.length < g.minPlayers) throw new ActionError("Need at least " + g.minPlayers + " players");
        const opts = { ...g.defaultOpts, ...(msg.opts ?? {}) };
        s.lastGameOpts[g.id] = opts;
        for (const p of Object.values(s.players)) if (p.team === null || p.team >= s.teamCount) p.team = this.smallestTeam();
        s.gameId = g.id;
        s.game = g.start(this.roomCtx(), opts);
        return;
      }
      case "endGame":
        if (!ctl) throw new ActionError("Not allowed");
        s.gameId = null;
        s.game = null;
        return;
    }
  }

  // ---- helpers ----
  game() {
    const s = this.state;
    return s?.gameId ? GAMES[s.gameId] : null;
  }

  isController(a: Actor) {
    return a.kind === "host" || (a.kind === "player" && a.pid === this.state?.vip);
  }

  connectedSet(exclude?: WebSocket): Set<string> {
    const set = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || ws.readyState > 1) continue;
      const a = ws.deserializeAttachment() as Attachment;
      set.add(a.role === "host" ? "@host" : a.pid!);
    }
    return set;
  }

  roomCtx(): RoomCtx {
    const s = this.state!;
    const conn = this.connectedSet();
    return {
      now: Date.now(),
      state: s,
      isController: (a) => this.isController(a),
      playersOnTeam: (t) => s.order.map((id) => s.players[id]).filter((p) => p && p.team === t),
      activeTeams: () => [...Array(s.teamCount).keys()].filter((t) => s.order.some((id) => s.players[id]?.team === t)),
      connected: (pid) => conn.has(pid),
    };
  }

  smallestTeam(): number {
    const s = this.state!;
    const counts = Array(s.teamCount).fill(0);
    for (const p of Object.values(s.players)) if (p.team !== null && p.team < s.teamCount) counts[p.team]++;
    return counts.indexOf(Math.min(...counts));
  }

  shuffleTeams() {
    const s = this.state!;
    const ids = [...s.order];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    ids.forEach((id, i) => (s.players[id].team = i % s.teamCount));
  }

  async save() {
    if (this.state) await this.ctx.storage.put("state", this.state);
  }

  async touch() {
    const s = this.state;
    if (!s) return;
    s.lastActivity = Date.now();
    await this.save();
    await this.schedule();
  }

  async schedule() {
    const s = this.state!;
    const g = this.game();
    const gameAt = g ? g.nextAlarm(s.game) : null;
    const expireAt = s.lastActivity + ROOM_TTL_MS + 1000;
    await this.ctx.storage.setAlarm(gameAt ? Math.min(gameAt, expireAt) : expireAt);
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
        return { id, name: p.name, avatar: p.avatar, team: p.team, connected: conn.has(id), vip: s.vip === id };
      }),
      hostConnected: conn.has("@host"),
      vip: s.vip,
      gameId: s.gameId,
      games: Object.values(GAMES).map((x) => ({ id: x.id, title: x.title, emoji: x.emoji, blurb: x.blurb, minPlayers: x.minPlayers, defaultOpts: s.lastGameOpts[x.id] ?? x.defaultOpts })),
      avatars: AVATARS,
    };
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || ws.readyState !== 1) continue;
      const a = ws.deserializeAttachment() as Attachment;
      const viewer: Actor = a.role === "host" ? { kind: "host" } : { kind: "player", pid: a.pid! };
      if (viewer.kind === "player" && !s.players[viewer.pid]) continue;
      const me = viewer.kind === "player" ? room.players.find((p) => p.id === viewer.pid) : null;
      const game = g ? g.view(ctx, s.game, viewer) : null;
      const out: State = { t: "state", now, role: a.role, me: me ?? null, controller: this.isController(viewer), room, game };
      try {
        ws.send(JSON.stringify(out));
      } catch { /* socket went away */ }
    }
  }
}
