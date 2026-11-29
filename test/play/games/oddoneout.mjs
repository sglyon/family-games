// Odd One Out: everyone but the odd one gets the secret word; only phones ever hold a card, and
// the odd one's phone gets just the category. Everyone says a clue (taps Done), the table votes
// out the odd one, who then picks the secret word from a list to steal points.
const ROUNDS = 3;
export default {
  id: "oddoneout",
  async play(h) {
    await h.start("Odd One Out", { "Odd one gets": "No word", Seconds: 30, "Odd ones": 1, Rounds: ROUNDS });
    for (let r = 1; r <= ROUNDS; r++) {
      await h.untilTv((x) => x.phase === "reveal" && x.round === r);
      const cards = {};
      for (const pl of h.players) cards[pl.pid] = (await h.view(pl, (x) => x.round === r && x.me.card)).me.card;
      const odd = h.players.find((p) => cards[p.pid].kind === "odd");
      const secret = Object.values(cards).find((c) => c.kind === "word").word.word;
      h.ok(odd && h.players.every((p) => p === odd || cards[p.pid].word.word === secret), `round ${r}: ${odd.name} is odd, the rest have "${secret}"`);
      h.ok(!JSON.stringify(h.tvg).includes(secret) && h.tvg.me.card === null, `round ${r}: the TV has no card`);
      h.guard(secret, h.players.filter((p) => p !== odd).map((p) => p.name), "the secret word", {
        when: (x) => x.reveal !== null,
        fine: (x) => x.me.choices.some((c) => c.word === secret), // a caught odd one picks from a list
      });
      await h.checkScreens();
      for (const pl of h.players) await h.tap(pl, "Got it!");
      await h.advance((x) => x.phase === "clues", "Start clues");
      while (h.tvg.phase === "clues") {
        const sp = h.byPid(h.tvg.speaker), turn = h.tvg.turn;
        await h.view(sp, (x) => x.phase === "clues" && x.speaker === sp.pid);
        await h.tap(sp, "Done");
        await h.untilTv((x) => x.phase !== "clues" || x.turn !== turn);
        if (r === 1 && turn === 1) await h.midgame();
      }
      await h.untilTv((x) => x.phase === "vote");
      for (const pl of h.players) {
        const target = pl === odd ? h.players.find((p) => p !== odd) : odd;
        await h.view(pl, (x) => x.phase === "vote");
        await pl.screen.page.locator(".ooo-vote").getByRole("button", { name: new RegExp(target.name) }).click();
        await h.until(() => pl.screen.game.me.vote === target.pid || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
      }
      const gs = await h.advance((x) => x.phase === "guess" || x.phase === "result", "Count the votes");
      h.ok(gs.caught.includes(odd.pid), `round ${r}: ${odd.name} is caught`);
      if (gs.phase === "guess") {
        const v = await h.view(odd, (x) => x.phase === "guess" && x.me.choices.length);
        await odd.screen.page.locator(".ooo-choices").getByRole("button", { name: new RegExp(secret) }).click();
      }
      const res = await h.untilTv((x) => x.phase === "result");
      h.ok(res.reveal.secret.word === secret && res.reveal.odd[0] === odd.pid && res.reveal.guesses[odd.pid]?.right === true, `round ${r}: revealed; ${odd.name} guessed "${secret}" (${JSON.stringify(res.reveal.deltas)})`);
      h.ok(Object.values(res.scores).reduce((a, b) => a + b, 0) >= 0, "scores add up");
      await h.tvTap(r === ROUNDS ? "See who won" : "Next round");
    }
    const end = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(Object.keys(end.scores).length === h.players.length, `final scores ${h.players.map((p) => `${p.name} ${end.scores[p.pid]}`).join(", ")}`);
    await h.checkScreens();
  },
};
