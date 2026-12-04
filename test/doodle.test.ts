import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { DoodleRelay, viewOf } from "../src/games/doodle/module";
import { DoodleAct, DoodleView, MAX_STROKES, type Sketch } from "../src/games/doodle/protocol";
import * as Relay from "../src/games/doodle/relay";
import * as Pad from "../client/src/games/doodle/pad";
import type { Actor, RoomCtx, RoomState } from "../src/types";

const pids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const opts = (o: Partial<ReturnType<typeof Relay.parseOpts>> = {}) => ({ ...Relay.parseOpts({}), ...o });
const scribble: Sketch = { strokes: [{ c: 0, w: 1, d: "M10 10L200 200L300 40" }] };
const clock = (now = 1_000) => ({ now });

function ctxFor(players: string[], now = 1_000, vip = players[0]): RoomCtx {
  const state = {
    code: "ABCD", createdAt: 0, lastActivity: 0, hostToken: "h", vip, teamCount: 2, gameId: "doodle", game: null, lastGameOpts: {},
    order: players,
    players: Object.fromEntries(players.map((id) => [id, { id, token: id, name: id, avatar: "🦊", team: 0, joinedAt: 0 }])),
  } as RoomState;
  return {
    now, state,
    isController: (a: Actor) => a.kind === "host" || (a.kind === "player" && a.pid === vip),
    playersOnTeam: () => [], activeTeams: () => [0], connected: () => true,
  };
}

/** Everyone picks, then hands in every page; returns the finished state. */
function playThrough(s: Relay.RelayState) {
  for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
  while (s.phase === "play") {
    for (const pid of s.crews.flat()) {
      const t = Relay.taskOf(s, pid);
      if (!t) continue;
      if (t.kind === "sketch") Relay.submitSketch(s, pid, t.book.id, t.page, scribble, clock());
      else Relay.submitGuess(s, pid, t.book.id, t.page, { text: `guess by ${pid}` }, clock());
    }
  }
  return s;
}

describe("crews", () => {
  it("splits big rooms into the fewest, most even crews", () => {
    expect(Relay.formCrews(pids(30), 6).map((c) => c.length)).toEqual([6, 6, 6, 6, 6]);
    expect(Relay.formCrews(pids(7), 6).map((c) => c.length)).toEqual([4, 3]);
    expect(Relay.formCrews(pids(3), 6).map((c) => c.length)).toEqual([3]);
  });

  it("clamps options", () => {
    expect(Relay.parseOpts({ pace: "warp", crewSize: 99, starters: "x" })).toEqual({ pace: "normal", crewSize: 10, starters: "simple" });
  });
});

describe("a full relay", () => {
  it("passes every book around its crew exactly once, alternating sketch and guess", () => {
    const s = playThrough(Relay.newRelay(pids(7), opts({ crewSize: 4 })));
    expect(s.phase).toBe("reveal");
    for (const crew of s.crews) {
      for (const owner of crew) {
        const b = s.books[s.bookOf[owner]];
        expect(b.pages).toHaveLength(crew.length);
        expect(b.pages.map((p) => p.by)).toEqual(crew.map((_, k) => Relay.holderOf(crew, owner, k)));
        expect(new Set(b.pages.map((p) => p.by)).size).toBe(crew.length); // nobody twice
        expect(b.pages[0].by).toBe(owner); // you draw your own starter first
        b.pages.forEach((p, k) => expect(p.kind).toBe(Relay.kindOf(k)));
      }
    }
  });

  it("shows the next drawer the previous guess, and the guesser the previous sketch", () => {
    const s = Relay.newRelay(pids(4), opts());
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    const first = s.crews[0][0];
    const t0 = Relay.taskOf(s, first)!;
    expect(t0).toMatchObject({ kind: "sketch", page: 0, words: s.choices[first][0] });
    for (const pid of s.crews.flat()) {
      const t = Relay.taskOf(s, pid)!;
      Relay.submitSketch(s, pid, t.book.id, 0, scribble, clock());
    }
    const t1 = Relay.taskOf(s, s.crews[0][1])!;
    expect(t1).toMatchObject({ kind: "guess", page: 1, sketch: scribble });
    expect(t1.book.owner).toBe(first);
  });

  it("ignores late or repeated hand-ins", () => {
    const s = Relay.newRelay(pids(3), opts());
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    const p = s.crews[0][0];
    const t = Relay.taskOf(s, p)!;
    Relay.submitSketch(s, p, t.book.id, 0, scribble, clock());
    Relay.submitSketch(s, p, t.book.id, 0, scribble, clock());
    expect(t.book.pages).toHaveLength(1);
  });

  it("refuses a guess on a sketch page", () => {
    const s = Relay.newRelay(pids(3), opts());
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    const p = s.crews[0][0];
    const t = Relay.taskOf(s, p)!;
    expect(() => Relay.submitGuess(s, p, t.book.id, 0, { text: "cat" }, clock())).toThrow(Relay.Refusal);
  });
});

