// Who Said It?: everyone answers the prompt in secret (Kit on Sam's phone, and Ava adds Gran, a
// new player without a phone, with her answer in one go). The TV reads the answers three times,
// without names, and then the list is gone. Guessers tap who they're asking; the asked player's
// phone shows their own answer and they say yes or no. A yes pulls them into the guesser's
// family; a no passes the turn. The last family head standing wins.
const caughtOrOver = (text) => (g) => g.phase === "roundOver" || g.answers.some((a) => a.text === text && a.by);
const said = (n) => `${n} picked purple pancakes`;
export default {
  id: "familygame",
  async play(h) {
    await h.start("Who Said It?", { Cards: "Categories", "Read answers aloud": "No", "Picture answers": "No" });
    for (const pl of [...h.players]) {
      // a player's answer reaches the TV (to be read out) and their own phone (for a guest, the phone
      // that carries them), and no other phone
      // until it's caught or the round is over
      h.guard(said(pl.name), [pl.name, ...(pl.carrier ? [pl.carrier.name] : []), "tv"], `${pl.name}'s answer`, { when: caughtOrOver(said(pl.name)) });
      const page = await h.as(pl);
      await page.getByLabel("Your answer", { exact: true }).fill(said(pl.name));
      await page.getByRole("button", { name: /^That's (my|.*'s) answer$/ }).click();
      await h.until(() => pl.screen.game.myAnswer?.text === said(pl.name), 8000, `${pl.name}'s answer`);
      if (pl.name === "Ava") {
        h.guard(said("Gran"), ["Ava", "tv"], "Gran's answer", { when: caughtOrOver(said("Gran")) });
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
    h.ok(h.tvg.answers.length === 0, "the list is gone once guessing starts");
    let wrongDone = false, turns = 0;
    while (h.tvg.phase !== "roundOver") {
      if (++turns > 30) h.fail("the round never ended");
      const g = await h.untilTv((x) => x.phase === "guess" || x.phase === "roundOver");
      if (g.phase === "roundOver") break;
      const guesser = h.byPid(g.guesser);
      const heads = g.families.map((f) => f.head).filter((x) => x !== guesser.pid);
      const target = h.byPid(heads[0]);
      const yes = wrongDone || heads.length === 1;
      wrongDone = true;
      await h.view(guesser, (x) => x.phase === "guess" && x.isGuesser);
      await h.tap(guesser, `Ask ${target.name}`);
      await h.untilTv((x) => x.asking === target.pid, 8000, "the ask");
      // the asked player's phone (Ava's, for Gran) shows their own answer and asks them to say
      const holder = target.guest ? target.carrier : target;
      await h.until(() => holder.screen.game?.askedAnswer?.text === said(target.name), 8000, `${target.name}'s answer on the phone that holds them`);
      await holder.screen.page.getByRole("button", { name: yes ? "Yes, that's mine!" : "Nope" }).click();
      const rv = await h.untilTv((x) => x.last && x.turn !== g.turn || x.phase === "roundOver");
      h.ok(rv.last.correct === yes, `${guesser.name} asks ${target.name}, who says ${yes ? "yes" : "no"}`);
      if (turns === 2) await h.midgame();
      await h.advance((x) => x.phase !== "reveal", "Next", 6000);
    }
    const end = await h.untilTv((x) => x.phase === "roundOver");
    h.ok(end.winner && end.families.length === 1 && end.families[0].members.length + 1 >= h.players.length - 0, `${h.nameOf(end.winner)} wins the round (${JSON.stringify(end.wins)})`);
    await h.checkScreens();
  },
};
