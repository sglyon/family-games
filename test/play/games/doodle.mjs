// Doodle Relay: everyone picks (or writes) a starter, then sketchbooks pass along: draw
// the words, guess the drawing, draw the guess... Words travel only to the next phone in the book
// until the sketchbooks are shown on the TV. On Sam's phone, Sam's half-drawn sketch must not
// turn up on Kit's pad when the phone is handed over.
// Strokes go in as touch pointer events on the canvas, like a finger on a phone. (WebKit with touch
// emulation sends no pointer events for page.mouse, so the pad stayed blank there.)
const draw = (page, k) => page.locator(".doodle-pad-canvas").evaluate((c, k) => {
  const r = c.getBoundingClientRect();
  const fire = (type, fx, fy) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "touch", isPrimary: true, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
  fire("pointerdown", 0.2, 0.2 + 0.1 * (k % 5));
  for (let i = 1; i <= 12; i++) fire("pointermove", 0.2 + i * 0.05, 0.3 + 0.025 * i);
  fire("pointerup", 0.8, 0.6);
}, k);
const pad = (page) => page.getByRole("button", { name: "Done!" });
export default {
  id: "doodle",
  async play(h) {
    await h.start("Doodle Relay", { Timer: "No timer", "Pages per book": 8, Cards: "Simple", Passing: "Mixed up" });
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
    // the TV can still be on the pick screen for a beat after the last pick lands
    await h.untilTv((x) => x.phase !== "pick", 12_000, "for drawing to start");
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
          if (pl.name === "Mia") {
            await page.getByRole("radio", { name: "Blue paper" }).click(); // after drawing: the strokes must survive it
            h.ok(await pad(page).isEnabled(), "changing the paper keeps the drawing");
          }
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
          const send = page.getByRole("button", { name: "Send", exact: true });
          const box = await send.boundingBox(), wide = page.viewportSize().width;
          if (box.x + box.width > wide) h.ok(false, `Send fits ${pl.name}'s ${wide}px phone (ends at ${Math.round(box.x + box.width)})`);
          await send.click();
        }
        await h.until(() => pl.screen.seat !== pl.pid || !pl.screen.game.task || pl.screen.game.step !== step, 8000, `${pl.name} to hand in`);
      }
      if (step === 1) { await h.checkScreens(); await h.midgame(); }
    }
    const rv = await h.untilTv((x) => x.phase === "reveal");
    h.ok(rv.book.total === 8, `the first sketchbook has the 8 pages picked (${rv.book.total})`);
    const mias = [];
    h.ok(rv.bookCount >= 1, `${rv.bookCount} sketchbooks to show`);
    for (let i = 0; i < 120 && h.tvg.phase === "reveal"; i++) {
      const pg = h.tvg.book.pages.at(-1);
      if (pg?.kind === "sketch" && pg.by === h.p("Mia").pid) mias.push(await h.tv.page.locator(".show-stage .sketch rect").getAttribute("fill"));
      const before = JSON.stringify([h.tvg.bookIndex, h.tvg.book.shown]);
      await h.tv.page.locator(".tv-foot .btn.go").click();
      await h.untilTv((x) => x.phase !== "reveal" || JSON.stringify([x.bookIndex, x.book.shown]) !== before);
    }
    h.ok(mias.length > 0 && mias.every((f) => f === "#3a6fb0"), `the TV shows Mia's drawings on blue paper (${mias.length})`);
    const end = await h.untilTv((x) => x.phase === "over");
    h.ok(end.books.length === rv.bookCount && end.books.some((b) => b.starter.text === OWN), `the end: ${end.books.map((b) => `${b.starter.text} → ${b.ending?.text ?? "(drawing)"}`).join("; ")}`);
    await h.checkScreens();

    // the drawings outlive the room: open the album on a phone, then find it again from the front door
    const phone = h.p("Mia").screen.page;
    await phone.getByRole("button", { name: "See the drawings" }).click();
    await phone.locator(".alb-book").first().waitFor();
    h.ok((await phone.locator(".alb-book").count()) === rv.bookCount, "the phone shows every sketchbook");
    h.ok((await phone.locator('.alb-book .sketch rect[fill="#3a6fb0"]').count()) === mias.length, "the album keeps the blue paper");
    const box = await phone.locator(".alb").boundingBox();
    h.ok(box.x >= 0 && box.x + box.width <= phone.viewportSize().width, "and the album fits the phone (its books scroll sideways inside it)");
    h.ok(await phone.locator(".alb").getByText(OWN).first().isVisible(), "with what it started as");
    const front = await phone.context().newPage();
    await front.goto(new URL("/", phone.url()).href);
    await front.getByRole("link", { name: "Old drawings" }).click();
    await front.locator(".alb-card").first().click();
    await front.locator(".alb-book").first().waitFor();
    h.ok(/\/drawings\/[0-9a-f]{32}$/.test(front.url()), "Old drawings opens the album on its own page");
    await front.getByRole("button", { name: "Delete these drawings" }).click();
    await front.getByRole("button", { name: "Tap again to delete for everyone" }).click();
    await front.getByText("No drawings here yet").waitFor();
    await front.close();
  },
};
