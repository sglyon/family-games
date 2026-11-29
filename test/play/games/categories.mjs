// Categories: everyone writes on their own sheet (the guest too, on Sam's phone), sheets stay
// secret until review, matching answers merge and score nothing, the others veto Mia's answer.
const unique = (L, name) => `${L}${name.toLowerCase()}zz`;
export default {
  id: "categories",
  async play(h) {
    await h.start("Categories", { "How many": 4, Clock: "None", Rounds: 1, "Same answers score": "No", "Read aloud": "No" });
    const g = await h.untilTv((g) => g.phase === "write", 12_000);
    const L = g.letter;
    for (const pl of h.players) h.guard(unique(L, pl.name), [pl.name], `${pl.name}'s sheet`, { when: (g) => g.phase === "review" });
    for (const [k, pl] of h.players.entries()) {
      const page = await h.as(pl);
      await page.locator(`#cat${g.round}-0`).fill(`${L}same`);
      await page.locator(`#cat${g.round}-1`).fill(unique(L, pl.name));
      await page.locator(`#cat${g.round}-2`).fill(`Q${k}wrong`);
      await page.locator(`#cat${g.round}-3`).blur();
      await h.until(() => pl.screen.game.me.sheet[1] === unique(L, pl.name), 5000, `${pl.name}'s answer to save`);
      if (pl === h.players[1]) await h.midgame();
      if (pl.name === "Sam") {
        // a half-typed answer on a shared phone must not turn up on the next player's sheet
        await page.locator(`#cat${g.round}-3`).fill(`${L}samhalf`);
        const kit = await h.as(h.p("Kit"));
        const leaked = await kit.locator(`#cat${g.round}-3`).inputValue();
        h.ok(leaked === "", `Kit's sheet starts blank after Sam hands over the phone (saw "${leaked}")`);
        await h.as(pl);
        await page.locator(`#cat${g.round}-3`).fill("");
      }
      if (pl.screen.game.me.sheet[1] !== unique(L, pl.name)) h.fail(`${pl.name}'s sheet lost an answer after the reconnect`);
      await h.tap(pl, "I'm done");
      await h.until(() => pl.screen.game.done.includes(pl.pid) || pl.screen.game.phase !== "write");
    }
    await h.checkScreens();
    const rv = await h.untilTv((g) => g.phase === "review");
    h.ok(rv.groups.length === 1 && rv.groups[0].authors.length === h.players.length && rv.groups[0].points === 0, "the matching answers merged and score nothing");
    await h.tvTap("Next category");
    await h.untilTv((g) => g.review === 1);
    const mine = unique(L, "Mia");
    for (const pl of h.players.filter((p) => p.name !== "Mia")) {
      await h.view(pl, (g) => g.review === 1);
      await h.tap(pl, `Doesn't count: ${mine}`);
      await h.until(() => pl.screen.game.me.vetoed.length === 1, 8000, `${pl.name}'s veto to land`);
    }
    const struck = await h.untilTv((g) => g.groups.find((x) => x.text === mine)?.valid === false);
    h.ok(struck.groups.filter((x) => x.text !== mine).every((x) => x.valid && x.authors.length === 1), "4 vetoes strike Mia's answer; the rest stand");
    await h.tvTap("Next category");
    await h.untilTv((g) => g.review === 2);
    h.ok(h.tvg.groups.every((x) => !x.valid), `answers not starting with ${L} are out`);
    await h.tvTap("Next category");
    await h.untilTv((g) => g.review === 3);
    await h.tvTap("Add up the points");
    const res = await h.untilTv((g) => g.phase === "result");
    h.ok(h.players.every((p) => res.deltas[p.pid] === (p.name === "Mia" ? 0 : 1)), `round points: ${h.players.map((p) => `${p.name} ${res.deltas[p.pid]}`).join(", ")}`);
    await h.tvTap("See who won");
    const end = await h.untilTv((g) => g.phase === "gameOver");
    h.ok(h.players.every((p) => end.scores[p.pid] === (p.name === "Mia" ? 0 : 1)), "final scores match");
    await h.checkScreens();
  },
};
