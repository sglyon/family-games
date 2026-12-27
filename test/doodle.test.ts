import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { DoodleRelay, viewOf } from "../src/games/doodle/module";
import { DoodleAct, DoodleView, MAX_STROKES, PALETTE, type Sketch } from "../src/games/doodle/protocol";
import * as Relay from "../src/games/doodle/relay";
import { MAX_WORDS } from "../src/games/doodle/relay";
import { SILLY_STARTERS, SIMPLE_STARTERS } from "../src/games/doodle/starters";
import { noteDealt } from "../src/kit";
import * as Pad from "../client/src/games/doodle/pad";
import * as Doodle from "../client/src/games/doodle/state";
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

describe("pages per book", () => {
  it("is exactly what the lobby picked, for any number of players and either passing", () => {
    for (const passing of ["circle", "mixed"] as const)
      for (const crewSize of [4, 6, 8])
        for (let n = 3; n <= 31; n++) {
          const s = playThrough(Relay.newRelay(pids(n), opts({ crewSize, passing })));
          const [crew] = s.crews;
          expect(s.crews).toHaveLength(1);
          for (const owner of crew) {
            const by = s.books[s.bookOf[owner]].pages.map((p) => p.by);
            expect(by, `${n} players, ${crewSize} pages`).toHaveLength(crewSize);
            expect(by).toEqual(by.map((_, k) => Relay.holderOf(crew, owner, k, passing)));
            expect(by[0]).toBe(owner); // you draw your own starter first
            expect(new Set(by.slice(0, n)).size).toBe(Math.min(n, crewSize)); // everyone before anyone again
            by.forEach((p, k) => k && expect(p).not.toBe(by[k - 1])); // never your own page back
          }
        }
  });

  it("a game in progress from when big rooms split into crews still finishes", () => {
    const s = Relay.newRelay(pids(9), opts({ crewSize: 8 }));
    s.crews = [s.crews[0].slice(0, 5), s.crews[0].slice(5)];
    playThrough(s);
    expect(s.phase).toBe("reveal");
    for (const b of Object.values(s.books)) expect(b.pages).toHaveLength(8);
  });

  it("clamps options", () => {
    expect(Relay.parseOpts({ pace: "warp", crewSize: 99, starters: "x", passing: "x" })).toEqual({ pace: "normal", crewSize: 10, starters: "simple", passing: "circle" });
  });
});

