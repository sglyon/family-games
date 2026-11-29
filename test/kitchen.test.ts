// Unit tests for The Royal Kitchen's domain and per-viewer projection.
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/kitchen/domain";
import { Kitchen, viewFor } from "../src/games/kitchen/index";
import { fakeRoom } from "../src/kit/testing";

const seeded = (seed = 7): D.Rng => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const all: D.Present = () => true;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const TV = { kind: "host" as const };
const player = (pid: string) => ({ kind: "player" as const, pid });

function cooking(n = 5, seed = 3, rules: D.Rules = { powers: true }) {
  const rng = seeded(seed);
  const g = D.newGame(rules, ids(n), 0, rng);
  for (const p of g.seated) D.markSeen(g, p, all);
  assert.equal(g.phase, "nominate");
  return { g, rng };
}

/** Elect the current Head Chef with `sous` (or their first choice), everyone voting `yes`. */
function elect(g: D.KitchenGame, rng: D.Rng, yes = true, sous?: string) {
  D.nominate(g, g.head, sous ?? D.sousChoices(g)[0]);
  for (const p of D.alive(g)) if (g.phase === "vote") D.vote(g, p, yes, 0, all);
  assert.equal(g.phase, "voteResult");
  D.advance(g, 0, rng);
}

/** Serve a card of the wanted kind through the chefs, if the hand allows it. */
function cook(g: D.KitchenGame, rng: D.Rng, want: D.Card) {
  assert.equal(g.phase, "chefDraw");
  const toss1 = g.hand.findIndex((c) => c !== want);
  D.chefDiscard(g, g.head, toss1 >= 0 ? toss1 : 0);
  const toss2 = g.hand.findIndex((c) => c !== want);
  D.sousDiscard(g, g.sous!, toss2 >= 0 ? toss2 : 0, 0, rng);
  assert.equal(g.phase, "served");
}

/** Rig the pantry so the next draws are all `card`. */
const rig = (g: D.KitchenGame, card: D.Card, n = 9) => {
  g.pantry = [...Array<D.Card>(n).fill(card), ...g.pantry];
};

test("the deal: goblins and one King scale with the table, 5 to 10", () => {
  const expect: Record<number, number> = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 4, 10: 4 };
  for (let n = 5; n <= 10; n++) {
    const g = D.newGame({ powers: true }, ids(n), 0, seeded(n));
    const roles = Object.values(g.roles);
    assert.equal(roles.filter((r) => r === "king").length, 1, `${n}: one King`);
    assert.equal(roles.filter((r) => r !== "cook").length, expect[n], `${n}: goblins incl. King`);
    assert.ok(roles.filter((r) => r === "cook").length > roles.length / 2, `${n}: cooks are the majority`);
    assert.equal(g.pantry.length, 17);
    assert.equal(g.pantry.filter((c) => c === "yummy").length, 6);
  }
  assert.throws(() => D.newGame({ powers: true }, ids(4), 0, seeded()), /at least 5/);
  assert.equal(D.newGame({ powers: true }, ids(14), 0, seeded()).seated.length, 10, "big rooms deal in 10, the rest watch");
});

test("who knows whom: goblins know everyone on their side; the King only in small kitchens", () => {
  for (const n of [5, 6, 7, 10]) {
    const g = D.newGame({ powers: true }, ids(n), 0, seeded(n + 1));
    const king = D.kingOf(g);
    const goblins = g.seated.filter((p) => g.roles[p] === "goblin");
    for (const gob of goblins) assert.deepEqual(new Set(D.teammates(g, gob)), new Set([...goblins.filter((x) => x !== gob), king]));
    assert.deepEqual(D.teammates(g, king), n <= 6 ? goblins : []);
    for (const c of g.seated.filter((p) => g.roles[p] === "cook")) assert.deepEqual(D.teammates(g, c), []);
  }
});

test("a yes vote sends the pair into the kitchen; 3 cards, then 2, then one is served", () => {
  const { g, rng } = cooking();
  const head = g.head;
  elect(g, rng);
  assert.equal(g.phase, "chefDraw");
  assert.equal(g.hand.length, 3);
  assert.throws(() => D.chefDiscard(g, g.sous!, 0), /Only the Head Chef/);
  D.chefDiscard(g, head, 0);
  assert.equal(g.phase, "sousPick");
  assert.equal(g.hand.length, 2);
  assert.throws(() => D.sousDiscard(g, head, 0, 0, rng), /Only the Sous Chef/);
  const keep = g.hand[1];
  D.sousDiscard(g, g.sous!, 0, 0, rng);
  assert.equal(g.phase, "served");
  assert.equal(g.served!.card, keep);
  assert.equal(g.yummy + g.yucky, 1);
  assert.equal(g.pantry.length + g.bin.length, 16);
});

