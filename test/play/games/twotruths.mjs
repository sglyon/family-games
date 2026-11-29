// Two Truths and a Lie: everyone writes a set (the guest too), marking the lie. Each set is told:
// only its teller's phone knows which one is the lie until the reveal. Mia always spots the lie,
// everyone else is fooled, and the points follow: +1 per spot, +1 to the teller per voter fooled.
const things = (n) => [`${n} rides a unicycle`, `${n} has a pet snail`, `${n} met a real dragon`];
export default {
  id: "twotruths",
  async play(h) {
    await h.start("Two Truths and a Lie", { "Writing time": "No clock", "Voting time": "No clock", "Read aloud": "No" });
    for (const pl of h.players) {
      if (pl === h.players.at(-1)) {
        await h.untilTv((g) => g.written.length === h.players.length - 1);
        h.ok(h.tvg.phase === "write", "the TV waits for the last set");
        await h.checkScreens();
      }
      h.guard(things(pl.name)[2], [pl.name], `${pl.name}'s statements`, { when: (g) => g.phase !== "write" && g.teller === pl.pid });
      const page = await h.as(pl);
      for (const [k, t] of things(pl.name).entries()) await page.getByLabel(`Thing ${k + 1}`, { exact: true }).fill(t);
      await page.getByRole("button", { name: "Thing 3 is the lie" }).click();
      await h.tap(pl, "Done!");
      await h.until(() => pl.screen.game.me.entry !== null || pl.screen.game.phase !== "write", 8000, `${pl.name}'s set to land`);
    }
    // the last set in starts the telling by itself
    await h.untilTv((g) => g.phase === "vote");
    await h.checkScreens();
    const expect = Object.fromEntries(h.players.map((p) => [p.pid, 0]));
    for (let set = 1; set <= h.players.length; set++) {
      const g = await h.untilTv((g) => g.phase === "vote" && g.told === set);
      const teller = h.byPid(g.teller);
      h.ok(g.lie === null, `set ${set} (${teller.name}): the TV doesn't know the lie`);
      const tv = await h.view(teller, (x) => x.phase === "vote" && x.teller === teller.pid);
      const lie = tv.me.myLie;
      h.ok(tv.statements[lie] === things(teller.name)[2], `${teller.name}'s phone marks the lie`);
      const voters = h.players.filter((p) => p !== teller);
      for (const pl of voters) {
        const v = await h.view(pl, (x) => x.phase === "vote" && x.teller === teller.pid);
        h.ok(v.lie === null && v.me.myLie === null, `set ${set}: ${pl.name}'s phone doesn't know the lie`);
        const pick = pl.name === "Mia" ? lie : (lie + 1) % 3;
        await pl.screen.page.getByRole("radiogroup", { name: "Which one is the lie?" }).getByRole("radio").nth(pick).click();
        await h.until(() => pl.screen.game.me.vote === pick || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
        expect[pl.pid] += pick === lie ? 1 : 0;
        expect[teller.pid] += pick === lie ? 0 : 1;
      }
      if (set === 2) await h.midgame();
      if (h.tvg.phase === "vote") await h.tvTap("Show the lie").catch(() => {});
      const r = await h.untilTv((g) => g.phase === "reveal" && g.told === set);
      h.ok(r.lie === lie && h.players.every((p) => r.scores[p.pid] === expect[p.pid]), `set ${set}: the lie revealed, scores ${h.players.map((p) => `${p.name} ${r.scores[p.pid]}`).join(" ")}`);
      await h.tvTap(set === h.players.length ? "See who won" : "Next set");
    }
    const end = await h.gameOver();
    h.ok(h.players.every((p) => end.scores[p.pid] === expect[p.pid]), "final scores match the votes");
  },
};
