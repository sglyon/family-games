// Family Bingo (numbers, 5×5, a line wins, the TV calls on a tap): every phone dots each called
// square by hand, Sam's phone also holds Kit's card with Auto dots on, and whoever gets a line
// shouts BINGO!. The TV holds no cards; nobody can dot a square that hasn't been called.
const ROUNDS = 2;
export default {
  id: "bingo",
  async play(h) {
    await h.start("Family Bingo", { Cards: "🔢 Numbers", "Card size": "5×5", "To win": "Line", Rounds: ROUNDS, Calls: "By tap", "Auto dots for all": "No", "Read aloud": "No" });
    const carriers = [...new Set(h.players.map((p) => p.screen))];
    // a "Call next" tap can land while a BINGO! is being checked; the game says so and waits
    h.allowRefusal(/Checking a BINGO/);
    const cardSel = (page, pid) => page.locator(`.bgo-card[aria-label="${h.nameOf(pid)} card"]`);
    for (let r = 1; r <= ROUNDS; r++) {
      await h.untilTv((x) => x.phase === "ready" && x.round === r, 15_000);
      h.ok(h.tvg.cards.length === 0 && h.tvg.playing === h.players.length, `round ${r}: ${h.tvg.playing} cards dealt, none on the TV`);
      for (const sc of carriers) {
        const want = h.players.filter((p) => p.screen === sc).map((p) => p.pid).sort().join();
        await h.until(() => sc.game?.round === r && sc.game.cards.length > 0);
        h.ok(sc.game.cards.map((c) => c.pid).sort().join() === want, `round ${r}: ${sc.label}'s phone holds ${sc.game.cards.map((c) => h.nameOf(c.pid)).join(" and ")}'s card${sc.game.cards.length > 1 ? "s" : ""}`);
      }
      const kit = h.p("Kit");
      await cardSel(kit.screen.page, kit.pid).getByRole("switch", { name: "Auto dots" }).click();
      await h.until(() => kit.screen.game.cards.find((c) => c.pid === kit.pid)?.auto, 8000, "Kit's auto dots");
      await h.tvTap("Call next");
      await h.untilTv((x) => x.phase === "calling" && x.calls.length === 1);
      if (r === 1) {
        // a square that hasn't been called can't be dotted (the button refuses on the server)
        h.allowRefusal(/Not called yet/);
        const mia = h.p("Mia"), c = (await h.view(mia, (x) => x.calls.length === 1)).cards[0];
        const i = c.cells.findIndex((k) => k !== -1 && !h.tvg.calls.includes(k));
        await cardSel(mia.screen.page, mia.pid).locator(".bgo-grid > *").nth(i).click();
        await h.until(() => mia.screen.errors.some((e) => /Not called yet/.test(e)), 8000, "the refusal");
        h.ok(!mia.screen.game.cards[0].daubed[i], "Mia can't dot a square that hasn't been called");
      }
      let midgame = false;
      while (h.tvg.phase === "calling") {
        const n = h.tvg.calls.length, called = new Set(h.tvg.calls);
        for (const sc of carriers) {
          await h.until(() => sc.game.calls.length >= n || sc.game.phase !== "calling");
          for (const c of sc.game.cards) {
            if (c.auto || c.claimed) continue;
            for (const [i, k] of c.cells.entries()) {
              if (k === -1 || !called.has(k) || c.daubed[i]) continue;
              await cardSel(sc.page, c.pid).locator(".bgo-grid > *").nth(i).click();
              await h.until(() => sc.game.phase !== "calling" || sc.game.cards.find((x) => x.pid === c.pid)?.daubed[i], 8000, `${h.nameOf(c.pid)}'s dot`);
            }
          }
          for (const c of sc.game.cards) if (c.ready && !c.claimed && sc.game.phase !== "roundOver") await cardSel(sc.page, c.pid).getByRole("button", { name: "BINGO!" }).click({ force: true }); // it pulses when lit
        }
        if (h.tvg.phase !== "calling") break;
        if (!midgame && r === 1 && n === 6) { midgame = true; await h.midgame(); continue; }
        if (h.tvg.winners.length) { await h.untilTv((x) => x.phase !== "calling", 10_000, "the BINGO"); break; }
        // someone's BINGO can end the round just as the TV taps: the button is gone then
        await h.tv.page.getByRole("button", { name: "Call next", exact: true }).click({ timeout: 4000 }).catch((e) => { if (h.tvg.phase === "calling") throw e; });
        await h.untilTv((x) => x.phase !== "calling" || x.calls.length > n);
      }
      const won = await h.untilTv((x) => x.phase === "roundOver" || x.phase === "gameOver", 15_000, "the round to end");
      const called = new Set([...won.calls, -1]);
      const w = won.wins[0];
      h.ok(w && w.line.length === 5 && w.line.every((i) => called.has(w.cells[i])), `round ${r}: BINGO for ${won.wins.map((x) => h.nameOf(x.pid)).join(", ")} after ${won.calls.length} calls, a line of called squares`);
      // a "Call next" tap racing the BINGO can land on the Rules button as the TV's bar redraws
      if (await h.tv.page.locator(".rules-scrim").count()) await h.tv.page.locator(".scrim-bg").click({ position: { x: 5, y: 5 } });
      if (won.phase === "roundOver") await h.advance((x) => x.round > r || x.phase === "gameOver", "Next round");
    }
    const end = await h.gameOver();
    h.ok(end.standings.reduce((a, x) => a + x.score, 0) === end.history.reduce((a, x) => a + x.winners.length, 0), "round wins add up");
  },
};
