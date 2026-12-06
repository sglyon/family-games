import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import * as D from "../src/games/familygame/domain";

// A seeded random source, so every run of a test plays the same round.
const seeded = (seed = 7) => {
  let x = seed;
  return () => ((x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
};
const shared = seeded();
const env = (now = 1_000, random = shared): D.Env => ({ now, random });

const ok = (s: D.RoundState, cmd: D.Command, e = env()) => {
  const r = D.handle(s, cmd, e);
  if (Result.isFailure(r)) throw new Error(`rejected: ${r.failure.message}`);
  return r.success;
};
const rejected = (s: D.RoundState, cmd: D.Command) => {
  const r = D.handle(s, cmd, env());
  return Result.isFailure(r) ? r.failure.message : null;
};

const ANSWERS: Record<string, string> = { ann: "Pizza", ben: "Tacos", cal: "Ice cream", dee: "Pancakes" };

const writeRound = (who = Object.keys(ANSWERS)) => {
  let s = D.start(env(), { readAloud: true, pictures: true, deck: "mix" });
  for (const pid of who) s = ok(s, D.Command.SubmitAnswer({ pid, text: ANSWERS[pid] }));
  return s;
};
const idOf = (s: D.RoundState, pid: string) => s.answers[pid].id;
const guessing = (guesser: string, who?: string[]) => {
  let s = ok(writeRound(who), D.Command.StartReading());
  s = ok(s, D.Command.StartGuessing());
  return { ...s, guesser }; // pin who goes first for the scenario
};
/** `pid` asks `target` out loud; `target` says yes when `about` is really theirs. */
const ask = (s: D.RoundState, pid: string, target: string, about: string) =>
  ok(ok(s, D.Command.Ask({ pid, target })), D.Command.Confirm({ said: about === target, turn: s.turn }));

describe("writing answers", () => {
  it("keeps one secret answer per player", () => {
    const s = writeRound(["ann"]);
    expect(rejected(s, D.Command.SubmitAnswer({ pid: "ann", text: "Soup" }))).toBe("You already answered");
    expect(rejected(s, D.Command.SubmitAnswer({ pid: "ben", text: "  !! " }))).toBe("Type an answer first");
    const changed = ok(ok(s, D.Command.WithdrawAnswer({ pid: "ann" })), D.Command.SubmitAnswer({ pid: "ann", text: "Soup" }));
    expect(changed.answers.ann.text).toBe("Soup");
  });

  it("only accepts picture answers from the picture sets", () => {
    const s = writeRound([]);
    expect(ok(s, D.Command.SubmitAnswer({ pid: "ann", text: "Pizza", emoji: "🍕" })).answers.ann.emoji).toBe("🍕");
    expect(rejected(s, D.Command.SubmitAnswer({ pid: "ann", text: "Pizza", emoji: "💣" }))).toBe("Pick a picture");
  });

  it("needs three answers before reading, and seats only players who answered", () => {
    expect(rejected(writeRound(["ann", "ben"]), D.Command.StartReading())).toBe("Need at least 3 answers");
    const s = ok(writeRound(["ann", "ben", "cal"]), D.Command.StartReading());
    expect(s.phase).toBe("read");
    expect(D.heads(s).sort()).toEqual(["ann", "ben", "cal"]);
    expect([...s.order].sort()).toEqual(["ann", "ben", "cal"].map((p) => idOf(s, p)).sort());
    expect(rejected(s, D.Command.SubmitAnswer({ pid: "dee", text: "Late" }))).toBe("Answers are locked in");
  });

  it("a new question clears answers and doesn't repeat", () => {
    const s = writeRound(["ann"]);
    const n = ok(s, D.Command.NewQuestion());
    expect(n.prompt.id).not.toBe(s.prompt.id);
    expect(n.answers).toEqual({});
  });
});

describe("reading out", () => {
  it("reads the whole list three times, then moves on to guessing by itself", () => {
    const s = ok(writeRound(), D.Command.StartReading(), env(0));
    const end = D.readingEndsAt(s)!;
    expect(D.READ_PASSES).toBe(3);
    expect(end).toBe(3 * D.passMs(4) - D.PASS_GAP_MS + 1200);
    expect(D.nextDueAt(s)).toBe(end);
    expect(D.due(s, env(end - 1))).toEqual([]);
    const g = D.evolveAll(s, D.due(s, env(end)));
    expect(g.phase).toBe("guess");
    expect(D.isHead(g, g.guesser!)).toBe(true);
  });

  it("can't be read again once guessing starts", () => {
    const s = guessing("ben");
    expect(rejected(s, D.Command.StartReading())).toBe("Not now");
  });
});

describe("guessing", () => {
  it("a right guess catches the head and their family, and the guesser goes again", () => {
    let s = guessing("ann");
    s = ask(s, "ann", "ben", "ben");
    expect(s.phase).toBe("reveal");
    expect(s.last).toMatchObject({ correct: true, caught: ["ben"] });
    expect(s.families.ann).toEqual(["ben"]);
    expect(D.isHead(s, "ben")).toBe(false);
    expect(s.crossed).toContain(idOf(s, "ben"));
    s = ok(s, D.Command.Continue());
    expect(s.guesser).toBe("ann");
    expect(s.catches.ann).toBe(1);
  });

  it("a wrong guess hands the turn to the player who was asked", () => {
    let s = guessing("ann");
    s = ask(s, "ann", "ben", "cal");
    expect(s.last?.correct).toBe(false);
    expect(s.guesser).toBe("ben");
    expect(D.heads(s)).toHaveLength(4);
  });

  it("whole families move together when their head is caught", () => {
    let s = guessing("cal");
    s = ok(ask(s, "cal", "dee", "dee"), D.Command.Continue()); // cal: [dee]
    s = ok(ask(s, "cal", "ann", "ben"), D.Command.Continue()); // wrong, ann's turn
    s = ask(s, "ann", "cal", "cal");
    expect(s.last?.caught).toEqual(["cal", "dee"]);
    expect(s.families.ann).toEqual(["cal", "dee"]);
  });

  it("the round ends when one family is left, and its head wins", () => {
    let s = guessing("ann", ["ann", "ben", "cal"]);
    s = ok(ask(s, "ann", "ben", "ben"), D.Command.Continue());
    s = ask(s, "ann", "cal", "cal");
    expect(s.winner).toBe("ann");
    expect(s.phase).toBe("reveal"); // the TV gets to show the last catch first
    s = D.evolveAll(s, D.due(s, env(s.revealUntil!)));
    expect(s.phase).toBe("roundOver");
    expect(s.wins).toEqual({ ann: 1 });
    expect(s.families).toEqual({ ann: ["ben", "cal"] });
  });

  it("a yes crosses the asked player's own answer; a no reveals nothing", () => {
    let s = guessing("cal");
    s = ask(s, "cal", "ben", "ann");
    expect(s.last).toMatchObject({ correct: false, answer: null });
    expect(s.crossed).toEqual([]);
    s = ok(s, D.Command.Continue());
    s = ask(s, "ben", "ann", "ann");
    expect(s.last).toMatchObject({ correct: true, answer: idOf(s, "ann") });
    expect(s.crossed).toEqual([idOf(s, "ann")]);
  });

  it("the guesser can change who they're asking before they answer", () => {
    let s = guessing("ann");
    s = ok(s, D.Command.Ask({ pid: "ann", target: "ben" }));
    expect(s.asking).toBe("ben");
    s = ok(s, D.Command.Ask({ pid: "ann", target: null }));
    expect(s.asking).toBeNull();
    expect(rejected(s, D.Command.Confirm({ said: true, turn: s.turn }))).toBe("Nobody is being asked");
  });

  it("refuses asks that break the rules", () => {
    let s = guessing("ann");
    expect(rejected(s, D.Command.Ask({ pid: "ben", target: "cal" }))).toBe("It's not your turn");
    expect(rejected(s, D.Command.Ask({ pid: "ann", target: "ann" }))).toBe("Pick someone else");
    s = ok(ask(s, "ann", "ben", "ben"), D.Command.Continue());
    expect(rejected(s, D.Command.Ask({ pid: "ann", target: "ben" }))).toBe("They've already been caught");
  });

  it("ignores a stale double-tap from the last turn", () => {
    let s = ok(guessing("ann"), D.Command.Ask({ pid: "ann", target: "ben" }));
    const tap = D.Command.Confirm({ said: true, turn: s.turn });
    s = ok(ok(s, tap), D.Command.Continue());
    s = ok(s, D.Command.Ask({ pid: "ann", target: "cal" }));
    const again = ok(s, tap);
    expect(again).toEqual(s);
  });

  it("forgets who was being asked when they leave", () => {
    let s = ok(guessing("ann"), D.Command.Ask({ pid: "ann", target: "ben" }));
    s = ok(s, D.Command.RemovePlayer({ pid: "ben" }));
    expect(s.asking).toBeNull();
    expect(s.guesser).toBe("ann");
  });

  it("the helper can pass the turn along when a phone is asleep", () => {
    const s = guessing("ann");
    const passed = ok(s, D.Command.PassTurn());
    expect(passed.guesser).not.toBe("ann");
    expect(D.isHead(passed, passed.guesser!)).toBe(true);
  });
});

describe("players leaving", () => {
  it("a caught player leaving just drops out of their family", () => {
    let s = guessing("ann");
    s = ok(ask(s, "ann", "ben", "ben"), D.Command.Continue());
    s = ok(s, D.Command.RemovePlayer({ pid: "ben" }));
    expect(s.families.ann).toEqual([]);
    expect(s.order).not.toContain(undefined);
    expect(s.order).toHaveLength(3);
  });

  it("when the guesser leaves, their family goes to the next head, who takes the turn", () => {
    let s = guessing("ann");
    s = ok(ask(s, "ann", "ben", "ben"), D.Command.Continue());
    s = ok(s, D.Command.RemovePlayer({ pid: "ann" }));
    expect(D.isHead(s, s.guesser!)).toBe(true);
    expect(s.families[s.guesser!]).toEqual(["ben"]);
  });

  it("ends the round if only one family is left", () => {
    let s = guessing("ann", ["ann", "ben", "cal"]);
    s = ok(ask(s, "ann", "ben", "ben"), D.Command.Continue());
    s = ok(s, D.Command.RemovePlayer({ pid: "cal" }));
    expect(s.phase).toBe("roundOver");
    expect(s.winner).toBe("ann");
  });
});

describe("rounds", () => {
  it("a new round asks a fresh question and resets the families, keeping the tally", () => {
    let s = guessing("ann", ["ann", "ben", "cal"]);
    s = ok(ask(s, "ann", "ben", "ben"), D.Command.Continue());
    s = ok(ok(ask(s, "ann", "cal", "cal"), D.Command.Continue()), D.Command.NextRound());
    expect(s.phase).toBe("write");
    expect(s.round).toBe(1);
    expect(s.usedPrompts).toHaveLength(2);
    expect(s.families).toEqual({});
    expect(s.wins).toEqual({ ann: 1 });
    expect(s.catches).toEqual({ ann: 2 });
  });

  it("plays a whole random round to the end without breaking the rules", () => {
    const random = seeded(42);
    const players = ["a", "b", "c", "d", "e", "f", "g", "h"];
    let s = D.start(env(0, random), { readAloud: true, pictures: true, deck: "mix" });
    players.forEach((pid, i) => (s = ok(s, D.Command.SubmitAnswer({ pid, text: `answer ${i}` }), env(0, random))));
    s = ok(ok(s, D.Command.StartReading(), env(0, random)), D.Command.StartGuessing(), env(0, random));
    for (let step = 0; step < 500 && s.phase !== "roundOver"; step++) {
      const me = s.guesser!;
      const others = D.heads(s).filter((h) => h !== me);
      const target = others[Math.floor(random() * others.length)];
      const said = random() < 0.4;
      s = ok(ok(s, D.Command.Ask({ pid: me, target }), env(0, random)), D.Command.Confirm({ said, turn: s.turn }), env(0, random));
      s = ok(s, D.Command.Continue());
      // invariant: everyone seated is in exactly one family; only heads have open answers
      const everyone = Object.entries(s.families).flatMap(([h, ms]) => [h, ...ms]);
      expect([...everyone].sort()).toEqual([...players].sort());
      expect(D.openAnswers(s).map((id) => D.authorOf(s, id)).every((p) => D.isHead(s, p!))).toBe(true);
    }
    expect(s.phase).toBe("roundOver");
    expect(Object.keys(s.families)).toEqual([s.winner]);
  });
});
