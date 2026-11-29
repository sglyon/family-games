// Would You Rather: everyone picks side A; Mia alone calls the majority right every round, so she
// wins with one point a round. Nobody's pick or call reaches the TV before the reveal.
const ROUNDS = 5;
export default {
  id: "wouldyou",
  async play(h) {
    await h.start("Would You Rather", { Questions: ROUNDS, Seconds: "No clock", "Read aloud": "No" });
    for (let r = 1; r <= ROUNDS; r++) {
      const g = await h.untilTv((g) => g.phase === "pick" && g.round === r);
      for (const pl of h.players) {
        if (pl === h.players.at(-1)) {
          await h.untilTv((g) => g.done.length === h.players.length - 1);
          h.ok(h.tvg.phase === "pick" && h.tvg.result === null, `round ${r}: ${h.players.length - 1} in, the TV knows who but not what they picked`);
          if (r === 2) await h.midgame();
        }
        const page = await h.as(pl);
        await page.locator(".wyr-pair.big .wyr-opt.wyr-a").click();
        await page.locator(`.wyr-pair.mid .wyr-opt.wyr-${pl.name === "Mia" ? "a" : "b"}`).click();
        await h.until(() => pl.screen.game.me.call !== null);
      }
      // the last one in reveals it; the TV's button is the fallback for stragglers
      const rev = await h.untilTv((g) => g.phase === "reveal");
      h.ok(rev.result.a.length === h.players.length && rev.result.most === "a", `round ${r}: all ${h.players.length} on side A (${g.a.text})`);
      h.ok(rev.result.right.length === 1 && rev.result.right[0] === h.p("Mia").pid, `round ${r}: only Mia called it`);
      await h.tvTap(r === ROUNDS ? "See who won" : "Next question");
    }
    const end = await h.gameOver();
    h.ok(end.standings[0].pid === h.p("Mia").pid && end.standings[0].score === ROUNDS, `Mia wins with ${ROUNDS}`);
    await h.tv.page.getByText("Mia wins!").waitFor();
    h.ok(true, "TV shows Mia wins!");
  },
};
