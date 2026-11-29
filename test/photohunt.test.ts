// Photo Hunt: the hunt closes when every entrant is in, the gallery and vote follow, scoring is
// derived from the closed rounds (so hiding a photo later re-scores), names stay off photos until
// the results, team play takes one photo per team, and only live photos are kept.
import { test } from "vitest";
import assert from "node:assert/strict";
import * as D from "../src/games/photohunt/domain";
import { decodeJpeg, Options, PhotoHunt, viewFor, type PhotoHuntState } from "../src/games/photohunt/index";
import { fakeRoom, fakeRoster } from "../src/kit/testing";
import { Refusal } from "../src/kit";

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const room = { players: { mia: 0, leo: 1, ava: 0, sam: 1 } };
const ppl = fakeRoster(room);
const rules = (o: Record<string, unknown> = {}) => Options.parse(o);

function huntAll(g: D.PhotoHunt, ids: string[], now = 0) {
  return ids.reduce((acc, p) => D.snap(acc, p, `img-${p}`, ppl, now, seeded()), g);
}

test("the hunt closes once everyone has a photo, then the gallery runs, then voting", () => {
  let g = D.newGame(rules(), ppl, 0, seeded());
  assert.equal(g.phase, "hunt");
  assert.deepEqual(g.hunt.seated, ["mia", "leo", "ava", "sam"]);
  g = huntAll(g, ["mia", "leo", "ava"]);
  assert.equal(g.phase, "hunt");
  g = D.snap(g, "mia", "img-mia-2", ppl, 0, seeded()); // a retake replaces
  assert.equal(g.hunt.box.mia.id, "img-mia-2");
  g = D.snap(g, "sam", "img-sam", ppl, 0, seeded());
  assert.equal(g.phase, "show");
  assert.equal(g.shown.length, 4);
  assert.equal(D.nextAlarm(g), 4 * D.perPhotoMs(4));
  g = D.tick(g, ppl, 4 * D.perPhotoMs(4), seeded());
  assert.equal(g.phase, "vote");
  assert.deepEqual(g.vote.seated, ["mia", "leo", "ava", "sam"]);
});

test("the clock ends the hunt with what came in; nobody in means straight to results", () => {
  let g = D.newGame(rules({ seconds: 45 }), ppl, 0, seeded());
  g = D.snap(g, "leo", "img-leo", ppl, 0, seeded());
  g = D.tick(g, ppl, 45_000, seeded());
  // one photo: no vote, it wins alone
  g = D.tick(g, ppl, 45_000 + D.perPhotoMs(1), seeded());
  assert.equal(g.phase, "results");
  assert.deepEqual(D.scoreRound(g.past[0]).winners, ["img-leo"]);
  let e = D.newGame(rules({ seconds: 45 }), ppl, 0, seeded());
  e = D.tick(e, ppl, 45_000, seeded());
  assert.equal(e.phase, "results");
  assert.equal(e.past[0].snaps.length, 0);
});

test("voting: not for your own photo; 1 point for finding it and 1 per vote", () => {
  let g = huntAll(D.newGame(rules(), ppl, 0, seeded()), ["mia", "leo", "ava", "sam"]);
  g = D.voteNow(g, ppl, 10);
  assert.throws(() => D.castVote(g, "mia", "img-mia", ppl, 10), Refusal);
  g = D.castVote(g, "mia", "img-leo", ppl, 10);
  g = D.castVote(g, "ava", "img-leo", ppl, 10);
  g = D.castVote(g, "leo", "img-mia", ppl, 10);
  assert.equal(g.phase, "vote");
  g = D.castVote(g, "sam", "img-leo", ppl, 10);
  assert.equal(g.phase, "results");
  const sc = D.scoreRound(g.past[0]);
  assert.deepEqual(sc.winners, ["img-leo"]);
  assert.deepEqual(sc.deltas, { leo: 4, mia: 2, ava: 1, sam: 1 });
  assert.equal(D.standings(g, ppl)[0].pid, "leo");
});

