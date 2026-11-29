// Buzzer Trivia: levels per player (little for the kids), Mia writes a family "who" question,
// everyone locks in, scores follow the reveals. The right answer reaches no screen before the
// reveal, and Mia's question reaches nobody before it is asked.
const QUESTIONS = 5;
const SECRET = "Who snores the loudest";
export default {
  id: "trivia",
  async play(h) {
    await h.start("Buzzer Trivia", { Questions: QUESTIONS, Seconds: 15, Teams: "No" });
    for (const pl of h.players) {
      const page = await h.as(pl);
      await page.getByRole("radiogroup", { name: "Your level" }).getByRole("radio").nth(["Mia", "Kit"].includes(pl.name) ? 0 : 2).click();
      await h.until(() => pl.screen.game.myLevel !== null);
    }
    await h.untilTv((g) => Object.keys(g.playerLevels).length === h.players.length, 8000, "for every level on the TV");
    h.ok(true, "everyone picked a level");
    // Mia writes a family question about Leo
    const mia = h.p("Mia"), page = await h.as(mia);
    await h.tap(mia, "Write a family question");
    await page.getByLabel("Your question").fill(`${SECRET}?`);
    await page.getByRole("radiogroup", { name: "The answer" }).getByRole("radio", { name: /Leo/ }).click();
    await page.getByRole("button", { name: "Add it" }).click();
    await h.until(() => mia.screen.game.myCustom.length === 1);
    h.guard(SECRET, ["Mia"], "Mia's family question", { when: (g) => g.slot?.kind === "family" });
    await h.untilTv((g) => g.customCount === 1, 8000, "for the TV to count the question");
    h.ok(true, "the TV counts one family question, without its text");
    await h.checkScreens();
    await h.tvTap(/^Start · /);

    for (let i = 0; i < QUESTIONS + 1; i++) {
      const q = await h.untilTv((g) => g.phase === "question" && g.idx === i);
      h.ok(q.slot.cards.every((c) => c.correct === null), `Q${i + 1}: the TV doesn't get the answer while it's open`);
      for (const pl of h.players) {
        const g = await h.view(pl, (g) => g.phase === "question" && g.idx === i);
        if (!g.canAnswer) continue;
        h.ok(g.slot.cards.every((c) => c.correct === null), `Q${i + 1}: ${pl.name}'s phone doesn't get the answer`);
        await pl.screen.page.locator(".pad .ans").nth(i % g.slot.cards[0].choices.length).click();
        await h.until(() => pl.screen.game.myAnswer !== null);
      }
      if (i === 1) await h.midgame();
      if (h.tvg.phase === "question") await h.tvTap("Stop the clock").catch(() => {});
      const rev = await h.untilTv((g) => g.phase === "reveal");
      for (const [pid, o] of Object.entries(rev.outcomes)) {
        const card = rev.slot.cards.find((c) => c.tiers.includes(rev.playerLevels[pid])) ?? rev.slot.cards[0];
        h.ok(o.correct === (o.choice === card.correct) && (o.points > 0) === o.correct, `Q${i + 1}: ${h.nameOf(pid)} picked ${o.choice}, answer ${card.correct}, +${o.points}`);
      }
      await h.tvTap(i + 1 >= rev.total ? "Final scores" : "Next question");
      if (i + 1 >= rev.total) break;
    }
    const end = await h.gameOver((g) => g.phase === "final");
    h.ok(end.standings.length === h.players.length, "every player has a final score");
  },
};
