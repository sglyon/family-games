// Story Chain: stories pass from phone to phone a line at a time; each writer sees only the line
// before theirs, and no screen sees a line until the TV reads that story. Then everyone votes for
// the funniest story that isn't theirs.
export default {
  id: "storychain",
  async play(h) {
    await h.start("Story Chain", { "Lines per story": 6, "Writers per story": 3, "Seconds per line": "No clock", "Vote for funniest": "Yes", "Read aloud": "No" });
    const lines = [];
    let rounds = 0;
    while ((await h.untilTv((x) => x)).phase === "write") {
      let wrote = false;
      for (const pl of h.players) {
        const v = await h.view(pl);
        const w = v?.me.writing;
        if (v?.phase !== "write" || !w) continue;
        if (w.line > 1) h.ok(lines.find((l) => l.story === w.story && l.n === w.line - 1)?.text === w.prev, `story ${w.story} line ${w.line}: ${pl.name} sees only the line before`);
        const text = `${pl.name} adds line ${w.line} to tale ${w.story}`;
        lines.push({ story: w.story, n: w.line, text, by: pl.name });
        h.guard(text, [pl.name], `${pl.name}'s line`, {
          fine: (g) => g.me.writing?.prev === text, // the next writer sees it
          when: (g) => g.told.some((t) => t.id === w.story),
        });
        await pl.screen.page.getByLabel("Your line").fill(text);
        await pl.screen.page.getByRole("button", { name: "Pass it on" }).click();
        await h.until(() => pl.screen.game.me.writing?.line !== w.line || pl.screen.game.me.writing?.story !== w.story || pl.screen.game.phase !== "write", 8000, `${pl.name}'s line`);
        wrote = true;
      }
      if (++rounds === 2) { await h.checkScreens(); await h.midgame(); }
      if (!wrote) await h.until(() => h.tvg.phase !== "write" || h.players.some((p) => p.screen.game?.me.writing), 8000, "for someone to hold a story");
      if (rounds > 40) h.fail("stories never finished");
    }
    const stories = [...new Set(lines.map((l) => l.story))];
    h.ok(lines.length === stories.length * 6, `${stories.length} stories of 6 lines written by everyone`);
    for (;;) {
      const g = await h.untilTv((x) => x.phase !== "read" || x.show);
      if (g.phase !== "read") break;
      const told = g.told.find((t) => t.id === g.show.id);
      h.ok(told.lines.map((l) => l.text).join() === lines.filter((l) => l.story === g.show.id).sort((a, b) => a.n - b.n).map((l) => l.text).join(), `the TV reads story ${g.show.id} as written`);
      await h.tvTap(/^(Next story|Vote for the funniest|The end)$/);
      await h.untilTv((x) => x.phase !== "read" || x.show.id !== g.show.id);
    }
    const vote = await h.untilTv((x) => x.phase === "vote");
    for (const pl of h.players.filter((p) => vote.voters.includes(p.pid))) {
      await h.view(pl, (x) => x.phase === "vote");
      await pl.screen.page.locator(".sc-votes button:not([disabled])").first().click();
      await h.until(() => pl.screen.game.me.vote !== null || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
    }
    const end = await h.advance((x) => x.phase === "end", "Count the votes");
    const total = Object.values(end.votes).reduce((a, b) => a + b, 0);
    h.ok(total === vote.voters.length && end.funniest.length >= 1, `votes ${JSON.stringify(end.votes)}, funniest ${end.funniest}`);
    await h.checkScreens();
  },
};
