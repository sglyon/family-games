// Secret Location: every agent's phone gets the place and a role; the spy's gets neither, and the
// TV never gets a card. Round 1 an agent calls a vote on the spy, round 2 the spy names the place,
// round 3 time runs out and the last vote finds the spy.
const ROUNDS = 3;
// a two-tap button reads "Tap again!" between the taps, so match either
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = (page, scope, name) => page.locator(`${scope} button`).filter({ has: page.locator(".nm", { hasText: new RegExp(`^(${esc(name)}|Tap again!)$`) }) });
// the grid on screen, not the folded "Call a vote" one: a slow phone can still be drawing the
// screen when the locator resolves, and a button inside a closed <details> never becomes visible
const OPEN_GRID = ".sl-pick:not(details .sl-pick)";
export default {
  id: "secretloc",
  async play(h) {
    await h.start("Secret Location", { Places: "Around town", Minutes: 4, Spies: "Auto", Rounds: ROUNDS });
    for (let r = 1; r <= ROUNDS; r++) {
      await h.untilTv((x) => x.phase === "peek" && x.round === r);
      const cards = {};
      for (const pl of h.players) cards[pl.pid] = (await h.view(pl, (x) => x.round === r && x.me.card)).me.card;
      const spies = h.players.filter((p) => cards[p.pid].kind === "spy");
      const agents = h.players.filter((p) => cards[p.pid].kind === "agent");
      const place = cards[agents[0].pid].place;
      h.ok(spies.length === h.tvg.spyCount && agents.every((p) => cards[p.pid].place.id === place.id), `round ${r}: ${spies.map((p) => p.name).join(", ")} spy; the rest are at ${place.name}`);
      h.ok(h.tvg.me.card === null && h.tvg.reveal === null && !JSON.stringify(h.tvg).includes('"role"'), `round ${r}: the TV has no card and no roles`);
      h.ok(spies.every((p) => !JSON.stringify(cards[p.pid]).includes(place.name)), `round ${r}: the spy's card doesn't name the place`);
      // a role is known only to agents holding that same role
      for (const role of new Set(agents.map((p) => cards[p.pid].role.name)))
        h.guard(role, agents.filter((p) => cards[p.pid].role.name === role).map((p) => p.name), `the ${role} role`, { when: (x) => x.reveal !== null });
      for (const pl of h.players) await h.tap(pl, "I've seen it");
      await h.advance((x) => x.phase === "ask", "Start questions");
      h.ok(agents.some((p) => p.pid === h.tvg.asker), `round ${r}: an agent asks first`);
      for (let q = 0; q < 3; q++) {
        const asker = h.byPid(h.tvg.asker), asked = h.tvg.asked;
        const to = h.players.find((p) => p !== asker && p.pid !== h.tvg.lastAsker);
        const page = await h.as(asker);
        await h.view(asker, (x) => x.phase === "ask" && x.asker === asker.pid);
        await pick(page, OPEN_GRID, to.name).click();
        await h.untilTv((x) => x.asked > asked, 8000, `${asker.name}'s question`);
        if (r === 2 && q === 0) await h.midgame();
      }
      h.ok(h.tvg.asked === 3, `round ${r}: three questions, the turn passing each time`);
      const spy = spies[0];
      if (r === 1) {
        const by = agents[0];
        const page = await h.as(by);
        await page.getByText("🫵 Call a vote").click();
        const b = pick(page, ".sl-more", spy.name);
        await b.click();
        await b.click();
        await h.untilTv((x) => x.phase === "accuse", 8000, "the accusation");
        for (const pl of h.players) {
          if (pl === by || pl === spy) continue;
          await h.view(pl, (x) => x.phase === "accuse");
          await h.tap(pl, "👍 Yes");
        }
        const rv = await h.advance((x) => x.phase === "reveal", "Count the votes");
        h.ok(rv.reveal.outcome.how === "caught" && rv.reveal.deltas[by.pid] > 0, `round 1: ${by.name} called it and ${spy.name} is caught`);
      } else if (r === 2) {
        const page = await h.as(spy);
        await page.getByText("🕵️ I know the place!").click();
        const b = pick(page, ".sl-guess", place.name);
        await b.click();
        await b.click();
        const rv = await h.untilTv((x) => x.phase === "reveal", 8000, "the spy's guess");
        h.ok(rv.reveal.outcome.how === "guessed" && rv.reveal.deltas[spy.pid] > 0, `round 2: ${spy.name} named ${place.name}`);
      } else {
        await h.tvTap("Vote now");
        await h.untilTv((x) => x.phase === "lastVote");
        for (const pl of h.players) {
          const target = pl === spy ? agents[0] : spy;
          const page = await h.as(pl);
          await h.view(pl, (x) => x.phase === "lastVote");
          await pick(page, OPEN_GRID, target.name).click();
          await h.until(() => pl.screen.game.me.lastVote === target.pid || pl.screen.game.phase !== "lastVote", 8000, `${pl.name}'s vote`);
        }
        const rv = await h.advance((x) => x.phase === "reveal", "Count the votes");
        h.ok(rv.reveal.outcome.how === "caught", `round 3: the last vote finds ${spy.name}`);
      }
      h.ok(h.tvg.reveal.place.id === place.id && h.tvg.reveal.spies.includes(spy.pid), `round ${r}: the reveal shows ${place.name} and the spy`);
      h.revealAll();
      await h.tvTap(r === ROUNDS ? "See who won" : "Next round");
    }
    const end = await h.gameOver();
    const total = Object.values(end.scores).reduce((a, b) => a + b, 0);
    h.ok(total > 0 && Object.keys(end.scores).length === h.players.length, `scores for all ${h.players.length}, ${total} points in all`);
  },
};
