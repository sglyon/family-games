// Mind Dial (2 teams, one turn each): only the clue-giver's phone holds the secret spot until the
// reveal. Turn 1 the giver types the clue and the team drags the needle right onto the spot; turn 2
// the giver says it out loud and the team lands a little off. The other team bets left or right.
const sliderOfPos = (p) => ((1 + Math.cos(Math.PI * (1 - Math.max(0, Math.min(100, p)) / 100))) / 2) * 1000;
export default {
  id: "minddial",
  async play(h) {
    await h.start("Mind Dial", { "Turns each team": 1, "Dial clock": "Off", "Other teams bet": "Yes", "Read cards aloud": "No" }, { teams: 2 });
    const team = (pl) => h.tv.state.room.players.find((p) => p.id === pl.pid).team;
    const secretKept = async (giver, what) => {
      h.ok(h.tvg.target === null, `${what}: the TV has no secret spot`);
      for (const pl of h.players) {
        if (pl === giver) continue;
        const v = await h.view(pl, (x) => x.phase === h.tvg.phase && x.turnNo === h.tvg.turnNo);
        if (v.target !== null) h.fail(`${what}: ${pl.name}'s phone has the secret spot`);
      }
    };
    for (let turn = 1; turn <= 2; turn++) {
      const g = await h.untilTv((x) => x.phase === "clue" && x.turnNo === turn);
      const giver = h.byPid(g.giver);
      const target = (await h.view(giver, (x) => x.phase === "clue" && x.isGiver && x.turnNo === turn)).target;
      h.ok(typeof target === "number", `turn ${turn}: ${giver.name} (giving the clue) sees the spot, ${target}`);
      await secretKept(giver, `turn ${turn} clue`);
      if (turn === 1) {
        const page = await h.as(giver);
        await page.getByText("✏️ Or type the clue for the TV").click();
        await h.type(giver, "Your clue", "a warm bath", "Show it on the TV");
      } else await h.tap(giver, "I said it!");
      await h.untilTv((x) => x.phase === "dial", 8000, "the clue");
      h.ok(turn !== 1 || h.tvg.clue === "a warm bath", `turn ${turn}: the clue ${turn === 1 ? "reaches the TV" : "was said out loud"}`);
      await secretKept(giver, `turn ${turn} dial`);
      const dialer = h.players.find((p) => p !== giver && team(p) === g.team);
      const goal = turn === 1 ? target : target > 50 ? target - 9 : target + 9;
      const page = await h.as(dialer);
      await h.view(dialer, (x) => x.phase === "dial" && x.canDial);
      await page.locator(".md-range").fill(String(Math.round(sliderOfPos(goal))));
      await h.untilTv((x) => Math.abs(x.dial - goal) <= 1, 8000, `the needle at ${goal}`);
      if (turn === 1) await h.midgame();
      h.ok(Math.abs(h.tvg.dial - goal) <= 1, `turn ${turn}: ${dialer.name} dragged the needle to ${h.tvg.dial}; every screen follows`);
      const lock = (await h.as(dialer)).getByRole("button", { name: /Lock it in!|Tap again to lock/ });
      await lock.click();
      await lock.click();
      await h.untilTv((x) => x.phase === "bet", 8000, "the lock");
      await secretKept(giver, `turn ${turn} bets`);
      const right = target > h.tvg.dial ? "right" : "left";
      for (const pl of h.players.filter((p) => team(p) !== g.team)) {
        await h.view(pl, (x) => x.phase === "bet" && x.canBet);
        await (await h.as(pl)).locator(`.md-side.${turn === 1 ? (right === "left" ? "right" : "left") : right}`).click();
        await h.until(() => pl.screen.game.myBet !== null || pl.screen.game.phase !== "bet", 8000, `${pl.name}'s bet`);
      }
      const rv = await h.advance((x) => x.phase === "reveal", "Reveal!");
      const o = rv.outcome;
      h.ok(rv.target === target && (turn === 1 ? o.ring === "bullseye" : o.points < 4), `turn ${turn}: the reveal shows ${target}, ${o.ring} for ${o.points}`);
      h.ok(o.bets.length === 1 && o.bets[0].won === (turn === 2), `turn ${turn}: the bet ${turn === 2 ? "wins" : "loses"}`);
      await h.tvTap(rv.finalTurn ? "See who won" : "Next turn");
    }
    const over = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(over.totals.reduce((a, b) => a + b, 0) > 0 && over.winners.length >= 1, `game over: ${over.totals.join(" : ")}`);
  },
};
