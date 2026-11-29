// Fictionary: writers make up meanings (Kit, a guest, taps a ready-made one when offered), fakes
// stay secret while writing, the ballot hides who wrote what, the real meaning arrives only with
// the reveal, and scores follow the rules: +2 for finding the real one, +1 per player you fooled.
const WORDS = 3;
const fake = (n, r) => `${n} says it is a sneaky sock number ${r}`;
export default {
  id: "fictionary",
  async play(h) {
    await h.start("Fictionary", { Words: "Mix", "Words to play": WORDS, "Seconds to write": "No clock", "Read aloud": "No" });
    const totals = Object.fromEntries(h.players.map((p) => [p.pid, 0]));
    for (let r = 1; r <= WORDS; r++) {
      const g = await h.untilTv((g) => g.phase === "write" && g.round === r);
      const writers = h.players.filter((p) => g.writers.includes(p.pid));
      for (const pl of writers) {
        const v = await h.view(pl, (x) => x.phase === "write" && x.round === r);
        const page = pl.screen.page;
        if (pl.name === "Kit" && v.me.boxFakes.length) {
          await page.locator(".fic-pick").first().click();
        } else {
          h.guard(fake(pl.name, r), [pl.name], `${pl.name}'s fake`, { when: (x) => x.phase !== "write" });
          await page.getByLabel("Your made-up meaning").fill(fake(pl.name, r));
          await page.getByRole("button", { name: "That's my fake" }).click();
        }
        await h.until(() => pl.screen.game.me.fake !== null || pl.screen.game.phase !== "write", 8000, `${pl.name}'s fake`);
        if (pl === writers.at(-2)) await h.checkScreens();
        if (r === 2 && pl === writers[0]) await h.midgame();
      }
      const vote = await h.advance((x) => x.phase === "vote" && x.round === r, "Time's up");
      h.ok(vote.reveal === null && !JSON.stringify(vote).includes('"authors"'), `word ${r} (${g.word.word}): ${vote.ballot.length} meanings on the ballot, nobody's name on them`);
      for (const pl of h.players) {
        const v = await h.view(pl, (x) => x.phase === "vote" && x.round === r);
        h.ok(v.reveal === null, `word ${r}: ${pl.name}'s phone doesn't get the real meaning early`);
        if (!v.me.canVote) continue;
        const choices = pl.screen.page.locator(".fic-votes button:not([disabled])");
        await choices.first().waitFor({ timeout: 8000 }); // the ballot can paint a beat after the frame
        await choices.nth(h.players.indexOf(pl) % (await choices.count())).click();
        await h.until(() => pl.screen.game.me.vote !== null || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
      }
      const rev = await h.advance((x) => x.phase === "reveal" && x.round === r, "Count the votes");
      const d = Object.fromEntries(h.players.map((p) => [p.pid, 0]));
      for (const l of rev.reveal.lines)
        for (const v of l.voters) {
          if (l.source === "real") d[v] += 2;
          else for (const a of l.authors) if (a !== v) d[a] += 1;
        }
      for (const p of rev.reveal.knew) d[p] += 3;
      for (const p of h.players) totals[p.pid] += d[p.pid];
      h.ok(h.players.every((p) => (rev.reveal.deltas[p.pid] ?? 0) === d[p.pid]), `word ${r}: points follow the votes (${h.players.map((p) => `${p.name} +${d[p.pid]}`).join(" ")})`);
      await h.tvTap(r === WORDS ? "See who won" : "Next word");
    }
    const end = await h.gameOver();
    h.ok(end.standings.every((s) => s.score === totals[s.pid]), "final scores add up");
  },
};
