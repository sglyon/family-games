// Charades (2 teams, 2 rounds): the actor's phone alone shows the card; a card reaches the TV only
// once it's got (or, if passed, when the turn is over). The actor gets three, passes one, and the
// host ends the turn. Each team's total is the cards it got.
const ROUNDS = 2;
export default {
  id: "charades",
  async play(h) {
    await h.start("Charades", { Cards: "Easy", Seconds: 60, Rounds: ROUNDS, Passing: "Yes", "Show category": "Yes" }, { teams: 2 });
    const totals = [0, 0];
    for (let turn = 0; turn < ROUNDS * 2; turn++) {
      const g = await h.untilTv((x) => x.phase === "ready");
      const actor = h.byPid(g.giver);
      await h.view(actor, (x) => x.isGiver && x.phase === "ready");
      await h.tap(actor, "Start");
      await h.view(actor, (x) => x.phase === "turn" && x.card);
      let prev = null;
      for (let k = 0; k < 4; k++) {
        const v = await h.view(actor, (x) => x.phase === "turn" && x.card && x.card.text !== prev);
        prev = v.card.text;
        const card = v.card.text;
        h.guard(card, [actor.name], `${actor.name}'s card`, { when: (x) => x.turnGot.some((c) => c.text === card) || x.phase !== "turn" });
        h.ok(h.tvg.card === null && h.players.every((p) => p.screen === actor.screen || !p.screen.game.card), `turn ${turn + 1}: "${card}" only on ${actor.name}'s phone`);
        if (k === 1) {
          await h.tap(actor, "Pass");
          await h.until(() => actor.screen.game.card?.text !== card, 8000, "the pass");
          continue;
        }
        if (k === 3) break;
        await h.tap(actor, "Got it!");
        await h.untilTv((x) => x.turnGot.some((c) => c.text === card), 8000, "the card on the TV");
      }
      if (turn === 1) await h.midgame({ reload: h.players.find((p) => p.screen !== actor.screen) });
      totals[g.teamTurn] += 2;
      await h.tvTap("End turn");
      const e = await h.untilTv((x) => x.phase === "turnEnd");
      h.revealAll();
      h.ok(e.turnGotCount === 2 && e.turnPassed.length >= 1 && e.totals.join() === totals.join(), `turn ${turn + 1}: ${actor.name} got 2, passed ${e.turnPassed.length}; totals ${e.totals.join(" : ")}`);
      await h.tvTap(/^(Next|See who won)/);
      await h.untilTv((x) => x.phase !== "turnEnd");
    }
    const end = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(end.totals.join() === totals.join(), `final ${end.totals.join(" : ")}`);
    await h.checkScreens();
  },
};
