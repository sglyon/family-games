// Rank It (guess the ranker): each round one player ranks the things in secret, the rest guess
// their order. Mia copies the ranker's order (the test peeks at the ranker's phone), the others
// rank it backwards. The ranker's order reaches no other screen before the reveal.
export default {
  id: "rankit",
  async play(h) {
    await h.start("Rank It", { Mode: "Guess the ranker", "Things to rank": 4, Rounds: "One each", Seconds: "No clock", "Read aloud": "No" });
    const rank = async (pl, order, r) => {
      const v = await h.view(pl, (x) => x.phase === "rank" && x.round === r);
      for (const i of order) await pl.screen.page.locator(".rank-tray").getByRole("button", { name: v.items[i].text }).click();
      await h.until(() => pl.screen.game.me.draft.length === order.length, 8000, `${pl.name}'s order`);
      h.ok(pl.screen.game.me.draft.join() === order.join(), `round ${r}: ${pl.name} ranked ${order.join(",")}`);
      await h.tap(pl, "Lock it in");
      await h.until(() => pl.screen.game.me.locked || pl.screen.game.phase !== "rank", 8000, `${pl.name} to lock in`);
    };
    for (let r = 1; r <= h.players.length; r++) {
      const g = await h.untilTv((x) => x.phase === "rank" && x.round === r);
      const ranker = h.byPid(g.ranker);
      const answer = r % 2 ? [2, 0, 3, 1] : [1, 3, 0, 2];
      await rank(ranker, answer, r);
      await h.untilTv((x) => x.done.includes(ranker.pid));
      h.ok(h.tvg.result === null && h.tvg.me.draft.length === 0, `round ${r}: ${ranker.name} locked in; the TV knows that, not the order`);
      for (const pl of h.players.filter((p) => p !== ranker)) {
        const v = await h.view(pl, (x) => x.phase === "rank" && x.round === r);
        h.ok(v.result === null && v.me.draft.length === 0, `round ${r}: ${pl.name}'s phone doesn't have ${ranker.name}'s order`);
        await rank(pl, pl.name === "Mia" ? answer : [...answer].reverse(), r);
        if (r === 2 && pl === h.players.find((p) => p !== ranker)) await h.midgame();
      }
      const rev = await h.advance((x) => x.phase === "reveal" && x.round === r, "Show the order");
      h.ok(rev.result.answer.join() === answer.join(), `round ${r}: the reveal shows ${ranker.name}'s order`);
      const mia = h.p("Mia");
      if (mia !== ranker) h.ok(rev.result.rows[mia.pid].hits.every(Boolean) && rev.result.best.includes(mia.pid), `round ${r}: Mia matched every spot and is best`);
      for (const pl of h.players.filter((p) => p !== ranker)) {
        const v = await h.view(pl, (x) => x.phase === "reveal" && x.round === r);
        h.ok(v.result.rows[pl.pid].order.join() === (pl.name === "Mia" ? answer : [...answer].reverse()).join(), `round ${r}: ${pl.name}'s phone shows what they guessed`);
      }
      await h.tvTap(r === h.players.length ? "See who won" : "Next round");
    }
    const end = await h.gameOver();
    h.ok(end.standings[0].pid === h.p("Mia").pid, "Mia wins");
  },
};
