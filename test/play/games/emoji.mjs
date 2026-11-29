// Emoji Riddles, write-your-own: everyone (Kit too) writes a riddle. Each answer is secret to its
// writer until that riddle's reveal. Mia types the answer, Leo asks for the four choices and
// picks it, the rest guess wrong; the points follow (typed beats choices, the writer scores).
const RIDDLES = [["🌧️🎀", "rainbow"], ["🐍🪜", "snakes and ladders"], ["🦷🧚", "tooth fairy"], ["🔥🐶", "hot dog"], ["🌙🚶", "moonwalk"], ["🐝🐝", "two bees"]];
export default {
  id: "emoji",
  async play(h) {
    await h.start("Emoji Riddles", { Riddles: "Kids", "How many": 5, Seconds: "No clock", Hints: "None", "Write your own first": "Yes", "Read aloud": "No" });
    const answers = {};
    for (const [k, pl] of h.players.entries()) {
      const [emoji, answer] = RIDDLES[k];
      answers[emoji] = { answer, writer: pl };
      h.guard(answer, [pl.name], `${pl.name}'s riddle answer`, {
        when: (g) => g.phase === "reveal" && g.riddle?.emoji === emoji,
        // asking for the four choices shows it among them; a writer's ideas can name it by chance
        fine: (g) => [...(g.me.choices ?? []), ...(g.me.ideas ?? [])].some((c) => c.toLowerCase() === answer.toLowerCase()),
      });
      const page = await h.as(pl);
      await page.getByLabel("Your emoji riddle").fill(emoji);
      await page.getByLabel("The answer", { exact: true }).fill(answer);
      await page.getByRole("radiogroup", { name: "Kind of answer" }).getByRole("radio").last().click();
      await h.tap(pl, "Send my riddle");
      await h.until(() => pl.screen.game.me.wrote !== null || pl.screen.game.phase !== "write", 8000, `${pl.name}'s riddle`);
    }
    await h.checkScreens();
    const g0 = await h.advance((g) => g.phase === "guess", "Start guessing");
    h.ok(g0.total >= h.players.length, `${g0.total} riddles, ${h.players.length} of them ours`);
    const totals = Object.fromEntries(h.players.map((p) => [p.pid, 0]));
    for (let r = 1; r <= g0.total; r++) {
      const g = await h.untilTv((x) => x.phase === "guess" && x.round === r);
      const own = answers[g.riddle.emoji];
      h.ok(g.result === null, `riddle ${r} ${g.riddle.emoji}: the TV doesn't have the answer`);
      for (const pl of h.players) {
        const v = await h.view(pl, (x) => x.phase === "guess" && x.round === r);
        if (v.me.mine || !v.me.seated) continue;
        const page = pl.screen.page;
        if (own && pl.name === "Leo") {
          await h.tap(pl, /^Pick from 4 instead/);
          await h.until(() => pl.screen.game.me.choices, 8000, "the choices");
          await page.locator(".er-choices").getByRole("button", { name: own.answer, exact: true }).click();
        } else {
          await page.getByLabel("Your guess").fill(own && pl.name === "Mia" ? own.answer.toUpperCase() : `nope ${pl.name}`);
          await page.getByRole("button", { name: "Guess", exact: true }).click();
          await h.until(() => pl.screen.game.me.outcome || pl.screen.game.me.tries.length || pl.screen.game.phase !== "guess", 8000, `${pl.name}'s guess`);
        }
        if (r === 2 && pl.name === "Ava") await h.midgame();
      }
      const rev = await h.advance((x) => x.phase === "reveal" && x.round === r, "Show the answer");
      for (const row of rev.result.rows) totals[row.pid] += row.points;
      if (rev.result.writer) totals[rev.result.writer.pid] += rev.result.writer.points;
      if (own) {
        h.ok(rev.result.answer.toLowerCase() === own.answer && rev.result.writer?.pid === own.writer.pid, `riddle ${r}: ${own.writer.name}'s "${own.answer}" revealed`);
        const by = (n) => rev.result.rows.find((x) => x.pid === h.p(n).pid);
        if (own.writer.name !== "Mia") h.ok(by("Mia")?.via === "typed" && by("Mia").place === 1, `riddle ${r}: Mia typed it first`);
        if (own.writer.name !== "Leo") h.ok(by("Leo")?.via === "choice" && by("Leo").points < (by("Mia")?.points ?? 99), `riddle ${r}: Leo's pick from 4 scores less`);
      }
      h.ok(h.players.every((p) => (rev.scores[p.pid] ?? 0) === totals[p.pid]), `riddle ${r}: scores add up`);
      await h.tvTap(r === g0.total ? "See who won" : "Next riddle");
    }
    await h.gameOver();
  },
};
