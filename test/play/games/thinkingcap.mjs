// Thinking Cap (2 teams, one turn each): the guesser holds the phone to their forehead. Every phone
// gets the card; the TV never does (the guesser can see it). Tilting down scores, tilting up passes
// (fake device-orientation events), and a teammate can tap "Got it" too.
// Desktop WebKit won't construct a DeviceOrientationEvent, so fall back to a plain event carrying the angles
const tilt = (page, beta) => page.evaluate((b) => {
  let e;
  try { e = new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: b, gamma: 0 }); }
  catch { e = new Event("deviceorientation"); for (const [k, v] of Object.entries({ alpha: 0, beta: b, gamma: 0, absolute: false })) Object.defineProperty(e, k, { value: v }); }
  window.dispatchEvent(e);
}, beta);
const gesture = async (page, beta) => {
  for (let i = 0; i < 3; i++) await tilt(page, 90); // upright arms the recognizer
  for (let i = 0; i < 4; i++) await tilt(page, beta);
  for (let i = 0; i < 3; i++) await tilt(page, 90);
};
export default {
  id: "thinkingcap",
  async play(h) {
    await h.start("Thinking Cap", { Seconds: 30, "Turns each team": 1 }, { teams: 2 });
    for (let turn = 0; turn < 2; turn++) {
      const g = await h.untilTv((x) => x.phase === "ready");
      const guesser = h.byPid(g.guesser);
      await h.view(guesser, (x) => x.isGuesser && x.phase === "ready");
      await h.tap(guesser, "Start");
      await h.view(guesser, (x) => x.phase === "turn" && x.card);
      await guesser.screen.page.waitForTimeout(3300); // "on your forehead" countdown
      const mate = h.players.find((p) => p !== guesser && p.screen !== guesser.screen && h.tv.state.room.players.find((x) => x.id === p.pid).team === g.teamTurn);
      const card1 = guesser.screen.game.card;
      h.guard(card1.word, h.players.map((p) => p.name), "the card", { when: (x) => x.marks?.some((m) => m.word === card1.word) || x.phase !== "turn" });
      h.ok(h.tvg.card === null, `turn ${turn + 1}: every phone has "${card1.word}", the TV doesn't`);
      await gesture(guesser.screen.page, 175);
      const scored = await h.untilTv((x) => x.marks.length === 1, 3000).catch(() => null);
      if (!scored) {
        h.ok(true, "this browser ignores fake tilts; the teammate taps instead");
        await h.view(mate, (x) => x.canJudge && x.card);
        await h.tap(mate, "Got it");
      }
      await h.untilTv((x) => x.marks.length === 1 && x.marks[0].verdict === "got");
      h.ok(true, `turn ${turn + 1}: got "${card1.word}"`);
      const card2 = (await h.view(guesser, (x) => x.card && x.card.word !== card1.word)).card;
      await gesture(guesser.screen.page, 5);
      const passed = await h.untilTv((x) => x.marks.length === 2, 3000).catch(() => null);
      if (!passed) { await h.view(mate, (x) => x.card?.word === card2.word); await h.tap(mate, "Pass"); }
      await h.untilTv((x) => x.marks.length === 2 && x.marks[1].verdict === "pass");
      {
        await h.view(mate, (x) => x.canJudge && x.card);
        await h.tap(mate, "Got it");
        await h.untilTv((x) => x.marks.length === 3);
        h.ok(true, `turn ${turn + 1}: ${mate.name} (teammate) tapped Got it`);
      }
      if (turn === 0) await h.midgame({ reload: h.players.find((p) => p.screen !== guesser.screen && !p.guest) });
      await h.tvTap("End turn");
      const e = await h.untilTv((x) => x.phase === "turnEnd");
      h.revealAll();
      h.ok(e.totals[g.teamTurn] === 2, `turn ${turn + 1}: team ${g.teamTurn} has ${e.totals[g.teamTurn]}`);
      await h.tvTap(/^(Next player|See who won)$/);
      await h.untilTv((x) => x.phase !== "turnEnd");
    }
    await h.untilTv((x) => x.phase === "gameOver");
    await h.checkScreens();
  },
};