test("term limits: the last pair can't be Sous Chef; with 5 left only the last Sous Chef", () => {
  const { g, rng } = cooking(7);
  const sous = D.sousChoices(g)[0];
  const firstHead = g.head;
  elect(g, rng, true, sous);
  cook(g, rng, g.hand[0]);
  D.advance(g, 0, rng);
  if (g.phase === "power") { D.usePower(g, g.head, D.powerChoices(g)[0], 0); D.advance(g, 0, rng); }
  assert.equal(g.phase, "nominate");
  assert.ok(!D.sousChoices(g).includes(sous), "last Sous Chef can't go again");
  if (g.head !== firstHead) assert.ok(!D.sousChoices(g).includes(firstHead), "last Head Chef can't be Sous Chef at 7");
  assert.throws(() => D.nominate(g, g.head, sous), /just cooked/);
  const small = cooking(5).g;
  small.lastHead = small.seated.find((p) => p !== small.head)!;
  small.lastSous = small.seated.find((p) => p !== small.head && p !== small.lastHead)!;
  assert.ok(D.sousChoices(small).includes(small.lastHead), "5 left: last Head Chef is allowed");
  assert.ok(!D.sousChoices(small).includes(small.lastSous));
});

test("three No votes in a row is kitchen chaos: the top card is served, term limits reset", () => {
  const { g, rng } = cooking(6);
  g.lastSous = g.seated[1];
  const top = g.pantry[0];
  const heads: string[] = [];
  for (let i = 0; i < 3; i++) {
    heads.push(g.head);
    elect(g, rng, false);
  }
  assert.equal(new Set(heads).size, 3, "the Head Chef moves round the table");
  assert.equal(g.phase, "served");
  assert.deepEqual(g.served, { card: top, by: "chaos", power: null });
  assert.equal(g.chaos, 0);
  assert.equal(g.lastSous, null);
  assert.equal(g.lastHead, null);
});

test("a tie is a No", () => {
  const { g } = cooking(6);
  D.nominate(g, g.head, D.sousChoices(g)[0]);
  g.seated.forEach((p, i) => D.vote(g, p, i % 2 === 0, 0, all));
  assert.equal(g.lastVote!.passed, false);
});

test("5 yummy dishes: the cooks win. 6 yucky: the goblins win", () => {
  for (const [card, side] of [["yummy", "cooks"], ["yucky", "goblins"]] as const) {
    const { g, rng } = cooking(5, 11, { powers: false });
    rig(g, card, 17);
    while (g.phase !== "over") {
      if (g.phase === "nominate") {
        // keep the King off the Sous Chef spot so the yucky run isn't cut short
        const king = D.kingOf(g);
        const s = D.sousChoices(g).find((p) => p !== king) ?? D.sousChoices(g)[0];
        if (s === king || g.head === king) { elect(g, rng, false); continue; }
        elect(g, rng, true, s);
      } else if (g.phase === "chefDraw") cook(g, rng, card);
      else D.advance(g, 0, rng);
    }
    assert.equal(g.winner!.side, side);
    assert.equal(g.winner!.how, card);
  }
});

test("the Goblin King made Sous Chef after 3 yucky dishes wins for the goblins; anyone else is cleared", () => {
  const { g, rng } = cooking(5);
  g.yucky = 3;
  const king = D.kingOf(g);
  const other = D.sousChoices(g).find((p) => p !== king)!;
  if (g.head !== king) {
    elect(g, rng, true, other);
    assert.equal(g.phase, "chefDraw");
    assert.ok(g.notKing.includes(other), "everyone now knows they're not the King");
    g.phase = "nominate";
    g.lastSous = null;
    g.lastHead = null;
  }
  if (g.head === king) g.head = g.seated.find((p) => p !== king)!;
  elect(g, rng, true, king);
  assert.equal(g.phase, "over");
  assert.deepEqual(g.winner, { side: "goblins", how: "kingCrowned" });
});

test("powers follow the board for the table size", () => {
  assert.deepEqual(D.powerBoard(5), [null, null, "peek", "kick", "kick", null]);
  assert.deepEqual(D.powerBoard(8), [null, "taste", "pick", "kick", "kick", null]);
  assert.deepEqual(D.powerBoard(10), ["taste", "taste", "pick", "kick", "kick", null]);
});

