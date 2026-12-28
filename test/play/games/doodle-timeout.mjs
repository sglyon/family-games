// Doodle Relay with the clock running out: seven players, three never finish their drawing. The
// relay must hand in what they have (even from a phone that went to sleep, or a guest whose
// phone was handed back) and every phone must get its guess on the next step.
const draw = (page, k) => page.locator(".doodle-pad-canvas").evaluate((c, k) => {
  const r = c.getBoundingClientRect();
  const fire = (type, fx, fy) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "touch", isPrimary: true, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
  fire("pointerdown", 0.2, 0.2 + 0.1 * (k % 5));
  for (let i = 1; i <= 12; i++) fire("pointermove", 0.2 + i * 0.05, 0.3 + 0.025 * i);
  fire("pointerup", 0.8, 0.6);
}, k);
export default {
  id: "doodle-timeout",
  setup: { names: ["Mia", "Leo", "Ava", "Sam", "Zoe", "Max"], guests: ["Kit"] },
  async play(h) {
    await h.start("Doodle Relay", { Timer: "Quick", Cards: "Simple" });
    for (const pl of h.players) {
      const page = await h.as(pl);
      await page.locator(".choices .choice").first().click();
      await h.until(() => pl.screen.game.picked || pl.screen.game.phase !== "pick", 8000, `${pl.name}'s pick`);
    }
    await h.untilTv((x) => x.phase === "play" && x.step === 0, 12_000, "for drawing to start");
    const slow = new Set(["Leo", "Kit", "Zoe"]);
    for (const pl of h.players) {
      if (slow.has(pl.name)) continue;
      const page = await h.as(pl);
      await draw(page, h.players.indexOf(pl));
      await page.getByRole("button", { name: "Done!" }).click();
      await h.until(() => pl.screen.seat !== pl.pid || !pl.screen.game.task, 8000, `${pl.name} to hand in`);
    }
    // Leo draws half a picture and never taps Done (his phone hands it in when its clock hits zero)
    await draw(await h.as(h.p("Leo")), 3);
    // Kit (a guest on Max's phone) draws half a picture, then the phone goes back to Max
    await draw(await h.as(h.p("Kit")), 4);
    await h.as(h.p("Max"));
    // Zoe draws half a picture, then her phone dies: no socket, no clock, nothing at the deadline
    const zoe = h.p("Zoe");
    await draw(await h.as(zoe), 5);
    await zoe.screen.page.waitForTimeout(500); // the draft goes out on the pen lift
    await zoe.screen.page.context().setOffline(true);
    await zoe.screen.page.evaluate(() => window.__sockets.forEach((w) => w.close()));
    h.log("waiting for the clock to run out");
    await h.untilTv((x) => x.phase === "play" && x.step === 1, 90_000, "for the guessing step");
    await zoe.screen.page.context().setOffline(false);
    await zoe.screen.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await h.until(() => h.tv.state.room.players.find((p) => p.id === zoe.pid)?.connected, 20_000, "for Zoe's phone to wake");
    await h.tv.page.waitForTimeout(2500);
    for (const pl of h.players) {
      const v = await h.view(pl, (x) => x.phase === "play" && x.step === 1);
      h.ok(v.task?.kind === "guess", `${pl.name} has a guess to make (task ${JSON.stringify(v.task && v.task.kind)})`);
      const page = pl.screen.page;
      h.ok(await page.getByLabel("Your guess").isVisible(), `${pl.name}'s phone shows the guess box`);
      // everyone drew something, finished or not, so nobody is guessing a blank page
      h.ok(v.task?.sketch?.strokes?.length > 0, `${pl.name} has a drawing to guess`);
    }
  },
};
