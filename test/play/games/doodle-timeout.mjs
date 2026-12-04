// Doodle Relay with the clock running out: seven players, two never finish their drawing. The
// relay must hand in what they have and every phone must get its guess on the next step.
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
    const slow = new Set(["Leo", "Kit"]);
    for (const pl of h.players) {
      if (slow.has(pl.name)) continue;
      const page = await h.as(pl);
      await draw(page, h.players.indexOf(pl));
      await page.getByRole("button", { name: "Done!" }).click();
      await h.until(() => pl.screen.seat !== pl.pid || !pl.screen.game.task, 8000, `${pl.name} to hand in`);
    }
    // Leo draws half a picture and never taps Done
    await draw(await h.as(h.p("Leo")), 3);
    h.log("waiting for the clock to run out");
    await h.untilTv((x) => x.phase === "play" && x.step === 1, 90_000, "for the guessing step");
    await h.tv.page.waitForTimeout(2500);
    for (const pl of h.players) {
      const v = await h.view(pl, (x) => x.phase === "play" && x.step === 1);
      h.ok(v.task?.kind === "guess", `${pl.name} has a guess to make (task ${JSON.stringify(v.task && v.task.kind)})`);
      const page = pl.screen.page;
      h.ok(await page.getByLabel("Your guess").isVisible(), `${pl.name}'s phone shows the guess box`);
    }
  },
};