test("pantry peek, taste test, next chef and kick out", () => {
  // peek, at 5 players on the 3rd yucky dish
  {
    const { g, rng } = cooking(5);
    g.yucky = 2;
    elect(g, rng);
    rig(g, "yucky", 3);
    cook(g, rng, "yucky");
    assert.equal(g.served!.power, "peek");
    D.advance(g, 0, rng);
    assert.equal(g.phase, "power");
    const n = g.notes[g.head].at(-1)!;
    assert.equal(n.kind, "peek");
    if (n.kind === "peek") assert.deepEqual(n.cards, g.pantry.slice(0, 3));
    assert.equal(D.waitingOn(g, all)[0], g.head);
    D.powerDone(g, g.head);
    assert.equal(g.phase, "nominate");
  }
  // taste, at 9 players on the 1st yucky dish; no taste-testing the same player twice
  {
    const { g, rng } = cooking(9);
    elect(g, rng);
    rig(g, "yucky", 3);
    cook(g, rng, "yucky");
    D.advance(g, 0, rng);
    assert.equal(g.power!.kind, "taste");
    const head = g.head;
    const target = D.powerChoices(g)[0];
    assert.throws(() => D.usePower(g, target, head, 0), /Only the Head Chef/);
    D.usePower(g, head, target, 0);
    const n = g.notes[head].at(-1)!;
    assert.deepEqual(n, { kind: "taste", round: g.round, target, side: D.sideOf(g.roles[target]) });
    D.powerDone(g, head);
    assert.ok(g.tasted.includes(target));
  }
  // pick: the chosen player is next, then the turn goes back round from the picker
  {
    const { g, rng } = cooking(7);
    g.yucky = 2;
    elect(g, rng);
    rig(g, "yucky", 3);
    cook(g, rng, "yucky");
    D.advance(g, 0, rng);
    assert.equal(g.power!.kind, "pick");
    const picker = g.head;
    const i = g.seated.indexOf(picker);
    const chosen = g.seated[(i + 3) % 7];
    D.usePower(g, picker, chosen, 0);
    D.advance(g, 0, rng);
    assert.equal(g.head, chosen);
    elect(g, rng, false);
    assert.equal(g.head, g.seated[(i + 1) % 7], "rotation resumes after the picker");
  }
  // kick: out of the game, role stays secret; kicking the King wins for the cooks
  {
    const { g, rng } = cooking(6);
    g.yucky = 3;
    const king = D.kingOf(g);
    if (g.head === king) g.head = g.seated.find((p) => p !== king)!;
    const sous = D.sousChoices(g).find((p) => p !== king)!;
    elect(g, rng, true, sous);
    rig(g, "yucky", 3);
    cook(g, rng, "yucky");
    D.advance(g, 0, rng);
    assert.equal(g.power!.kind, "kick");
    const victim = D.powerChoices(g).find((p) => p !== king)!;
    D.usePower(g, g.head, victim, 0);
    assert.equal(g.out[victim], "kicked");
    assert.equal(g.winner, null);
    const tv = viewFor(g, TV);
    assert.equal(tv.reveal, null, "a kicked player's card isn't shown");
    assert.throws(() => D.vote(g, victim, true, 0, all));
    D.advance(g, 0, rng);
    assert.ok(g.head !== victim);
    // now kick the King
    g.phase = "power";
    g.power = { kind: "kick", target: null };
    if (g.head === king) g.head = D.alive(g).find((p) => p !== king)!;
    D.usePower(g, g.head, king, 0);
    assert.deepEqual(g.winner, { side: "cooks", how: "kingKicked" });
    D.advance(g, 0, rng);
    assert.equal(g.phase, "over");
  }
});

test("powers off: yucky dishes give no powers", () => {
  const { g, rng } = cooking(5, 3, { powers: false });
  g.yucky = 2;
  elect(g, rng);
  rig(g, "yucky", 3);
  cook(g, rng, "yucky");
  assert.equal(g.served!.power, null);
});

test("the pantry reshuffles the thrown-away cards when it runs low", () => {
  const { g, rng } = cooking(5);
  g.pantry = ["yummy", "yucky", "yucky"];
  g.bin = Array<D.Card>(12).fill("yucky");
  elect(g, rng);
  cook(g, rng, "yummy");
  assert.equal(g.pantry.length + g.bin.length, 14);
  assert.ok(g.pantry.length >= 3);
});

test("the shown votes and dishes move on by themselves", () => {
  const { g, rng } = cooking(5);
  D.nominate(g, g.head, D.sousChoices(g)[0]);
  for (const p of g.seated) D.vote(g, p, true, 1000, all);
  assert.equal(D.nextAlarm(g), 1000 + D.SHOW_MS);
  D.tick(g, 1000 + D.SHOW_MS, rng);
  assert.equal(g.phase, "chefDraw");
  assert.equal(D.nextAlarm(g), null, "the chefs take their time");
});

