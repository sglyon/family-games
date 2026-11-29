// Doodle Relay: everyone picks (or writes) a starter, then sketchbooks pass along the crew: draw
// the words, guess the drawing, draw the guess... Words travel only to the next phone in the book
// until the sketchbooks are shown on the TV. On Sam's phone, Sam's half-drawn sketch must not
// turn up on Kit's pad when the phone is handed over.
const draw = async (page, k) => {
  const box = await page.locator(".doodle-pad-sheet").boundingBox();
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  await page.mouse.move(...at(0.2, 0.2 + 0.1 * (k % 5)));
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(...at(0.2 + i * 0.1, 0.3 + 0.05 * i), { steps: 2 });
  await page.mouse.up();
};
const pad = (page) => page.getByRole("button", { name: "Done!" });
export default {
  id: "doodle",
  async play(h) {
    await h.start("Doodle Relay", { Timer: "No timer", "Pages per book": 4, Cards: "Simple" });
    const OWN = "A cat on the moon";
    h.guard(OWN, ["Mia"], "Mia's starter", { fine: (x) => x.task?.words?.text === OWN, when: (x) => x.phase === "reveal" || x.phase === "over" });
    for (const pl of h.players) {
      const page = await h.as(pl);
      if (pl.name === "Mia") {
        await page.getByLabel("Write your own thing to draw").fill(OWN);
        await page.getByRole("button", { name: "Use mine" }).click();
      } else await page.locator(".choices .choice").nth(h.players.indexOf(pl) % 3).click();
      await h.until(() => pl.screen.game.picked || pl.screen.game.phase !== "pick", 8000, `${pl.name}'s pick`);
    }
    let step = -1, sharedChecked = false;
    for (;;) {
      const g = await h.untilTv((x) => x.phase !== "play" || x.step > step, 20_000, "for the next step");
      if (g.phase !== "play") break;
      step = g.step;
      for (const pl of h.players) {
        const v = await h.view(pl, (x) => (x.phase === "play" && x.step >= step) || x.phase === "reveal" || x.phase === "over");
        if (v.phase !== "play" || !v.task || v.step !== step) continue;
        const page = pl.screen.page;
        if (v.task.kind === "sketch") {
          await draw(page, h.players.indexOf(pl));
          if (pl.name === "Sam" && !sharedChecked) {
            const kit = h.p("Kit");
            const kv = await h.view(kit, (x) => x.step === step);
            if (kv.task?.kind === "sketch") {
              sharedChecked = true;
              h.ok(await pad(kit.screen.page).isDisabled(), "Kit's pad starts blank after Sam hands over the phone mid-drawing");
              await h.as(pl);
              h.ok(await pad(page).isEnabled(), "Sam's half-drawn sketch is still there when the phone comes back");
            }
          }
          await pad(page).click();
        } else {
          const guess = `${pl.name} guesses ${step}`;
          h.guard(guess, [pl.name], `${pl.name}'s guess`, { fine: (x) => x.task?.words?.text === guess, when: (x) => x.phase === "reveal" || x.phase === "over" });
          await page.getByLabel("Your guess").fill(guess);
          await page.getByRole("button", { name: "Send", exact: true }).click();
        }
        await h.until(() => pl.screen.seat !== pl.pid || !pl.screen.game.task || pl.screen.game.step !== step, 8000, `${pl.name} to hand in`);
      }
      if (step === 1) { await h.checkScreens(); await h.midgame(); }
    }
    const rv = await h.untilTv((x) => x.phase === "reveal");
    h.ok(rv.bookCount >= 1, `${rv.bookCount} sketchbooks to show`);
    for (let i = 0; i < 40 && h.tvg.phase === "reveal"; i++) {
      const before = JSON.stringify([h.tvg.bookIndex, h.tvg.book.shown]);
      await h.tv.page.locator(".tv-foot .btn.go").click();
      await h.untilTv((x) => x.phase !== "reveal" || JSON.stringify([x.bookIndex, x.book.shown]) !== before);
    }
    const end = await h.untilTv((x) => x.phase === "over");
    h.ok(end.books.length === rv.bookCount && end.books.some((b) => b.starter.text === OWN), `the end: ${end.books.map((b) => `${b.starter.text} → ${b.ending?.text ?? "(drawing)"}`).join("; ")}`);
    await h.checkScreens();
  },
};