describe("timers", () => {
  it("fills missing pages once the deadline and grace pass", () => {
    const s = Relay.newRelay(pids(3), opts({ pace: "quick" }));
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    const deadline = s.deadline!;
    expect(Relay.nextAlarm(s)).toBe(deadline + Relay.GRACE_MS);
    Relay.tick(s, clock(deadline + 1)); // still in the grace window
    expect(s.step).toBe(0);
    Relay.tick(s, clock(deadline + Relay.GRACE_MS));
    expect(s.step).toBe(1);
    for (const b of Object.values(s.books)) expect(b.pages[0]).toMatchObject({ kind: "sketch", sketch: null });
    // a missed guess carries the words forward
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    const b = Object.values(s.books)[0];
    expect(b.pages[1]).toMatchObject({ kind: "guess", auto: true, words: b.starter });
  });

  it("7 players, two miss every page: each step still times out and every holder gets the next page", () => {
    const s = Relay.newRelay(pids(7), opts({ pace: "quick" }));
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    expect(s.crews.map((c) => c.length).sort()).toEqual([3, 4]);
    const slow = new Set([s.crews[0][0], s.crews[1][1]]);
    for (let step = 0; step < Relay.stepsOf(s); step++) {
      expect(s).toMatchObject({ phase: "play", step });
      const holders = s.crews.filter((c) => step < c.length).flat();
      for (const pid of holders) {
        const t = Relay.taskOf(s, pid);
        expect(t?.kind, `${pid} has page ${step}`).toBe(Relay.kindOf(step));
        if (slow.has(pid)) continue;
        if (t!.kind === "sketch") Relay.submitSketch(s, pid, t!.book.id, t!.page, scribble, clock(s.deadline! - 1));
        else Relay.submitGuess(s, pid, t!.book.id, t!.page, { text: `guess by ${pid}` }, clock(s.deadline! - 1));
      }
      expect(s.step).toBe(step); // waiting on the slow two
      Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    }
    expect(s.phase).toBe("reveal");
    for (const crew of s.crews) for (const owner of crew) expect(s.books[s.bookOf[owner]].pages).toHaveLength(crew.length);
  });

  it("with no timer, stops waiting once everyone still owing a page has dropped off", () => {
    const s = Relay.newRelay(pids(7), opts({ pace: "off" }));
    Relay.pickForEveryone(s, clock(0));
    const [away, ...rest] = s.crews.flat();
    for (const pid of rest) {
      const t = Relay.taskOf(s, pid)!;
      Relay.submitSketch(s, pid, t.book.id, t.page, scribble, clock(1_000));
    }
    Relay.lastCall(s, () => true, clock(2_000)); // their phone is still here: keep waiting
    expect(s.deadline).toBeNull();
    Relay.lastCall(s, (pid) => pid !== away, clock(2_000));
    expect(s.deadline).toBe(2_000 + Relay.HURRY_MS);
    Relay.lastCall(s, (pid) => pid !== away, clock(9_000)); // never pushes the clock back
    expect(s.deadline).toBe(2_000 + Relay.HURRY_MS);
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    expect(s.step).toBe(1);
    expect(s.deadline).toBeNull(); // the next page waits again
    expect(Relay.taskOf(s, away)?.kind).toBe("guess");
  });

  it("the module starts the last call on tick when the only player left to draw is offline", () => {
    const players = pids(4);
    const ctx = ctxFor(players, 1_000);
    const s = DoodleRelay.start(ctx, { ...DoodleRelay.defaultOpts, pace: "off" });
    Relay.pickForEveryone(s, clock());
    const [away, ...rest] = s.crews.flat();
    for (const pid of rest) {
      const t = Relay.taskOf(s, pid)!;
      Relay.submitSketch(s, pid, t.book.id, t.page, scribble, clock());
    }
    DoodleRelay.tick({ ...ctx, connected: (pid) => pid !== away }, s);
    expect(s.deadline).toBe(1_000 + Relay.HURRY_MS);
    expect(DoodleRelay.nextAlarm(s)).toBe(1_000 + Relay.HURRY_MS + Relay.GRACE_MS);
  });

  it("hurry pulls the deadline in, even with no timer", () => {
    const s = Relay.newRelay(pids(3), opts({ pace: "off" }));
    Relay.pickForEveryone(s, clock(0));
    expect(s.deadline).toBeNull();
    Relay.hurry(s, clock(5_000));
    expect(s.deadline).toBe(5_000 + Relay.HURRY_MS);
  });
});