test("hiding a photo drops its votes and points, even after the results", () => {
  let g = huntAll(D.newGame(rules(), ppl, 0, seeded()), ["mia", "leo", "ava", "sam"]);
  g = D.voteNow(g, ppl, 0);
  g = D.castVote(g, "mia", "img-leo", ppl, 0);
  g = D.hide(g, "img-leo");
  assert.equal(g.vote.box.mia, undefined, "mia votes again");
  assert.throws(() => D.castVote(g, "ava", "img-leo", ppl, 0), Refusal);
  g = D.revealNow(D.castVote(g, "mia", "img-ava", ppl, 0));
  assert.equal(D.points(g).leo, undefined);
  g = D.hide(g, "img-ava");
  assert.equal(D.points(g).ava, undefined);
  assert.ok(!D.liveIds(g).includes("img-ava") && !D.liveIds(g).includes("img-leo"));
});

test("team photos: one per team, a teammate's photo replaces it, no voting for your own team", () => {
  let g = D.newGame(rules({ teams: true }), ppl, 0, seeded());
  assert.deepEqual(g.hunt.seated, ["team:0", "team:1"]);
  g = D.snap(g, "mia", "a1", ppl, 0, seeded());
  g = D.snap(g, "ava", "a2", ppl, 0, seeded());
  assert.equal(g.hunt.box["team:0"].pid, "ava");
  assert.deepEqual(D.waitingOn(g, ppl).sort(), ["leo", "sam"]);
  g = D.snap(g, "leo", "b1", ppl, 0, seeded());
  g = D.voteNow(g, ppl, 0);
  assert.throws(() => D.castVote(g, "mia", "a2", ppl, 0), Refusal);
  g = D.castVote(g, "mia", "b1", ppl, 0);
  g = D.castVote(g, "ava", "b1", ppl, 0);
  g = D.castVote(g, "leo", "a2", ppl, 0);
  g = D.castVote(g, "sam", "a2", ppl, 0);
  assert.equal(g.phase, "results");
  assert.deepEqual(D.scoreRound(g.past[0]).deltas, { "team:0": 3, "team:1": 3 });
  assert.deepEqual(D.standings(g, ppl).map((r) => r.pid), ["team:0", "team:1"]);
});

test("only this round's photos and every round's best shot are kept", () => {
  let g = huntAll(D.newGame(rules({ rounds: 3 }), ppl, 0, seeded()), ["mia", "leo", "ava", "sam"]);
  g = D.voteNow(g, ppl, 0);
  for (const p of ["mia", "ava", "sam"]) g = D.castVote(g, p, "img-leo", ppl, 0);
  g = D.castVote(g, "leo", "img-mia", ppl, 0);
  assert.equal(g.phase, "results");
  assert.equal(D.liveIds(g).length, 4);
  g = D.next(g, ppl, 0, seeded());
  assert.deepEqual(D.liveIds(g), ["img-leo"]);
  g = D.snap(g, "mia", "r2", ppl, 0, seeded());
  assert.deepEqual(D.liveIds(g).sort(), ["img-leo", "r2"]);
});

test("the view hides who took each photo until the results, except your own", () => {
  const ctx = fakeRoom(room);
  const s: PhotoHuntState = PhotoHunt.start(ctx, {});
  for (const p of ["mia", "leo", "ava", "sam"]) PhotoHunt.action(ctx, s, { kind: "player", pid: p }, { t: "act", scope: "game", a: "phSnap", jpeg: TINY_JPEG });
  assert.equal(s.game.phase, "show");
  const tvView = viewFor(s.game, { kind: "host" }, ppl);
  assert.ok(tvView.photos.every((c) => c.by === null && c.votes === null));
  const mine = viewFor(s.game, { kind: "player", pid: "mia" }, ppl).photos.filter((c) => c.mine);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].by, "mia");
  assert.equal(PhotoHunt.blobs!(s).length, 4);
  assert.throws(() => PhotoHunt.action(ctx, s, { kind: "player", pid: "leo" }, { t: "act", scope: "game", a: "phHide", photo: mine[0].id }), Refusal);
  PhotoHunt.action(ctx, s, { kind: "host" }, { t: "act", scope: "game", a: "phHide", photo: mine[0].id });
  assert.equal(PhotoHunt.blobs!(s).length, 3);
});

test("decodeJpeg refuses anything that isn't a JPEG", () => {
  assert.equal(decodeJpeg(TINY_JPEG)[0], 0xff);
  assert.throws(() => decodeJpeg(btoa("<svg onload=alert(1)>".repeat(10))), Refusal);
  assert.throws(() => decodeJpeg("not base64!!"), Refusal);
});

// a JPEG header followed by filler, enough for the magic-byte and size checks
const TINY_JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, ...Array(200).fill(0)));
