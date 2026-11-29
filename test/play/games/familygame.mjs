// Who Said It?: everyone answers the prompt in secret (Kit on Sam's phone, and Ava adds Gran, a
// new player without a phone, with her answer in one go). Answers are read without names. Then
// guessers pick an answer and ask who said it: a right guess pulls that player into the guesser's
// family; one wrong guess passes the turn. The last family head standing wins.
const said = (n) => `${n} picked purple pancakes`;
export default {
  id: "familygame",
  async play(h) {
    await h.start("Who Said It?", { Cards: "Categories", "Read answers aloud": "No", "Picture answers": "No" });
    for (const pl of [...h.players]) {
      h.guard(said(pl.name), [pl.name], `${pl.name}'s answer`, { when: (g) => g.phase !== "write" });
      const page = await h.as(pl);
      await page.getByLabel("Your answer", { exact: true }).fill(said(pl.name));
      await page.getByRole("button", { name: /^That's (my|.*'s) answer$/ }).click();
      await h.until(() => pl.screen.game.myAnswer?.text === said(pl.name), 8000, `${pl.name}'s answer`);
      if (pl.name === "Ava") {
        h.guard(said("Gran"), [], "Gran's answer", { when: (g) => g.phase !== "write" });
        await page.getByLabel("Their name").fill("Gran");
        await page.getByLabel("Their answer").fill(said("Gran"));
        await page.getByRole("button", { name: "Add their answer" }).click();
        await h.until(() => pl.screen.state.room.players.some((p) => p.name === "Gran"), 8000, "Gran to join");
        const pid = pl.screen.state.room.players.find((p) => p.name === "Gran").id;
        h.players.push({ name: "Gran", pid, screen: pl.screen, guest: true, carrier: pl });
        await h.untilTv((g) => g.answered.includes(pid));
        h.ok(true, "Ava added Gran (no phone) and her answer in one go");
      }
    }
    await h.checkScreens();
    await h.advance((g) => g.phase === "read", "Read the answers");
    h.ok(h.tvg.answers.length === h.players.length && h.tvg.answers.every((a) => a.by === null), `${h.players.length} answers read out, no names on them`);
    await h.advance((g) => g.phase === "guess", "Start guessing", 30_000);
    const author = (text) => h.players.find((p) => said(p.name) === text);
    let wrongDone = false, turns = 0;
    while (h.tvg.phase !== "roundOver") {
      if (++turns > 30) h.fail("the round never ended");
      const g = await h.untilTv((x) => x.phase === "guess" || x.phase === "roundOver");
      if (g.phase === "roundOver") break;
      const guesser = h.byPid(g.guesser);
      const heads = g.families.map((f) => f.head).filter((x) => x !== guesser.pid);
      const open = g.answers.filter((a) => a.by === null && heads.includes(author(a.text)?.pid));
      let pick = open[0], target = author(pick.text);
      if (!wrongDone && heads.length > 1) { target = h.byPid(heads.find((x) => x !== target.pid)); wrongDone = true; }
      await h.view(guesser, (x) => x.phase === "guess" && x.isGuesser);
      await guesser.screen.page.locator(".fg-answer").filter({ hasText: pick.text }).click();
      await h.until(() => guesser.screen.game.pick === pick.id, 8000, "the pick");
      await guesser.screen.page.getByRole("button", { name: `Ask ${target.name}` }).click();
      const rv = await h.untilTv((x) => x.last && x.turn !== g.turn || x.phase === "roundOver");
      const right = target === author(pick.text);
      h.ok(rv.last.correct === right, `${guesser.name} asks ${target.name} about "${pick.text}": ${right ? "right" : "wrong"}`);
      if (turns === 2) await h.midgame();
      await h.advance((x) => x.phase !== "reveal", "Next", 6000);
    }
    const end = await h.untilTv((x) => x.phase === "roundOver");
    h.ok(end.winner && end.families.length === 1 && end.families[0].members.length + 1 >= h.players.length - 0, `${h.nameOf(end.winner)} wins the round (${JSON.stringify(end.wins)})`);
    await h.checkScreens();
  },
};