test("waitingOn names only public turns", () => {
  const { g, rng } = cooking(5);
  assert.deepEqual(D.waitingOn(g, all), [g.head]);
  D.nominate(g, g.head, D.sousChoices(g)[0]);
  assert.equal(D.waitingOn(g, all).length, 5);
  for (const p of g.seated) D.vote(g, p, true, 0, all);
  assert.deepEqual(D.waitingOn(g, all), []);
  D.advance(g, 0, rng);
  assert.deepEqual(D.waitingOn(g, all), [g.head]);
  D.chefDiscard(g, g.head, 0);
  assert.deepEqual(D.waitingOn(g, all), [g.sous]);
});

test("secrecy: the TV and other seats never see a card, a hand, or a note", () => {
  const { g, rng } = cooking(9);
  const secretish = (v: unknown) => JSON.stringify(v);
  const check = () => {
    const tv = viewFor(g, TV);
    assert.equal(tv.me.role, null);
    assert.deepEqual(tv.me.hand, []);
    assert.deepEqual(tv.me.notes, []);
    assert.deepEqual(tv.me.mates, []);
    assert.equal(tv.reveal, null);
    assert.ok(!/"(cook|goblin|king)"/.test(secretish({ ...tv, me: null })), "no role anywhere in the TV's view");
    for (const p of g.seated) {
      const v = viewFor(g, player(p));
      assert.equal(v.me.role, g.roles[p]);
      const holding = (g.phase === "chefDraw" && p === g.head) || (g.phase === "sousPick" && p === g.sous);
      assert.equal(v.me.hand.length, holding ? g.hand.length : 0, `${p} sees only their own hand`);
      assert.deepEqual(v.me.notes, g.notes[p] ?? []);
      if (g.roles[p] === "cook") assert.deepEqual(v.me.mates, []);
      assert.ok(!/"(cook|goblin|king)"/.test(secretish({ ...v, me: null })), "no role outside `me`");
    }
  };
  check();
  elect(g, rng);
  check();
  rig(g, "yucky", 3);
  D.chefDiscard(g, g.head, 0);
  check();
  D.sousDiscard(g, g.sous!, 0, 0, rng);
  check();
  D.advance(g, 0, rng);
  assert.equal(g.power!.kind, "taste");
  D.usePower(g, g.head, D.powerChoices(g)[0], 0);
  check();
  const head = g.head;
  for (const p of g.seated) if (p !== head) assert.deepEqual(viewFor(g, player(p)).me.notes, [], "only the Head Chef sees the taste test");
  // a guest on someone's phone is a separate viewer: switching seats is what shows a guest's card
  g.phase = "over";
  g.winner = { side: "cooks", how: "yummy" };
  assert.deepEqual(viewFor(g, TV).reveal, g.roles, "everything is shown at the end");
});

test("leaving: a Head Chef who leaves mid-cook puts the cards back; the King leaving ends the game", () => {
  const { g, rng } = cooking(6);
  const king = D.kingOf(g);
  if (g.head === king) { elect(g, rng, false); }
  const sous = D.sousChoices(g).find((p) => p !== king)!;
  elect(g, rng, true, sous);
  const hand = [...g.hand];
  const top = g.pantry.length;
  const head = g.head;
  D.removePlayer(g, head, 0, all, rng);
  assert.equal(g.phase, "nominate");
  assert.deepEqual(g.pantry.slice(0, 3), hand);
  assert.equal(g.pantry.length, top + 3);
  assert.ok(g.head !== head);
  D.removePlayer(g, king, 0, all, rng);
  assert.deepEqual(g.winner, { side: "cooks", how: "kingLeft" });
  assert.equal(g.phase, "over");
});

test("the module: phones act as themselves, only the host or helper moves on", () => {
  const ctx = fakeRoom({ players: { a: 0, b: 0, c: 0, d: 0, e: 0 }, vip: "a" });
  const s = Kitchen.start(ctx, Kitchen.defaultOpts);
  for (const p of ["a", "b", "c", "d", "e"]) Kitchen.action(ctx, s, player(p), { t: "act", scope: "game", a: "rkSeen" });
  assert.equal(s.g.phase, "nominate");
  const notHead = ["b", "c", "d", "e"].find((p) => p !== s.g.head)!;
  assert.throws(() => Kitchen.action(ctx, s, player(notHead), { t: "act", scope: "game", a: "rkNominate", pid: "a" }), /Only the Head Chef/);
  const sous = D.sousChoices(s.g)[0];
  Kitchen.action(ctx, s, player(s.g.head), { t: "act", scope: "game", a: "rkNominate", pid: sous });
  assert.throws(() => Kitchen.action(ctx, s, player("b"), { t: "act", scope: "game", a: "rkNext" }), /host or helper/);
  Kitchen.action(ctx, s, player("b"), { t: "act", scope: "game", a: "rkVote", yes: true });
  Kitchen.action(ctx, s, TV, { t: "act", scope: "game", a: "rkNext" });
  assert.equal(s.g.phase, "voteResult");
});
