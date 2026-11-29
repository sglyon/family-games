// Twenty Questions (2 teams): the answerer picks a secret card on their phone; only that phone
// knows it until the reveal. Questions are asked out loud; the answerer taps Yes / No / Sort of,
// then "They got it!", and the asking team scores. Each team answers once.
export default {
  id: "twentyq",
  async play(h) {
    await h.start("Twenty Questions", { Questions: 10, Clock: "Off", "Rounds each team": 1, Things: /Mix$/, "Say the category": "Yes", "Write your own": "No", "Read answers aloud": "No" }, { teams: 2 });
    for (let round = 1; ; round++) {
      const g = await h.untilTv((x) => x.phase === "pick" || x.phase === "gameOver");
      if (g.phase === "gameOver") break;
      const ans = h.byPid(g.answerer);
      const v = await h.view(ans, (x) => x.phase === "pick" && x.isAnswerer);
      const pick = v.choices[0];
      h.guard(pick.word, [ans.name], `${ans.name}'s secret`, { when: (x) => x.phase === "reveal" });
      for (const c of v.choices.slice(1)) h.guard(c.word, [ans.name], `${ans.name}'s other cards`, { when: (x) => x.phase === "reveal" });
      await ans.screen.page.getByRole("group", { name: "Pick your secret" }).getByRole("button", { name: pick.word, exact: true }).click();
      const a = await h.untilTv((x) => x.phase === "ask");
      h.ok(a.secret === null, `round ${round}: ${ans.name} picked; the TV has no secret`);
      await h.checkScreens();
      const before = [...a.totals];
      for (const [k, answer] of ["Yes", "No", /Sort of/].entries()) {
        await h.tap(ans, answer);
        await h.untilTv((x) => x.asked.length === k + 1);
        if (round === 1 && k === 0) await h.midgame({ reload: h.players.find((p) => p !== ans && !p.guest) });
      }
      const asking = h.tvg.askingTeam;
      await h.tap(ans, "They got it!");
      const r = await h.untilTv((x) => x.phase === "reveal");
      h.revealAll();
      h.ok(r.secret?.word === pick.word && r.outcome.kind === "guessed" && r.totals[asking] === before[asking] + r.outcome.points && r.outcome.points > 0,
        `round ${round}: "${pick.word}" guessed in 4 by team ${asking}, +${r.outcome.points}`);
      await h.tvTap(/^(Next round|See who won)$/);
      await h.untilTv((x) => x.phase !== "reveal");
    }
    const end = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(end.winners.length >= 1 && end.totals.length === 2, `totals ${end.totals.join(" : ")}, winners ${end.winners}`);
    await h.checkScreens();
  },
};
