// Hot or Cold: everyone types a number on the keypad and locks it in. Until the answer is out no
// screen learns anyone else's number. Scores are the sum of each round's points.
const ROUNDS = 5;
export default {
  id: "hotcold",
  async play(h) {
    await h.start("Hot or Cold", { Questions: ROUNDS, Seconds: "No clock", Scoring: "Closest wins", "Show a range": "Yes", "Read aloud": "No" });
    const totals = Object.fromEntries(h.players.map((p) => [p.pid, 0]));
    for (let r = 1; r <= ROUNDS; r++) {
      const g = await h.untilTv((g) => g.phase === "guess" && g.round === r);
      for (const [k, pl] of h.players.entries()) {
        const guess = String(Math.max(1, Math.round((g.top * (k + 1)) / (h.players.length + 1))));
        const page = await h.as(pl);
        await h.view(pl, (x) => x.phase === "guess" && x.round === r);
        for (const d of guess) await page.locator(".hc-pad").getByRole("button", { name: d, exact: true }).click();
        await page.getByRole("button", { name: "Lock it in" }).click();
        await h.until(() => pl.screen.game.me.guess === Number(guess) || pl.screen.game.phase !== "guess", 8000, `${pl.name}'s guess`);
        if (k === h.players.length - 2) {
          await h.untilTv((x) => x.guessed.length === k + 1);
          const others = h.phones.filter((s) => s !== pl.screen).map((s) => s.game);
          h.ok(h.tvg.result === null && !JSON.stringify(h.tvg).includes(`"guess":${guess}`) && others.every((o) => o.me.guess !== Number(guess) || o === pl.screen.game),
            `round ${r}: ${k + 1} guessed; the TV and other phones see who, not what`);
          if (r === 2) await h.midgame();
        }
      }
      if (h.tvg.phase === "guess") await h.tvTap("Show the answer").catch(() => {});
      const rev = await h.untilTv((x) => x.phase === "reveal" && x.round === r);
      for (const row of rev.result.rows) totals[row.pid] += row.points;
      h.ok(rev.result.rows.length === h.players.length && h.players.every((p) => rev.scores[p.pid] === totals[p.pid]),
        `round ${r}: answer ${rev.result.answer}, guesses ${rev.result.rows.map((x) => `${h.nameOf(x.pid)} ${x.guess} ${x.heat}`).join(", ")}`);
      await h.tvTap(r === ROUNDS ? "See who won" : "Next question");
    }
    const end = await h.gameOver();
    h.ok(end.standings.every((s) => s.score === totals[s.pid]), "final scores add up");
  },
};