describe("players coming and going", () => {
  it("seats someone who joins during the pick, and sits out a later joiner", () => {
    const s = Relay.newRelay(pids(3), opts());
    Relay.join(s, "late");
    expect(Relay.isPlaying(s, "late")).toBe(true);
    expect(s.choices.late).toHaveLength(Relay.CHOICES);
    playThrough(s);
    Relay.join(s, "later");
    expect(Relay.isPlaying(s, "later")).toBe(false);
  });

  it("keeps the relay moving when a player leaves", () => {
    const s = Relay.newRelay(pids(3), opts());
    const [a, b, c] = s.crews[0];
    Relay.pickChoice(s, a, 0, clock());
    Relay.pickChoice(s, b, 0, clock());
    Relay.leave(s, c, clock());
    expect(s.phase).toBe("play"); // c's starter was picked for them
    for (const pid of [a, b]) {
      const t = Relay.taskOf(s, pid)!;
      Relay.submitSketch(s, pid, t.book.id, t.page, scribble, clock());
    }
    expect(s.step).toBe(1); // c's page filled itself
  });
});

describe("the show", () => {
  it("walks every page of every book, then ends with favorites", () => {
    const s = playThrough(Relay.newRelay(pids(3), opts()));
    const books = Relay.bookOrder(s);
    let shown = 0;
    while (s.phase === "reveal") {
      if (s.show.page >= 0) {
        Relay.react(s, "p0", "laugh");
        shown++;
      }
      Relay.nextPage(s);
    }
    expect(shown).toBe(books.reduce((n, b) => n + b.pages.length, 0));
    expect(s.phase).toBe("over");
    expect(Relay.favorites(s).length).toBeGreaterThan(0);
  });

  it("caps reactions per player per page", () => {
    const s = playThrough(Relay.newRelay(pids(3), opts()));
    Relay.nextPage(s);
    for (let i = 0; i < 20; i++) Relay.react(s, "p1", "love");
    expect(Relay.bookOrder(s)[0].pages[0].reactions.love).toBe(Relay.MAX_REACTIONS);
    expect(Relay.reactionsLeft(s, "p1")).toBe(0);
  });
});

describe("the module and the wire", () => {
  const decodeView = Schema.decodeUnknownOption(DoodleView);
  const decodeAct = Schema.decodeUnknownOption(DoodleAct);

  it("projects views that decode with the shared schema, for TV and phones, in every phase", () => {
    const players = pids(5);
    const ctx = ctxFor(players);
    const s = DoodleRelay.start(ctx, DoodleRelay.defaultOpts);
    const check = () => {
      for (const v of [{ kind: "host" } as const, ...players.map((pid) => ({ kind: "player", pid }) as const)])
        expect(Option.isSome(decodeView(viewOf(ctx, s, v)))).toBe(true);
    };
    check();
    playThrough(s);
    check();
    Relay.nextPage(s);
    check();
    while (s.phase === "reveal") Relay.nextPage(s);
    check();
  });

  it("only hands a phone its own task, and the TV no secrets", () => {
    const players = pids(4);
    const ctx = ctxFor(players);
    const s = DoodleRelay.start(ctx, DoodleRelay.defaultOpts);
    for (const pid of players) Relay.pickChoice(s, pid, 0, clock());
    const tv = viewOf(ctx, s, { kind: "host" });
    expect(tv.phase === "play" && tv.task).toBeNull();
    const phone = viewOf(ctx, s, { kind: "player", pid: "p2" });
    expect(phone.phase === "play" && phone.task?.kind).toBe("sketch");
  });

  it("a phone's hand-in stays within the stroke limit, even mid-stroke on a very busy pad", () => {
    const line = (k: number) => ({ c: 0, w: 1, pts: [k % 400, 10, k % 400, 60] });
    const pad = { ...Pad.empty, lines: Array.from({ length: MAX_STROKES }, (_, k) => line(k)), live: line(999) };
    const sketch = Pad.toSketch(pad);
    expect(sketch.strokes).toHaveLength(MAX_STROKES);
    expect(Option.isSome(decodeAct({ t: "act", scope: "game", a: "submitSketch", book: "b", page: 0, sketch }))).toBe(true);
  });

  it("drops malformed sketches at the trust boundary", () => {
    const base = { t: "act", scope: "game", a: "submitSketch", book: "b", page: 0 };
    expect(Option.isSome(decodeAct({ ...base, sketch: scribble }))).toBe(true);
    expect(Option.isNone(decodeAct({ ...base, sketch: { strokes: [{ c: 0, w: 0, d: "M1 1\" onload=\"x" }] } }))).toBe(true);
    expect(Option.isNone(decodeAct({ ...base, sketch: { strokes: [{ c: 42, w: 0, d: "M1 1" }] } }))).toBe(true);
  });

  it("only the controller runs the show", () => {
    const players = pids(3);
    const ctx = ctxFor(players);
    const s = playThrough(DoodleRelay.start(ctx, DoodleRelay.defaultOpts));
    const next = { t: "act", scope: "game", a: "nextPage" } as const;
    expect(() => DoodleRelay.action(ctx, s, { kind: "player", pid: "p2" }, next)).toThrow();
    DoodleRelay.action(ctx, s, { kind: "host" }, next);
    expect(s.show.page).toBe(0);
  });
});
