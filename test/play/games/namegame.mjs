// The Name Game (2 teams, 3 rounds): everyone drops two names in the hat (Kit taps "Surprise me").
// On a turn only the giver's phone shows the card; the TV and everyone else see just the count.
// The giver taps "Got it!" through the hat (with one Skip and one Oops on the way).
const ROUNDS = 3;
export default {
  id: "namegame",
  async play(h) {
    await h.start("The Name Game", { "Names each": 2, Seconds: 60, Skips: "Yes", "Picture cards only": "No" }, { teams: 2 });
    for (const pl of h.players) {
      const page = await h.as(pl);
      for (const k of [1, 2]) {
        if (pl.name === "Kit") await h.tap(pl, "Surprise me");
        else {
          const name = `${pl.name} Hatname ${k}`;
          h.guard(name, [pl.name], `${pl.name}'s name in the hat`, { when: (g) => g.phase !== "submit" });
          await page.getByLabel("A name for the hat").fill(name);
          await page.getByRole("button", { name: "Into the hat" }).click();
        }
        await h.until(() => pl.screen.game.myCards.length === k, 8000, `${pl.name}'s card ${k}`);
      }
    }
    await h.untilTv((g) => g.totalCards === h.players.length * 2);
    await h.checkScreens();
    await h.tvTap("Start playing");
    let tested = false;
    for (let round = 0; round < ROUNDS; round++) {
      const before = [...(h.tvg.totals ?? [0, 0])];
      for (;;) {
        const g = await h.untilTv((x) => ["ready", "turnEnd", "roundEnd", "gameOver"].includes(x.phase), 90_000, "for the next turn");
        if (g.phase === "roundEnd" || g.phase === "gameOver") break;
        if (g.phase === "turnEnd") { await h.tvTap("Next player"); await h.untilTv((x) => x.phase !== "turnEnd"); continue; }
        const giver = h.byPid(g.giver);
        await h.view(giver, (x) => x.isGiver && x.phase === "ready");
        await h.tap(giver, "Start");
        await h.untilTv((x) => x.phase === "turn");
        await h.view(giver, (x) => x.phase === "turn");
        for (;;) {
          const v = await h.view(giver, (x) => x.phase !== "turn" || (x.card && x.turnGotCount === h.tvg.turnGotCount));
          if (v.phase !== "turn" || h.tvg.phase !== "turn") break;
          h.ok(h.tvg.card === null && h.players.every((p) => p.screen === giver.screen || !p.screen.game.card), `round ${round + 1}: "${v.card.text}" only on ${giver.name}'s phone`);
          const n = h.tvg.turnGotCount;
          if (!tested && n === 1) {
            await h.tap(giver, "Skip");
            await h.until(() => giver.screen.game.card?.id !== v.card.id, 8000, "the skip");
            await h.tap(giver, "Oops");
            await h.untilTv((x) => x.turnGotCount === 0);
            h.ok(true, "Skip shows another card; Oops puts the last one back");
            tested = true;
            await h.midgame({ reload: h.players.find((p) => p.screen !== giver.screen) });
            continue;
          }
          await h.tap(giver, "Got it!");
          await h.untilTv((x) => x.phase !== "turn" || x.turnGotCount === n + 1);
        }
      }
      const r = await h.untilTv((x) => x.phase === "roundEnd" || x.phase === "gameOver");
      const gained = r.totals.map((t, i) => t - before[i]).reduce((a, b) => a + b, 0);
      h.ok(gained === h.players.length * 2, `round ${round + 1} (${r.rounds[round].name}): all ${gained} names got`);
      if (r.phase === "roundEnd") {
        await h.tvTap(`Start round ${round + 2}`);
        await h.untilTv((x) => x.phase !== "roundEnd");
      }
    }
    const end = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(end.totals.reduce((a, b) => a + b, 0) === ROUNDS * h.players.length * 2, `final totals ${end.totals.join(" : ")}`);
    await h.checkScreens();
  },
};