describe("a full relay", () => {
  it("passes every book around, alternating sketch and guess", () => {
    const s = playThrough(Relay.newRelay(pids(7), opts({ crewSize: 7 })));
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

describe("mixed passing", () => {
  /** Who handed `pid` their book before each step after the first. */
  const givers = (crew: string[], pid: string) =>
    crew.slice(1).map((_, k) => {
      const owner = crew.find((o) => Relay.holderOf(crew, o, k + 1, "mixed") === pid)!;
      return Relay.holderOf(crew, owner, k, "mixed");
    });

  it("every book still meets everyone once, whatever the crew size", () => {
    for (let n = 1; n <= 31; n++) {
      const offsets = Relay.seatOffsets(n, "mixed");
      expect(offsets[0]).toBe(0); // you draw your own starter first
      expect([...offsets].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, k) => k));
    }
  });

  it("never the same giver twice running, and in an even crew never the same giver twice", () => {
    for (let n = 4; n <= 31; n++) {
      const crew = pids(n);
      for (const pid of crew) {
        const from = givers(crew, pid);
        from.forEach((g, k) => k && expect(g, `crew of ${n}, step ${k + 1}`).not.toBe(from[k - 1]));
        if (n % 2 === 0) expect(new Set(from).size).toBe(from.length);
      }
    }
  });

  it("going around again, still never the same giver twice running", () => {
    for (let n = 4; n <= 9; n++) {
      const crew = pids(n);
      const from = Array.from({ length: 30 }, (_, k) => {
        const owner = crew.find((o) => Relay.holderOf(crew, o, k + 1, "mixed") === "p0")!;
        return Relay.holderOf(crew, owner, k, "mixed");
      });
      from.forEach((g, k) => k && expect(g, `crew of ${n}, step ${k + 1}`).not.toBe(from[k - 1]));
    }
  });

  it("plays a full relay with a late joiner and someone leaving", () => {
    const s = Relay.newRelay(pids(8), opts({ crewSize: 9, passing: "mixed" }));
    Relay.join(s, "late");
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    Relay.leave(s, s.crews[0][1], clock());
    expect(s.crews.map((c) => c.length)).toEqual([9]);
    while (s.phase === "play") {
      for (const pid of s.crews.flat()) {
        const t = Relay.taskOf(s, pid);
        if (t?.kind === "sketch") Relay.submitSketch(s, pid, t.book.id, t.page, scribble, clock());
        else if (t) Relay.submitGuess(s, pid, t.book.id, t.page, { text: `guess by ${pid}` }, clock());
      }
    }
    for (const crew of s.crews)
      for (const owner of crew) {
        const by = s.books[s.bookOf[owner]].pages.map((p) => p.by);
        expect(by[0]).toBe(owner);
        expect([...by].sort()).toEqual([...crew].sort());
        expect(by).toEqual(crew.map((_, k) => Relay.holderOf(crew, owner, k, "mixed")));
      }
  });

  it("a game saved before the setting existed keeps passing in a circle", () => {
    const s = Relay.newRelay(pids(5), opts({ crewSize: 5 }));
    const { passing: _, ...old } = s.opts;
    s.opts = old;
    playThrough(s);
    const [crew] = s.crews;
    expect(s.books[s.bookOf[crew[0]]].pages.map((p) => p.by)).toEqual(crew);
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
    const slow = new Set(s.crews[0].slice(0, 2));
    for (let step = 0; step < Relay.stepsOf(s); step++) {
      expect(s).toMatchObject({ phase: "play", step });
      for (const pid of s.crews[0]) {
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
    for (const crew of s.crews) for (const owner of crew) expect(s.books[s.bookOf[owner]].pages).toHaveLength(6);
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
  it("in a book twice, your phone says so on both pages", () => {
    const players = pids(6);
    const ctx = ctxFor(players);
    const s = playThrough(DoodleRelay.start(ctx, { ...DoodleRelay.defaultOpts, crewSize: 8 }));
    const b = Relay.bookOrder(s)[0];
    const pid = b.pages[1].by;
    expect(b.pages[7].by).toBe(pid);
    for (const page of [1, 7]) {
      s.show.page = page;
      const v = viewOf(ctx, s, { kind: "player", pid });
      expect(v.phase === "reveal" && v.myPage).toBe(page);
    }
  });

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

  it("the pad offers every palette color once, and the room accepts each", () => {
    expect(Pad.PENS.map((p) => p.color).sort((a, b) => a - b)).toEqual(PALETTE.map((_, i) => i));
    for (const { color } of Pad.PENS) {
      const sketch: Sketch = { strokes: [{ ...scribble.strokes[0], c: color }] };
      expect(Option.isSome(decodeAct({ t: "act", scope: "game", a: "submitSketch", book: "b", page: 0, sketch }))).toBe(true);
    }
  });

  it("the room accepts every paper color the pad offers, and each has a pen to match", () => {
    for (const { bg } of Pad.PAPERS) {
      const sketch = { ...Pad.toSketch({ ...Pad.empty, bg }), strokes: scribble.strokes };
      const got = Option.getOrThrow(decodeAct({ t: "act", scope: "game", a: "submitSketch", book: "b", page: 0, sketch }));
      expect(got.a === "submitSketch" && got.sketch).toEqual(sketch);
      if (bg !== undefined) expect(Pad.PENS.some((p) => p.color === bg)).toBe(true);
    }
    expect(Option.isNone(decodeAct({ t: "act", scope: "game", a: "submitSketch", book: "b", page: 0, sketch: { ...scribble, bg: 42 } }))).toBe(true);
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

describe("a drawing still on the pad when time runs out", () => {
  const other: Sketch = { strokes: [{ c: 3, w: 2, d: "M1 1L99 99" }] };
  const started = (n = 3, pace: "quick" | "off" = "quick") => {
    const s = Relay.newRelay(pids(n), opts({ pace }));
    for (const pid of s.crews.flat()) Relay.pickChoice(s, pid, 0, clock());
    return s;
  };

  it("goes in the book at the deadline instead of a blank page", () => {
    const s = started();
    const [a, b] = s.crews[0];
    const ta = Relay.taskOf(s, a)!;
    Relay.draftSketch(s, a, ta.book.id, ta.page, other);
    Relay.draftSketch(s, a, ta.book.id, ta.page, scribble); // the latest draft wins
    const tb = Relay.taskOf(s, b)!;
    Relay.draftSketch(s, b, tb.book.id, tb.page, { strokes: [] }); // drew, then cleared
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    expect(s.step).toBe(1);
    expect(ta.book.pages[0]).toMatchObject({ kind: "sketch", by: a, sketch: scribble });
    expect(tb.book.pages[0]).toMatchObject({ kind: "sketch", by: b, sketch: null });
    expect(s.drafts).toEqual({});
  });

  it("changes nothing anyone sees until then", () => {
    const s = started();
    const [a] = s.crews[0];
    const t = Relay.taskOf(s, a)!;
    const seq = s.seq;
    Relay.draftSketch(s, a, t.book.id, t.page, scribble);
    expect(s.seq).toBe(seq);
    expect(Relay.taskOf(s, a)).not.toBeNull(); // still theirs to finish
    expect(t.book.pages).toHaveLength(0);
  });

  it("Done hands in what they tapped Done on, not an older draft", () => {
    const s = started();
    const [a] = s.crews[0];
    const t = Relay.taskOf(s, a)!;
    Relay.draftSketch(s, a, t.book.id, t.page, other);
    Relay.submitSketch(s, a, t.book.id, t.page, scribble, clock());
    expect(t.book.pages[0].kind === "sketch" && t.book.pages[0].sketch).toEqual(scribble);
    expect(s.drafts?.[a]).toBeUndefined();
  });

  it("ignores drafts for the wrong page, a guess page, or after hand-in", () => {
    const s = started();
    const [a, b] = s.crews[0];
    const ta = Relay.taskOf(s, a)!;
    const tb = Relay.taskOf(s, b)!;
    Relay.draftSketch(s, a, tb.book.id, 0, scribble); // someone else's book
    Relay.draftSketch(s, a, ta.book.id, 1, scribble); // a page ahead
    expect(s.drafts?.[a]).toBeUndefined();
    Relay.submitSketch(s, a, ta.book.id, 0, other, clock());
    Relay.draftSketch(s, a, ta.book.id, 0, scribble); // late, after Done
    expect(s.drafts?.[a]).toBeUndefined();
    expect(ta.book.pages[0].kind === "sketch" && ta.book.pages[0].sketch).toEqual(other);
  });

  it("a draft left from one sketch page never lands on a later one", () => {
    const s = started(3);
    const [a] = s.crews[0];
    const t0 = Relay.taskOf(s, a)!;
    Relay.draftSketch(s, a, t0.book.id, 0, scribble);
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS)); // page 0 takes the draft
    expect(s.drafts).toEqual({});
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS)); // guesses carried forward
    const t2 = Relay.taskOf(s, a)!;
    expect(t2.kind).toBe("sketch");
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    expect(t2.book.pages[2]).toMatchObject({ kind: "sketch", by: a, sketch: null });
  });

  it("hands in the drawing of a player who leaves mid-page", () => {
    const s = started(4);
    const [a] = s.crews[0];
    const t = Relay.taskOf(s, a)!;
    Relay.draftSketch(s, a, t.book.id, t.page, scribble);
    Relay.leave(s, a, clock());
    expect(t.book.pages[0]).toMatchObject({ kind: "sketch", by: a, sketch: scribble });
  });

  it("with no timer, the last call for a phone that dropped off hands in its drawing", () => {
    const s = started(4, "off");
    const [away, ...rest] = s.crews.flat();
    const t = Relay.taskOf(s, away)!;
    Relay.draftSketch(s, away, t.book.id, t.page, scribble);
    for (const pid of rest) {
      const x = Relay.taskOf(s, pid)!;
      Relay.submitSketch(s, pid, x.book.id, x.page, other, clock());
    }
    Relay.lastCall(s, (pid) => pid !== away, clock(2_000));
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    expect(s.step).toBe(1);
    expect(t.book.pages[0]).toMatchObject({ kind: "sketch", by: away, sketch: scribble });
  });

  it("a guest on a shared phone gets their drawing in too (drafts are per seat)", () => {
    const players = pids(4);
    const ctx = ctxFor(players);
    const s = DoodleRelay.start(ctx, { ...DoodleRelay.defaultOpts, pace: "quick" });
    for (const pid of players) Relay.pickChoice(s, pid, 0, clock());
    // p1 is a guest on p0's phone: the phone drafts as p1, then switches seats back to p0
    const t1 = Relay.taskOf(s, "p1")!;
    const draft = { t: "act", scope: "game", a: "draftSketch", book: t1.book.id, page: t1.page, sketch: scribble } as const;
    expect(DoodleRelay.quiet?.(draft)).toBe(true);
    DoodleRelay.action(ctx, s, { kind: "player", pid: "p1" }, draft);
    const t0 = Relay.taskOf(s, "p0")!;
    DoodleRelay.action(ctx, s, { kind: "player", pid: "p0" }, { ...draft, book: t0.book.id, sketch: other });
    DoodleRelay.tick({ ...ctx, now: s.deadline! + Relay.GRACE_MS }, s);
    expect(t1.book.pages[0]).toMatchObject({ by: "p1", sketch: scribble });
    expect(t0.book.pages[0]).toMatchObject({ by: "p0", sketch: other });
  });

  it("only drafts are quiet; a hand-in still updates every screen", () => {
    expect(DoodleRelay.quiet?.({ t: "act", scope: "game", a: "submitSketch", book: "b", page: 0, sketch: scribble })).toBe(false);
  });

  it("a saved room from before drafts still times out cleanly", () => {
    const s = started();
    delete s.drafts;
    Relay.tick(s, clock(s.deadline! + Relay.GRACE_MS));
    expect(s.step).toBe(1);
    for (const b of Object.values(s.books)) expect(b.pages[0]).toMatchObject({ kind: "sketch", sketch: null });
  });
});

describe("the phone keeps the room up to date with its drawing", () => {
  type Out = { _tag: string; act: { a: string; sketch?: Sketch } } | undefined;
  const run = (m: Doodle.Model, msgs: Doodle.Message[]) => {
    const outs: Out[] = [];
    for (const msg of msgs) {
      const r = Doodle.update(m, msg) as { model: Doodle.Model; outMessage?: unknown };
      m = r.model;
      if (r.outMessage) outs.push(r.outMessage as Out);
    }
    return { m, outs };
  };
  const pen = (message: Pad.Message) => Doodle.Message.GotPadMessage({ message });
  const stroke = (x: number) => [pen(Pad.Message.PressedPen({ x, y: 10 })), pen(Pad.Message.MovedPen({ x: x + 50, y: 80 })), pen(Pad.Message.LiftedPen())];
  const due = (at: number, now = false) => Doodle.Message.DueDraft({ book: "b1", page: 0, at, now });
  const task = Doodle.Message.GotSketchTask({ book: "b1", page: 0 });

  it("sends a quiet draft when the drawing changed, at most every few seconds", () => {
    const { outs } = run(Doodle.init, [
      task,
      due(1_000), // nothing drawn yet
      ...stroke(10), due(1_000),
      ...stroke(100), due(2_000), // too soon
      due(1_000 + Doodle.DRAFT_EVERY_MS), // the trailing send
      due(9_000), // no change since
    ]);
    expect(outs.map((o) => [o?._tag, o?.act.a, o?.act.sketch?.strokes.length])).toEqual([
      ["SendQuiet", "draftSketch", 1],
      ["SendQuiet", "draftSketch", 2],
    ]);
  });

  it("sends at once when the phone is put away or passed to a guest", () => {
    const { outs } = run(Doodle.init, [task, ...stroke(10), due(1_000), ...stroke(100), due(1_100, true)]);
    expect(outs).toHaveLength(2);
  });

  it("an undo or clear is a change too (a cleared pad drafts as blank)", () => {
    const { outs } = run(Doodle.init, [task, ...stroke(10), due(1_000), pen(Pad.Message.ClickedClear()), due(9_000)]);
    expect(outs[1]?.act.sketch?.strokes).toEqual([]);
  });

  it("a new paper color keeps the drawing, counts as a change, and stays behind on the next page", () => {
    const paper = (bg?: number) => pen(Pad.Message.PickedPaper({ bg }));
    const { m, outs } = run(Doodle.init, [task, ...stroke(10), due(1_000), paper(6), due(9_000), paper(6), due(19_000), pen(Pad.Message.ClickedUndo()), pen(Pad.Message.ClickedClear())]);
    expect(outs.map((o) => [o?.act.sketch?.bg, o?.act.sketch?.strokes.length])).toEqual([[undefined, 1], [6, 1]]);
    expect(m.pad.bg).toBe(6); // Undo and Clear are about the strokes
    expect(Pad.toSketch(run(m, [paper()]).m.pad)).toEqual({ strokes: [] });
    expect(run(m, [Doodle.Message.GotSketchTask({ book: "b9", page: 2 })]).m.pad.bg).toBeUndefined();
  });

  it("stops drafting once the page is handed in", () => {
    const { outs } = run(Doodle.init, [task, ...stroke(10), Doodle.Message.ClickedSubmitSketch({ book: "b1", page: 0 }), due(9_000, true)]);
    expect(outs.map((o) => o?.act.a)).toEqual(["submitSketch"]);
  });

  it("a new page to draw starts a clean pad, keeping the pen", () => {
    let { m } = run(Doodle.init, [task, pen(Pad.Message.PickedColor({ color: 4 })), ...stroke(10)]);
    expect(Pad.isBlank(m.pad)).toBe(false);
    ({ m } = run(m, [task])); // same page again: keep drawing
    expect(Pad.isBlank(m.pad)).toBe(false);
    ({ m } = run(m, [Doodle.Message.GotSketchTask({ book: "b9", page: 2 })]));
    expect(Pad.isBlank(m.pad)).toBe(true);
    expect(m.pad.color).toBe(4);
  });

  it("drafts decode at the trust boundary", () => {
    const sketch = Pad.toSketch(run(Doodle.init, [task, ...stroke(10)]).m.pad);
    expect(Option.isSome(Schema.decodeUnknownOption(DoodleAct)({ t: "act", scope: "game", a: "draftSketch", book: "b", page: 0, sketch }))).toBe(true);
  });
});

describe("starter cards", () => {
  it("have no repeats, fit on a card, and each has a picture", () => {
    for (const deck of [SIMPLE_STARTERS, SILLY_STARTERS]) {
      const words = deck.map((w) => w.text.toLowerCase());
      expect(words.filter((w, i) => words.indexOf(w) !== i)).toEqual([]);
      for (const w of deck) {
        expect(w.text.length, w.text).toBeLessThanOrEqual(MAX_WORDS);
        expect(w.text).toMatch(/^[A-Z][\x20-\x7eñ]*[^ ]?$/);
        expect(w.emoji, w.text).toMatch(/^\p{Emoji}/u);
        expect(Relay.cleanWords(w)).toEqual(w); // picking a card keeps all of it
      }
    }
  });

  it("are all different within a game, even with a full house and late joiners", () => {
    for (const starters of ["simple", "silly"]) {
      for (let run = 0; run < 25; run++) {
        const ctx = ctxFor(pids(20));
        const s = DoodleRelay.start(ctx, { starters });
        for (let i = 0; i < 10; i++) DoodleRelay.onJoin!(ctx, s, `late${i}`);
        const shown = Object.values(s.choices).flat().map((w) => w.text);
        expect(shown).toHaveLength(30 * 3);
        expect(new Set(shown).size).toBe(shown.length);
      }
    }
  });

  it("are used up only when a book starts with them; the ones passed over can come back", () => {
    const ctx = ctxFor(pids(20));
    const s = DoodleRelay.start(ctx, { starters: "simple" });
    const pick = (pid: string, index: number) => DoodleRelay.action(ctx, s, { kind: "player", pid }, { a: "pickStarter", index } as DoodleAct);
    pick("p0", 0); // changes their mind below
    expect(DoodleRelay.dealt!(s)).toEqual([]);
    DoodleRelay.action(ctx, s, { kind: "player", pid: "p1" }, { a: "writeStarter", text: "My own idea" } as DoodleAct);
    const others = pids(20).filter((p) => p !== "p1");
    for (const pid of others) pick(pid, 2);
    expect(s.phase).toBe("play");
    expect([...DoodleRelay.dealt!(s)].sort()).toEqual(others.map((p) => s.choices[p][2].text).sort());
  });

  it("don't start a second book in the same room until the deck runs out: new games, play again, joiners", () => {
    const ctx = ctxFor(pids(6));
    const used: string[] = [];
    const offered: string[] = [];
    const playOn = (s: Relay.RelayState) => {
      const choices = Object.values(s.choices).flat().map((w) => w.text);
      expect(choices.filter((c) => used.includes(c))).toEqual([]);
      offered.push(...choices);
      DoodleRelay.action(ctx, s, { kind: "host" }, { a: "pickForEveryone" } as DoodleAct);
      used.push(...DoodleRelay.dealt!(s));
      noteDealt(ctx.state, "doodle", DoodleRelay.dealt!(s)); // the room does this on every save
    };
    for (let game = 0; game < 30; game++) {
      const s = DoodleRelay.start(ctx, { starters: "silly" });
      DoodleRelay.onJoin!(ctx, s, `late${game}`);
      playOn(s);
      s.phase = "over";
      DoodleRelay.action(ctx, s, { kind: "host" }, { a: "playAgain" } as DoodleAct);
      playOn(s);
    }
    expect(used).toHaveLength(30 * (7 + 6));
    expect(new Set(used).size).toBe(used.length);
    expect(new Set(offered).size, "cards nobody picked are offered again").toBeLessThan(offered.length);
  });

  it("start over with the cards dealt longest ago", () => {
    const dealt = SILLY_STARTERS.map((w) => w.text);
    const s = Relay.newRelay(pids(3), opts({ starters: "silly" }), undefined, dealt);
    expect(Object.values(s.choices).flat().map((w) => w.text)).toEqual(SILLY_STARTERS.slice(0, 9).map((w) => w.text));
  });
});
